"""Close the loop: baseline sim -> prescribe -> synthesize post-training data ->
re-sim -> report the change in realized affordance rate.

The post-training capacity is produced by shifting the target mu by
``delta_mu * responder_rate``, regenerating device signals from that target via
the **inverse measurement model**, then re-measuring to recover a consistent
capacity mean (a round-trip through ``model/capacities``). This mirrors how real
post-test signals would be collected and re-scored.
"""
from typing import Callable, Dict

import numpy as np

from ..affordance.funnel import det_realized
from ..model.capacities import (
    ALL_CAPS,
    STAGE_OF_CAPACITY,
    invert_measurement,
    measure,
)
from ..model.player import PlayerVector, SAMPLE_HI, SAMPLE_LO
from ..paths import STREAM_LOOP, make_rng
from ..scenario.geometry import Scene
from ..sim.bottleneck import STAGE_LABELS
from ..sim.montecarlo import DEFAULT_N_TRIALS, trial_outcome

CAP_CLIP_HI = 98.0
FAT_LO = 0.4


def realized_rate_mc(player: PlayerVector, scene: Scene, edge_weight: Callable[[str, str], float],
                     mu_override: Dict[str, float], press: float, fat_pre: float,
                     rng: "np.random.Generator", n: int = DEFAULT_N_TRIALS,
                     space: float = 1.0) -> float:
    """Progress-outcome rate over ``n`` trials with an optional per-capacity mu override."""
    fatigue = float(np.clip(1 - 0.5 * fat_pre, FAT_LO, 1.0))
    progressed = 0
    for _ in range(n):
        mu = {}
        for k, v in player.capacities.items():
            center = mu_override.get(k, v["mu"])
            mu[k] = float(np.clip(rng.normal(center, v["sigma"]), SAMPLE_LO, SAMPLE_HI))
        outcome, _, _ = trial_outcome(mu, scene, edge_weight, press, fatigue, space, rng)
        if outcome == "progress":
            progressed += 1
    return progressed / n


def _synthesize_post_mu(cap: str, base_mu: float, delta: float) -> float:
    """Shift the target mu, regenerate signals via the inverse measurement model,
    then re-measure. Round-trips through the measurement model for consistency.
    """
    target = min(CAP_CLIP_HI, base_mu + delta)
    signals = invert_measurement(cap, target)
    return measure(cap, signals)  # == target (documented exact inverse)


def build_closed_loop(player: PlayerVector, scene: Scene, edge_weight: Callable[[str, str], float],
                      bottleneck: dict, prescription: dict, scenario_id: str, seed: int,
                      cond_label: str = "high press", press: float = 0.85,
                      n: int = DEFAULT_N_TRIALS) -> dict:
    """Run one full closed-loop cycle -> closed_loop_result dict."""
    rng = make_rng(seed, STREAM_LOOP)
    base_mu = player.mu()
    base_sig = player.sigma()
    primary_cap = bottleneck["primary_capacity"]
    primary_stage = bottleneck["primary_stage"]

    # baseline realized rate
    R0 = realized_rate_mc(player, scene, edge_weight, {}, press, 0.0, rng, n)

    # dose-response: effective mu shift = delta_mu * responder_rate, via inverse model
    ea = prescription["expected_adaptation"]
    delta = ea["delta_mu"] * ea.get("responder_rate", 1.0)
    after_mu = _synthesize_post_mu(primary_cap, base_mu[primary_cap], delta)

    # re-sim with the synthesized post-training vector
    R1 = realized_rate_mc(player, scene, edge_weight, {primary_cap: after_mu}, press, 0.0, rng, n)

    # recompute the bottleneck primary stage/capacity after the shift (deterministic tornado)
    post_mu = dict(base_mu)
    post_mu[primary_cap] = after_mu
    post_rate = det_realized(post_mu, scene, edge_weight, press)
    post_sens = []
    for cap in ALL_CAPS:
        mu2 = dict(post_mu)
        mu2[cap] = min(CAP_CLIP_HI, mu2[cap] + base_sig[cap])
        post_sens.append((cap, det_realized(mu2, scene, edge_weight, press) - post_rate))
    post_sens.sort(key=lambda s: s[1], reverse=True)
    new_primary = post_sens[0][0]
    new_stage = STAGE_OF_CAPACITY.get(new_primary, "realize")

    return {
        "player_id": player.id,
        "scenario_id": scenario_id,
        "condition_label": cond_label,
        "prescription_id": prescription["id"],
        "baseline": {
            "realized_rate": round(R0, 3),
            "bottleneck_label": bottleneck["label"],
            "primary_stage": primary_stage,
            "primary_capacity": primary_cap,
        },
        "post": {
            "realized_rate": round(R1, 3),
            "bottleneck_label": f"{STAGE_LABELS[new_stage]}: {new_primary} under high press",
            "primary_stage": new_stage,
            "primary_capacity": new_primary,
        },
        "delta_realized": round(R1 - R0, 3),
        "resolved": new_primary != primary_cap,
        "capacity_change": {
            primary_cap: {
                "before_mu": round(base_mu[primary_cap], 1),
                "after_mu": round(after_mu, 1),
            }
        },
    }
