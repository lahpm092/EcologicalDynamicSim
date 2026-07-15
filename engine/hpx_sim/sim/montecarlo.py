"""Seeded Monte Carlo over a scenario + constraint grid (ported from reference).

Two noise layers:
- epistemic: per-trial capacity draw ~N(mu, sigma) (``sample_capacities``)
- aleatoric: per-stage Bernoulli/softmax realization of the funnel

Aggregates realized/progression/turnover rates, fatigue trajectory, tissue-flag
rate, CI95, and per-stage failure attribution for the bottleneck.
"""
import math
from typing import Callable, Dict, List, Tuple

import numpy as np

from ..affordance.funnel import PROGRESSIVE_VALUE, lane_probs, selection_tau
from ..model.player import PlayerVector
from ..scenario.geometry import CONSTRAINTS, Scene
from ..paths import STREAM_MC, make_rng

DEFAULT_N_TRIALS = 6000

# constraint grid (label, partial constraints overriding scenario defaults)
CONDITIONS: List[Tuple[str, dict]] = [
    ("baseline 4v3 · med press", {"press_intensity": 0.5, "fatigue_precondition": 0.0, "pitch_length": 40.0, "numeric_relation": "4v3"}),
    ("high press", {"press_intensity": 0.85, "fatigue_precondition": 0.0, "pitch_length": 40.0, "numeric_relation": "4v3"}),
    ("larger pitch", {"press_intensity": 0.5, "fatigue_precondition": 0.0, "pitch_length": 52.0, "numeric_relation": "4v3"}),
    ("fatigued · high press", {"press_intensity": 0.85, "fatigue_precondition": 0.6, "pitch_length": 40.0, "numeric_relation": "4v3"}),
]


def trial_outcome(mu: Dict[str, float], scene: Scene, edge_weight: Callable[[str, str], float],
                  press: float, fatigue: float, space: float,
                  rng: "np.random.Generator") -> Tuple[str, str, float]:
    """One stochastic trial through the funnel -> (outcome, stage, value)."""
    lanes = lane_probs(mu, scene, press, fatigue, space, edge_weight)
    ex = [l for l in lanes if l["exists"]]
    # perceive
    perceived = [l for l in ex if rng.random() < l["p_perc"]]
    if not perceived:
        return ("fail", "perceive", 0.0)
    # select via softmax over perceived
    ev = np.array([l["value"] * l["p_real"] - l["turnover"] * (1 - l["p_real"]) for l in perceived])
    tau = selection_tau(mu, press)
    p = np.exp((ev - ev.max()) / max(tau, 1e-3))
    p = p / p.sum()
    choice = perceived[rng.choice(len(perceived), p=p)]
    if choice["type"] == "hold_retain":
        return ("fail", "select", 0.0)
    # realize
    if rng.random() < choice["p_real"]:
        return ("progress" if choice["value"] >= PROGRESSIVE_VALUE else "ok", "realize", choice["value"])
    return ("turnover", "realize", 0.0)


def run_condition(player: PlayerVector, scene: Scene, edge_weight: Callable[[str, str], float],
                  press: float, fat_pre: float, pitch_len: float,
                  rng: "np.random.Generator", n: int = DEFAULT_N_TRIALS) -> dict:
    """Aggregate ``n`` trials for one condition."""
    from .fatigue import fatigue_factor, load_accrual, tissue_flag, trajectory_increment, TRAJ_STEPS

    space = pitch_len / 40.0
    realized = progressed = turnovers = tissue = 0
    failstage = {"perceive": 0, "select": 0, "realize": 0}
    loads: List[float] = []
    traj = np.zeros(TRAJ_STEPS)
    for _ in range(n):
        mu = player.sample(rng)
        fatigue = fatigue_factor(fat_pre, rng)
        outcome, stage, val = trial_outcome(mu, scene, edge_weight, press, fatigue, space, rng)
        if outcome == "progress":
            realized += 1
            progressed += 1
        if outcome == "turnover":
            turnovers += 1
        if outcome in ("fail", "turnover"):
            failstage[stage] = failstage.get(stage, 0) + 1
        load = load_accrual(press, fat_pre)
        loads.append(load)
        traj += trajectory_increment(fat_pre, load)
        if tissue_flag(mu, load, rng):
            tissue += 1
    tot_fail = sum(failstage.values()) or 1
    rr = realized / n
    se = math.sqrt(rr * (1 - rr) / n)
    return {
        "realized_rate": round(rr, 3),
        "progression_odds": round(progressed / n, 3),
        "turnover_risk": round(turnovers / n, 3),
        "fatigue": {"mean_end_load": round(float(np.mean(loads)), 3),
                    "trajectory": [round(x, 3) for x in (traj / n)]},
        "tissue_flag_rate": round(tissue / n, 3),
        "ci95": {"realized_rate_lo": round(max(0.0, rr - 1.96 * se), 3),
                 "realized_rate_hi": round(min(1.0, rr + 1.96 * se), 3)},
        "stage_failures": {k: round(v / tot_fail, 3) for k, v in failstage.items()},
    }


def build_mc_config(scenario_id: str, seed: int, n_trials: int = DEFAULT_N_TRIALS) -> dict:
    return {
        "scenario_id": scenario_id,
        "n_trials": n_trials,
        "seed": int(seed),
        "sample_capacities": True,
        "constraint_grid": [{"label": l, "constraints": c} for l, c in CONDITIONS],
    }


def build_mc_result(player: PlayerVector, scene: Scene, edge_weight: Callable[[str, str], float],
                    scenario_id: str, seed: int, n_trials: int = DEFAULT_N_TRIALS) -> dict:
    """Run the whole constraint grid and return the montecarlo_result dict."""
    rng = make_rng(seed, STREAM_MC)
    per_cond: List[dict] = []
    for label, cons in CONDITIONS:
        full = dict(CONSTRAINTS)
        full.update(cons)
        res = run_condition(player, scene, edge_weight,
                            full["press_intensity"], full["fatigue_precondition"],
                            full["pitch_length"], rng, n_trials)
        per_cond.append({"label": label, "constraints": full, **res})
    return {"scenario_id": scenario_id, "n_trials": n_trials, "seed": int(seed), "per_condition": per_cond}
