"""The affordance funnel: objective -> perceived -> selected -> realized.

Ported from the reference model. Every slope / weight / threshold is a named
constant here or in ``scenario/affordances.py`` and ``scenario/geometry.py``.

Stages
------
- perceive : ``p_perc = logistic(k_p * (Perc_eff - D_perc))``
- select   : softmax over *perceived* options at temperature ``tau``
- realize  : ``p_real = logistic(k_r * (Exec_eff*synergy - D_real - fatigue_penalty + bonus))``

Lane color uses ``S = exists * p_perc * p_real`` (realizability if attempted);
selection (``p_sel``) is reported separately and does not dilute the color.
"""
import math
from typing import Callable, Dict, List, Optional, Tuple

import numpy as np

from ..model.capacities import logistic, z
from ..scenario.affordances import (
    COOP,
    MOTOR_W,
    PERC_W,
    REALIZE_BONUS,
    TURN,
    VALUE,
    candidate_lanes,
)
from ..scenario.geometry import Scene, difficulty, dist

# funnel slopes
K_P = 1.5
K_R = 1.4

# perceive demand weights (D_perc = W_D_DIFF*d + W_D_PRESS*press + W_D_DIST*(ndist/3) - PERC_OFFSET)
W_D_DIFF = 1.0
W_D_PRESS = 0.8
W_D_DIST = 0.5
PERC_OFFSET = 0.60

# realize demand + penalties
REALIZE_D0 = -0.40
REALIZE_D_DIFF = 1.2
FATIGUE_COEF = 0.9        # additive penalty = FATIGUE_COEF * (1 - fatigue)
SYNERGY_COEF = 0.25       # synergy = 1 + SYNERGY_COEF * edge_weight (cooperative types)

# selection temperature
TAU_BASE = 0.5
TAU_DQ_COEF = 0.5
TAU_TIME_COEF = 0.6
TIME_DEMAND_BASE = 0.6
TIME_DEMAND_PRESS = 0.8

# lane color thresholds
GREEN_T = 0.60
YELLOW_T = 0.30

# progressive-lane cutoff for the KPI
PROGRESSIVE_VALUE = 0.60

NoEdge = lambda a, b: 0.0  # noqa: E731


def p_perceive(mu: Dict[str, float], d: float, press: float, ndist: float) -> float:
    perc = sum(w * z(mu[k]) for k, w in PERC_W.items())
    D = W_D_DIFF * d + W_D_PRESS * press + W_D_DIST * (ndist / 3.0) - PERC_OFFSET
    return logistic(K_P * (perc - D))


def p_realize(mu: Dict[str, float], typ: str, d: float, fatigue: float, syn: float) -> float:
    """Realize probability. ``fatigue`` in [0,1] (1 = fresh) is an ADDITIVE
    penalty so it bites even when Exec_eff ~ population mean (z ~ 0).
    """
    exec_eff = sum(w * z(mu[k]) for k, w in MOTOR_W[typ].items())
    fat_pen = FATIGUE_COEF * (1.0 - fatigue)
    D = REALIZE_D0 + REALIZE_D_DIFF * d
    bonus = REALIZE_BONUS.get(typ, 0.0)
    return logistic(K_R * (exec_eff * syn - D - fat_pen + bonus))


def selection_tau(mu: Dict[str, float], press: float) -> float:
    dq = z(mu["decision_quality"])
    ds = z(mu["decision_speed"])
    time_demand = TIME_DEMAND_BASE + TIME_DEMAND_PRESS * press
    return TAU_BASE * math.exp(-TAU_DQ_COEF * dq) * (1 + TAU_TIME_COEF * max(0.0, time_demand - ds))


def color_for(S: float) -> str:
    return "green" if S >= GREEN_T else ("yellow" if S >= YELLOW_T else "red")


def lane_probs(mu: Dict[str, float], scene: Scene, press: float, fatigue: float,
               space: float = 1.0, edge_weight: Callable[[str, str], float] = NoEdge) -> List[dict]:
    """Compute per-lane base fields (existence, difficulty, p_perc, p_real)."""
    carrier = scene.carrier
    C, lanes = candidate_lanes(scene.attackers, carrier)
    out: List[dict] = []
    for lid, typ, to, q in lanes:
        if typ == "hold_retain":
            exists, d, clr = True, 0.10, 9.0
        elif typ in ("driving_run_into_space", "one_v_one_dribble"):
            d, clr = difficulty(C, q, press, scene.defenders, space)
            exists = clr > 0.4
        else:
            d, clr = difficulty(C, q, press, scene.defenders, space)
            exists = clr > 0.8 and q[0] >= C[0] - 2
        ndist = sum(1 for dd in scene.defenders.values() if dist(dd, q) < 4.0)
        syn = 1 + SYNERGY_COEF * edge_weight(carrier, to) if (typ in COOP and to) else 1.0
        pp = p_perceive(mu, d, press, ndist) if exists else 0.0
        pr = p_realize(mu, typ, d, fatigue, syn) if exists else 0.0
        out.append({
            "id": lid, "type": typ, "from": carrier, "to": to,
            "cooperative": typ in COOP, "exists": bool(exists),
            "difficulty": round(d, 3), "p_perc": round(pp, 3), "p_real": round(pr, 3),
            "value": VALUE[typ], "turnover": TURN[typ],
            "geometry": {"x1": C[0], "y1": C[1], "x2": q[0], "y2": q[1]},
        })
    return out


def add_selection(lanes: List[dict], mu: Dict[str, float], press: float) -> None:
    """Add competitive ``p_sel`` (softmax EV over existing lanes) + ``S`` + ``color`` in place."""
    tau = selection_tau(mu, press)
    ev = np.array([(l["value"] * l["p_real"] - l["turnover"] * (1 - l["p_real"])) if l["exists"] else -9.0
                   for l in lanes])
    ex = np.exp((ev - ev.max()) / max(tau, 1e-3))
    ex = np.where(ev <= -8, 0.0, ex)
    psel = ex / ex.sum()
    for l, ps in zip(lanes, psel):
        l["p_sel"] = round(float(ps), 3)
        S = float(l["exists"]) * l["p_perc"] * l["p_real"]
        l["S"] = round(S, 3)
        l["color"] = color_for(l["S"])


def eval_frame(mu: Dict[str, float], scene: Scene, edge_weight: Callable[[str, str], float] = NoEdge,
               press: Optional[float] = None, fatigue: float = 1.0, space: float = 1.0) -> List[dict]:
    """Full deterministic frame evaluation: lanes with p_sel/S/color."""
    press = scene.constraints.get("press_intensity", 0.5) if press is None else press
    lanes = lane_probs(mu, scene, press, fatigue, space, edge_weight)
    add_selection(lanes, mu, press)
    return lanes


def frame_kpis(lanes: List[dict]) -> dict:
    """Frame KPIs. ``realized_affordance_rate`` = sum over progressive lanes
    (value >= 0.6) of ``exists * p_perc * p_sel * p_real``.
    """
    realized = sum(l["exists"] * l["p_perc"] * l["p_sel"] * l["p_real"]
                   for l in lanes if l["value"] >= PROGRESSIVE_VALUE)
    prog = sum(l["exists"] * l["p_perc"] * l["p_sel"] * l["p_real"] * l["value"] for l in lanes)
    turn = sum(l["p_sel"] * l["turnover"] for l in lanes)
    best = max(lanes, key=lambda l: l["S"]) if lanes else None
    return {
        "realized_affordance_rate": round(float(np.clip(realized, 0, 1)), 3),
        "progression_prob": round(float(np.clip(prog, 0, 1)), 3),
        "turnover_risk": round(float(np.clip(turn, 0, 1)), 3),
        "best_lane_id": best["id"] if best else None,
    }


def det_realized(mu: Dict[str, float], scene: Scene, edge_weight: Callable[[str, str], float] = NoEdge,
                 press: float = 0.5, fatigue: float = 1.0, space: float = 1.0) -> float:
    """Fast deterministic estimator of the best progressive lane's realized rate
    (perceive * realize of the max-EV progressive lane). Used for +1 sigma tornado.
    """
    lanes = lane_probs(mu, scene, press, fatigue, space, edge_weight)
    prog_lanes = [l for l in lanes if l["exists"] and l["value"] >= PROGRESSIVE_VALUE]
    if not prog_lanes:
        return 0.0
    best = max(prog_lanes, key=lambda l: l["value"] * l["p_real"] - l["turnover"] * (1 - l["p_real"]))
    return best["p_perc"] * best["p_real"]
