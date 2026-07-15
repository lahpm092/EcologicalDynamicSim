"""The 27 capacity keys, z-scoring, and the (invertible) measurement model.

All capacity math lives here so weights are transparent and in one place.

Scale (from ``enums.md``): capacities are 0-100 with population mean 50, sd 15,
so ``z(mu) = (mu - 50) / 15``. Higher is better for every key (reaction-time /
variability signals are inverted before they become a capacity).

Measurement model
-----------------
A capacity ``mu`` is the weighted average of its device *signals*, each expressed
on the same 0-100 capacity-equivalent scale (reaction-time / variability signals
are pre-inverted so higher == better, per ``enums.md``):

    mu(cap) = sum_i  w_i * signal_i          (weights per capacity sum to 1)

Because the signals live in the same units as the capacity, this is exactly
invertible. The documented inverse assumes a *coherent* training response: to
hit a target ``mu`` every contributing signal moves to that same value, so

    measure(invert_measurement(cap, mu)) == mu     (exactly)

The closed loop uses ``invert_measurement`` to synthesize post-test signals that
are consistent with a shifted capacity, then re-measures to recover the vector.
"""
from typing import Dict, List, Tuple

POP_MEAN = 50.0
POP_SD = 15.0

# ---- capacity keys, grouped (from enums.md) ---------------------------------
GROUPS: Dict[str, List[str]] = {
    "perception": ["visual_reaction", "mot_tracking", "anticipation", "quiet_eye", "scan_frequency"],
    "decision": ["decision_speed", "decision_quality", "option_generation"],
    "locomotor": ["acceleration", "max_speed", "cod_agility", "repeated_sprint"],
    "neuromuscular": ["power_rsi", "max_force", "eccentric_strength", "fv_balance"],
    "technical": ["execution_fidelity", "coordination_var", "bilateral_symmetry", "first_touch"],
    "physiology": ["vo2max", "lactate_threshold", "running_economy", "fatigue_resistance"],
    "resilience": ["hrv_readiness", "tissue_integrity", "load_tolerance"],
}
ALL_CAPS: List[str] = [c for cs in GROUPS.values() for c in cs]

_GROUP_OF: Dict[str, str] = {c: g for g, cs in GROUPS.items() for c in cs}

# Funnel-stage attribution for a capacity: perception -> perceive,
# decision -> select, everything else contributes to the realize stage.
STAGE_OF_CAPACITY: Dict[str, str] = {}
for _c in ALL_CAPS:
    _g = _GROUP_OF[_c]
    STAGE_OF_CAPACITY[_c] = {"perception": "perceive", "decision": "select"}.get(_g, "realize")


def z(mu: float) -> float:
    """Population z-score of a capacity mu."""
    return (mu - POP_MEAN) / POP_SD


def logistic(x: float) -> float:
    import math
    return 1.0 / (1.0 + math.exp(-x))


def group_of(cap: str) -> str:
    return _GROUP_OF[cap]


# ---- measurement model: capacity -> weighted device signals ------------------
# Each capacity is measured from a primary + secondary signal on the 0-100
# capacity-equivalent scale. Weights per capacity sum to 1.0.
_PRIMARY_W = 0.70
_SECONDARY_W = 0.30
CAP_SIGNALS: Dict[str, List[Tuple[str, float]]] = {
    cap: [(f"{cap}_primary", _PRIMARY_W), (f"{cap}_secondary", _SECONDARY_W)]
    for cap in ALL_CAPS
}


def measure(cap: str, signals: Dict[str, float]) -> float:
    """Forward measurement model: weighted average of the capacity's signals."""
    return float(sum(w * signals[sig] for sig, w in CAP_SIGNALS[cap]))


def invert_measurement(cap: str, target_mu: float) -> Dict[str, float]:
    """Documented inverse: signals consistent with ``target_mu``.

    Assumes a coherent response (all contributing signals move to the target),
    which is the unique inverse under that assumption and satisfies
    ``measure(cap, invert_measurement(cap, mu)) == mu``.
    """
    return {sig: float(target_mu) for sig, _ in CAP_SIGNALS[cap]}
