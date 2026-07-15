"""Simulation: fatigue, Monte Carlo, bottleneck diagnosis."""
from .bottleneck import STAGE_LABELS, build_bottleneck, capacity_sensitivity
from .fatigue import fatigue_factor, load_accrual, tissue_flag, trajectory_increment
from .montecarlo import (
    CONDITIONS,
    DEFAULT_N_TRIALS,
    build_mc_config,
    build_mc_result,
    run_condition,
    trial_outcome,
)

__all__ = [
    "STAGE_LABELS", "build_bottleneck", "capacity_sensitivity",
    "fatigue_factor", "load_accrual", "tissue_flag", "trajectory_increment",
    "CONDITIONS", "DEFAULT_N_TRIALS", "build_mc_config", "build_mc_result",
    "run_condition", "trial_outcome",
]
