"""Affordance library: types, perceive/motor weightings, value, turnover,
cooperative set, realize bonus, and candidate-lane construction.

All affordance weight tables live here (ported from the reference model).
"""
from typing import Dict, List, Optional, Tuple

# Perceive weighting (shared across affordance types): weights sum to 1.0
PERC_W: Dict[str, float] = {
    "visual_reaction": 0.40, "mot_tracking": 0.25, "anticipation": 0.20, "scan_frequency": 0.15,
}

# Per-affordance-type motor (execution) weighting
MOTOR_W: Dict[str, Dict[str, float]] = {
    "line_splitting_pass": {"execution_fidelity": 0.45, "first_touch": 0.20, "power_rsi": 0.10, "bilateral_symmetry": 0.10, "max_force": 0.15},
    "through_ball_timing_run": {"execution_fidelity": 0.35, "anticipation": 0.15, "acceleration": 0.25, "first_touch": 0.15, "max_force": 0.10},
    "third_man_run": {"acceleration": 0.35, "execution_fidelity": 0.25, "cod_agility": 0.20, "repeated_sprint": 0.20},
    "switch_of_play": {"max_force": 0.35, "execution_fidelity": 0.30, "fv_balance": 0.20, "bilateral_symmetry": 0.15},
    "one_v_one_dribble": {"cod_agility": 0.35, "acceleration": 0.25, "first_touch": 0.20, "execution_fidelity": 0.20},
    "give_and_go": {"first_touch": 0.30, "execution_fidelity": 0.25, "acceleration": 0.25, "cod_agility": 0.20},
    "driving_run_into_space": {"acceleration": 0.35, "max_speed": 0.30, "repeated_sprint": 0.20, "cod_agility": 0.15},
    "hold_retain": {"first_touch": 0.45, "execution_fidelity": 0.35, "coordination_var": 0.20},
}

VALUE: Dict[str, float] = {
    "line_splitting_pass": 0.90, "through_ball_timing_run": 1.0, "third_man_run": 0.85,
    "switch_of_play": 0.60, "one_v_one_dribble": 0.70, "give_and_go": 0.80,
    "driving_run_into_space": 0.75, "hold_retain": 0.15,
}
TURN: Dict[str, float] = {
    "line_splitting_pass": 0.35, "through_ball_timing_run": 0.40, "third_man_run": 0.28,
    "switch_of_play": 0.30, "one_v_one_dribble": 0.45, "give_and_go": 0.33,
    "driving_run_into_space": 0.25, "hold_retain": 0.05,
}
# cooperative types read a synergy edge between two players
COOP = {"through_ball_timing_run", "third_man_run", "give_and_go"}

# realize-margin bonus per affordance type (safe options are high-probability)
HOLD_RETAIN_BONUS = 0.60
REALIZE_BONUS: Dict[str, float] = {"hold_retain": HOLD_RETAIN_BONUS}


def affordance_types() -> List[str]:
    return list(VALUE.keys())


LaneSpec = Tuple[str, str, Optional[str], Tuple[float, float]]


def candidate_lanes(attackers: Dict[str, Tuple[float, float]], carrier: str) -> Tuple[Tuple[float, float], List[LaneSpec]]:
    """Return (carrier_pos, [(lane_id, type, to_id, target_xy), ...])."""
    C = attackers[carrier]
    lanes: List[LaneSpec] = [
        ("l1", "line_splitting_pass", "p05", attackers["p05"]),
        ("l2", "line_splitting_pass", "p08", attackers["p08"]),
        ("l3", "through_ball_timing_run", "p05", (attackers["p05"][0] + 3, attackers["p05"][1])),
        ("l4", "switch_of_play", "p02", attackers["p02"]),
        ("l5", "one_v_one_dribble", None, (C[0] + 6, C[1] + 1)),
        ("l6", "give_and_go", "p08", attackers["p08"]),
        ("l7", "driving_run_into_space", None, (C[0] + 9, C[1] - 2)),
        ("l8", "hold_retain", None, (C[0] - 2, C[1])),
    ]
    return C, lanes
