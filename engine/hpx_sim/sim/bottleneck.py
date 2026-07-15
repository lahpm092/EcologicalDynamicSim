"""Bottleneck diagnosis: stage attribution + +1 sigma capacity tornado.

- ``stage_attribution`` comes from the Monte Carlo ``stage_failures`` of the
  target condition (default: high press).
- ``capacity_sensitivity`` is a deterministic +1 sigma counterfactual tornado
  using the fast ``det_realized`` estimator.
"""
from typing import Callable, Dict, List

import numpy as np

from ..affordance.funnel import det_realized
from ..model.capacities import ALL_CAPS
from ..model.player import PlayerVector
from ..scenario.geometry import Scene

COND_LABEL_DEFAULT = "high press"
PRESS_DEFAULT = 0.85
TOP_SENS = 12
CAP_CLIP_HI = 98.0

STAGE_LABELS = {"perceive": "Perception-limited", "select": "Decision-limited", "realize": "Execution-limited"}


def capacity_sensitivity(player: PlayerVector, scene: Scene, edge_weight: Callable[[str, str], float],
                         press: float, base_mu: Dict[str, float] = None,
                         base_sig: Dict[str, float] = None) -> List[dict]:
    """Ranked +1 sigma uplift in det_realized per capacity (descending)."""
    base_mu = base_mu if base_mu is not None else player.mu()
    base_sig = base_sig if base_sig is not None else player.sigma()
    base_rate = det_realized(base_mu, scene, edge_weight, press)
    sens: List[dict] = []
    for cap in ALL_CAPS:
        mu2 = dict(base_mu)
        mu2[cap] = min(CAP_CLIP_HI, mu2[cap] + base_sig[cap])
        sens.append({"capacity": cap, "delta_rate": round(det_realized(mu2, scene, edge_weight, press) - base_rate, 4)})
    sens.sort(key=lambda s: s["delta_rate"], reverse=True)
    return sens


def build_bottleneck(player: PlayerVector, scene: Scene, edge_weight: Callable[[str, str], float],
                     mc_result: dict, scenario_id: str,
                     cond_label: str = COND_LABEL_DEFAULT, press: float = PRESS_DEFAULT) -> dict:
    """Build the bottleneck dict from a montecarlo_result + the +1 sigma tornado."""
    cond = next(c for c in mc_result["per_condition"] if c["label"] == cond_label)
    sf = cond["stage_failures"]
    primary_stage = max(sf, key=sf.get)

    sens = capacity_sensitivity(player, scene, edge_weight, press)
    primary_cap = sens[0]["capacity"]
    severity = round(float(np.clip(sf[primary_stage] + sens[0]["delta_rate"], 0, 1)), 3)
    return {
        "scenario_id": scenario_id,
        "player_id": player.id,
        "condition_label": cond_label,
        "stage_attribution": sf,
        "capacity_sensitivity": sens[:TOP_SENS],
        "primary_stage": primary_stage,
        "primary_capacity": primary_cap,
        "severity": severity,
        "label": f"{STAGE_LABELS[primary_stage]}: {primary_cap} under high press",
    }
