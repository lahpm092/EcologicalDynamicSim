"""Scenario geometry + affordance library."""
from .affordances import (
    COOP,
    MOTOR_W,
    PERC_W,
    REALIZE_BONUS,
    TURN,
    VALUE,
    affordance_types,
    candidate_lanes,
)
from .geometry import (
    CLR_REF,
    DIST_REF,
    WIN_REF,
    Scene,
    build_scene,
    build_scenario,
    difficulty,
    dist,
    seg_clearance,
)

__all__ = [
    "COOP", "MOTOR_W", "PERC_W", "REALIZE_BONUS", "TURN", "VALUE",
    "affordance_types", "candidate_lanes",
    "CLR_REF", "DIST_REF", "WIN_REF", "Scene", "build_scene", "build_scenario",
    "difficulty", "dist", "seg_clearance",
]
