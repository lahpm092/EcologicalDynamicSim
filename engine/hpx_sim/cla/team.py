"""Individualized plan generator + team analytics (contract v1.1.0, additive).

Runs the full engine pipeline (MC under the constraint grid -> bottleneck ->
CLA prescriptions -> closed loop) for EVERY roster player as the carrier of the
baseline 4v3 scene, then aggregates squad-level analytics:

- ``build_player_plan``  -> one development plan (player_plan.schema.json item)
- ``build_team_report``  -> whole-squad report (team_report.schema.json)

The player under evaluation is substituted into the scenario's carrier slot:
the geometry stays fixed (same lanes / defenders), the capacity vector and the
synergy edges are the player's own. All weight tables (role fit, on-ball /
off-ball) are documented constants in this module and sum to 1.0.
"""
from typing import Callable, Dict, List, Tuple

from ..loop.closed_loop import build_closed_loop
from ..model.capacities import STAGE_OF_CAPACITY
from ..model.player import PlayerVector
from ..model.synergy import SynergyGraph
from ..scenario.affordances import COOP, MOTOR_W
from ..scenario.geometry import Scene
from ..sim.bottleneck import (
    PRESS_DEFAULT,
    STAGE_LABELS,
    build_bottleneck,
    capacity_sensitivity,
)
from ..sim.montecarlo import DEFAULT_N_TRIALS, build_mc_result
from .prescribe import WEEKS, build_prescription

# contract version that introduced player_plan / team_report (additive)
TEAM_CONTRACT_VERSION = "1.1.0"

# how many ranked bottlenecks (and prescriptions) per player
TOP_BOTTLENECKS = 3

# ---- device schedule ---------------------------------------------------------
SCHEDULE_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"]
BLOCK_MINUTES = {"measure": 15, "train": 25, "measure_train": 30}

# ---- squad risk flags --------------------------------------------------------
RISK_CAPS = ["tissue_integrity", "load_tolerance"]
RISK_MU_T = 45.0  # matches sim/fatigue.TISSUE_CAP_T

# ---- team analytics weight tables (each sums to 1.0) -------------------------
ROLE_FIT_W: Dict[str, Dict[str, float]] = {
    "ST": {"anticipation": 0.15, "acceleration": 0.20, "first_touch": 0.20,
           "execution_fidelity": 0.15, "power_rsi": 0.10, "max_speed": 0.10, "quiet_eye": 0.10},
    "AM": {"decision_quality": 0.20, "option_generation": 0.15, "scan_frequency": 0.15,
           "execution_fidelity": 0.15, "first_touch": 0.15, "anticipation": 0.10, "visual_reaction": 0.10},
    "W":  {"acceleration": 0.20, "max_speed": 0.20, "cod_agility": 0.20,
           "first_touch": 0.15, "execution_fidelity": 0.15, "repeated_sprint": 0.10},
    "CM": {"decision_quality": 0.15, "decision_speed": 0.10, "scan_frequency": 0.15,
           "execution_fidelity": 0.15, "first_touch": 0.10, "repeated_sprint": 0.15,
           "vo2max": 0.10, "option_generation": 0.10},
    "DM": {"anticipation": 0.15, "decision_quality": 0.20, "scan_frequency": 0.15,
           "mot_tracking": 0.10, "max_force": 0.10, "fatigue_resistance": 0.10,
           "execution_fidelity": 0.10, "eccentric_strength": 0.10},
    "FB": {"repeated_sprint": 0.20, "acceleration": 0.15, "max_speed": 0.10, "cod_agility": 0.15,
           "fatigue_resistance": 0.15, "execution_fidelity": 0.10, "scan_frequency": 0.15},
    "CB": {"anticipation": 0.15, "max_force": 0.20, "eccentric_strength": 0.15,
           "mot_tracking": 0.15, "decision_quality": 0.10, "tissue_integrity": 0.10, "power_rsi": 0.15},
}

# best-XI formation over the 7 contract roles (2-2-1-2-1-2-1 = 11 slots)
FORMATION: List[Tuple[str, int]] = [
    ("CB", 2), ("FB", 2), ("DM", 1), ("CM", 2), ("AM", 1), ("W", 2), ("ST", 1),
]

ON_BALL_W: Dict[str, float] = {
    "first_touch": 0.20, "execution_fidelity": 0.20, "decision_quality": 0.15,
    "option_generation": 0.15, "scan_frequency": 0.10, "cod_agility": 0.10, "visual_reaction": 0.10,
}
OFF_BALL_W: Dict[str, float] = {
    "acceleration": 0.25, "max_speed": 0.20, "repeated_sprint": 0.15,
    "anticipation": 0.20, "cod_agility": 0.10, "fatigue_resistance": 0.10,
}

TOP_PAIRINGS = 5
TOP_PRIORITIES = 10
TOP_PRIORITY_PLAYERS = 3


# ---- scene / synergy plumbing -------------------------------------------------

def scene_from_scenario(scenario: dict) -> Scene:
    """Rebuild the funnel :class:`Scene` from a scenario artifact dict."""
    attackers = {p["id"]: (p["x"], p["y"]) for p in scenario["players"] if p["team"] == "attack"}
    defenders = {p["id"]: (p["x"], p["y"]) for p in scenario["players"] if p["team"] == "defense"}
    att_roles = {p["id"]: p["role"] for p in scenario["players"] if p["team"] == "attack"}
    return Scene(
        carrier=scenario["ball"]["carrier_id"],
        attackers=attackers, defenders=defenders, att_roles=att_roles,
        pitch=(scenario["pitch"]["length"], scenario["pitch"]["width"]),
        prog_line=scenario["progression_line"],
        constraints=dict(scenario["constraints"]),
    )


def carrier_edge_weight(graph: SynergyGraph, carrier_slot: str, player_id: str) -> Callable[[str, str], float]:
    """Edge-weight lookup with the evaluated player substituted into the
    scenario's carrier slot (the geometry keeps the slot id, the synergy edges
    are the actual player's).
    """
    def ew(a: str, b: str) -> float:
        a2 = player_id if a == carrier_slot else a
        b2 = player_id if b == carrier_slot else b
        return graph.edge_weight(a2, b2)
    return ew


def _pseudo_bottleneck(player_id: str, capacity: str) -> dict:
    """Minimal bottleneck-shaped dict for a lower-ranked capacity so the CLA
    prescription builder can be reused unchanged."""
    stage = STAGE_OF_CAPACITY.get(capacity, "realize")
    return {
        "player_id": player_id,
        "primary_capacity": capacity,
        "primary_stage": stage,
        "label": f"{STAGE_LABELS[stage]}: {capacity} under high press",
    }


def _device_schedule(prescriptions: List[dict]) -> dict:
    """Weekly training block: one slot per unique catalog device across the
    ranked prescriptions, cycled deterministically over weekdays."""
    blocks: List[dict] = []
    seen = set()
    for rx in prescriptions:
        focus = rx["expected_adaptation"]["capacity"]
        for d in rx["devices"]:
            if d["device_id"] in seen:
                continue
            seen.add(d["device_id"])
            blocks.append({
                "day": SCHEDULE_DAYS[len(blocks) % len(SCHEDULE_DAYS)],
                "device_id": d["device_id"],
                "use": d["use"],
                "focus_capacity": focus,
                "minutes": BLOCK_MINUTES[d["use"]],
            })
    return {
        "weeks": WEEKS,
        "sessions_per_week": len({b["day"] for b in blocks}),
        "blocks": blocks,
    }


# ---- per-player development plan ----------------------------------------------

def build_player_plan(player: PlayerVector, roster: dict, scenario: dict, seed: int,
                      n_trials: int = DEFAULT_N_TRIALS) -> dict:
    """Run the full pipeline for ONE player as carrier -> development plan."""
    scene = scene_from_scenario(scenario)
    graph = SynergyGraph(roster["synergy_graph"]["edges"])
    ew = carrier_edge_weight(graph, scene.carrier, player.id)

    mc = build_mc_result(player, scene, ew, scenario["id"], seed, n_trials)
    bn = build_bottleneck(player, scene, ew, mc, scenario["id"])

    ranked = []
    for i, s in enumerate(bn["capacity_sensitivity"][:TOP_BOTTLENECKS], start=1):
        stage = STAGE_OF_CAPACITY.get(s["capacity"], "realize")
        ranked.append({
            "rank": i,
            "capacity": s["capacity"],
            "stage": stage,
            "delta_rate": s["delta_rate"],
            "label": f"{STAGE_LABELS[stage]}: {s['capacity']} under high press",
        })

    prescriptions = [build_prescription(_pseudo_bottleneck(player.id, r["capacity"]))
                     for r in ranked]

    # closed loop on the primary bottleneck (bn.primary_capacity == ranked[0].capacity)
    closed = build_closed_loop(player, scene, ew, bn, prescriptions[0], scenario["id"], seed,
                               n=n_trials)

    return {
        "player_id": player.id,
        "name": player.name,
        "role": player.role,
        "archetype": player.archetype,
        "baseline_realized_rate": closed["baseline"]["realized_rate"],
        "ranked_bottlenecks": ranked,
        "prescriptions": prescriptions,
        "device_schedule": _device_schedule(prescriptions),
        "projected_delta_realized": closed["delta_realized"],
        "projected_realized_rate": closed["post"]["realized_rate"],
    }


# ---- team analytics ------------------------------------------------------------

def _wsum(mu: Dict[str, float], weights: Dict[str, float]) -> float:
    return float(sum(w * mu[k] for k, w in weights.items()))


def _best_xi(players: List[PlayerVector]) -> dict:
    """Greedy highest-fit-first assignment of players to the formation slots."""
    slots: Dict[str, int] = {r: n for r, n in FORMATION}
    triples = []
    for p in players:
        mu = p.mu()
        for role in slots:
            triples.append((round(_wsum(mu, ROLE_FIT_W[role]), 1), role, p))
    # deterministic: fit desc, then role, then player id
    triples.sort(key=lambda t: (-t[0], t[1], t[2].id))
    assigned: Dict[str, Tuple[str, float]] = {}
    for fit, role, p in triples:
        if slots.get(role, 0) <= 0 or p.id in assigned:
            continue
        assigned[p.id] = (role, fit)
        slots[role] -= 1
    order = {r: i for i, (r, _) in enumerate(FORMATION)}
    assignments = sorted(
        ({"role": role, "player_id": pid, "name": next(p.name for p in players if p.id == pid),
          "fit": fit} for pid, (role, fit) in assigned.items()),
        key=lambda a: (order[a["role"]], -a["fit"], a["player_id"]))
    bench = [{"player_id": p.id, "name": p.name} for p in players if p.id not in assigned]
    return {"assignments": assignments, "bench": bench}


def _on_off_ball(players: List[PlayerVector]) -> dict:
    creators = sorted(
        ({"player_id": p.id, "name": p.name, "score": round(_wsum(p.mu(), ON_BALL_W), 1)}
         for p in players), key=lambda x: (-x["score"], x["player_id"]))
    runners = sorted(
        ({"player_id": p.id, "name": p.name, "score": round(_wsum(p.mu(), OFF_BALL_W), 1)}
         for p in players), key=lambda x: (-x["score"], x["player_id"]))
    return {"creators": creators, "runners": runners}


def _synergy_pairings(roster: dict, by_id: Dict[str, PlayerVector]) -> List[dict]:
    """Top synergy edges + which cooperative affordances they unlock."""
    from ..affordance.funnel import SYNERGY_COEF

    edges = sorted(roster["synergy_graph"]["edges"],
                   key=lambda e: (-e["weight"], e["a"], e["b"]))[:TOP_PAIRINGS]
    out = []
    for e in edges:
        mu_a, mu_b = by_id[e["a"]].mu(), by_id[e["b"]].mu()
        # rank cooperative types by the pair's combined motor fit for that type
        coop_scores = []
        for typ in sorted(COOP):
            score = sum(w * ((mu_a[k] + mu_b[k]) / 2.0) for k, w in MOTOR_W[typ].items())
            coop_scores.append((typ, score))
        coop_scores.sort(key=lambda t: (-t[1], t[0]))
        out.append({
            "a": e["a"], "b": e["b"],
            "a_name": by_id[e["a"]].name, "b_name": by_id[e["b"]].name,
            "weight": e["weight"],
            "realize_multiplier": round(1.0 + SYNERGY_COEF * e["weight"], 3),
            "unlocks": [t for t, _ in coop_scores],
        })
    return out


def _squad_risk_flags(players: List[PlayerVector]) -> List[dict]:
    flags = []
    for p in players:
        for cap in RISK_CAPS:
            mu = p.capacities[cap]["mu"]
            if mu < RISK_MU_T:
                flags.append({
                    "player_id": p.id, "name": p.name, "capacity": cap, "mu": mu,
                    "note": (f"{cap} mu {mu:.1f} < {RISK_MU_T:.0f}: tissue-flag risk under "
                             f"high load; cap acute:chronic spikes and monitor."),
                })
    flags.sort(key=lambda f: (f["mu"], f["player_id"], f["capacity"]))
    return flags


def _training_priorities(players: List[PlayerVector], scene: Scene, graph: SynergyGraph) -> List[dict]:
    """Squad-wide 'who to train on what': aggregate +1 sigma uplift per capacity."""
    agg: Dict[str, float] = {}
    per_player: Dict[str, List[Tuple[str, float]]] = {}
    for p in players:
        ew = carrier_edge_weight(graph, scene.carrier, p.id)
        for s in capacity_sensitivity(p, scene, ew, PRESS_DEFAULT):
            agg[s["capacity"]] = agg.get(s["capacity"], 0.0) + s["delta_rate"]
            per_player.setdefault(s["capacity"], []).append((p.id, s["delta_rate"]))
    ranked = sorted(agg.items(), key=lambda kv: (-kv[1], kv[0]))[:TOP_PRIORITIES]
    out = []
    for cap, total in ranked:
        top = sorted(per_player[cap], key=lambda t: (-t[1], t[0]))[:TOP_PRIORITY_PLAYERS]
        out.append({
            "capacity": cap,
            "stage": STAGE_OF_CAPACITY.get(cap, "realize"),
            "aggregate_delta": round(total, 4),
            "top_players": [{"player_id": pid, "delta_rate": round(d, 4)} for pid, d in top],
        })
    return out


def build_team_report(roster: dict, scenario: dict, seed: int,
                      n_trials: int = DEFAULT_N_TRIALS) -> dict:
    """Run every roster player through the pipeline -> team_report dict."""
    players = [PlayerVector.from_dict(p) for p in roster["players"]]
    by_id = {p.id: p for p in players}
    scene = scene_from_scenario(scenario)
    graph = SynergyGraph(roster["synergy_graph"]["edges"])

    plans = [build_player_plan(p, roster, scenario, seed, n_trials) for p in players]

    return {
        "version": TEAM_CONTRACT_VERSION,
        "seed": int(seed),
        "generated_for_scenario": scenario["id"],
        "players": plans,
        "best_xi_by_role": _best_xi(players),
        "on_ball_vs_off_ball": _on_off_ball(players),
        "synergy_pairings": _synergy_pairings(roster, by_id),
        "squad_risk_flags": _squad_risk_flags(players),
        "training_priorities": _training_priorities(players, scene, graph),
    }
