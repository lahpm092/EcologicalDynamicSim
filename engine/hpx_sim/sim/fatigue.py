"""Load accrual, fatigue factor, and tissue-flag logic (ported from reference).

- ``load`` accrues with press intensity and the fatigue precondition.
- The per-trial ``fatigue`` factor is in [0.4, 1.0] (1 = fresh) and feeds the
  additive realize penalty in the funnel.
- A tissue flag fires stochastically when load is high AND the player has low
  ``load_tolerance`` or ``tissue_integrity``.
"""
from typing import Dict

import numpy as np

# load model
LOAD_BASE = 0.6
LOAD_PRESS = 0.8
TRAJ_STEPS = 6
TRAJ_LOAD_COEF = 0.15

# fatigue factor model
FAT_PRE_COEF = 0.5
FAT_NOISE_COEF = 0.02
FAT_LO, FAT_HI = 0.4, 1.0

# tissue-flag model
TISSUE_LOAD_T = 1.1
TISSUE_CAP_T = 45.0
TISSUE_PROB = 0.5


def load_accrual(press: float, fat_pre: float) -> float:
    """External+internal load for the rep: ``(0.6 + 0.8*press) * (1 + fat_pre)``."""
    return (LOAD_BASE + LOAD_PRESS * press) * (1 + fat_pre)


def fatigue_factor(fat_pre: float, rng: "np.random.Generator") -> float:
    """Per-trial fresh->fatigued factor in [0.4, 1.0] (1 = fresh)."""
    return float(np.clip(1 - FAT_PRE_COEF * fat_pre - FAT_NOISE_COEF * rng.random(), FAT_LO, FAT_HI))


def trajectory_increment(fat_pre: float, load: float) -> "np.ndarray":
    """A 6-step within-rep fatigue trajectory increment."""
    return np.linspace(fat_pre, fat_pre + load * TRAJ_LOAD_COEF, TRAJ_STEPS)


def tissue_flag(mu: Dict[str, float], load: float, rng: "np.random.Generator") -> bool:
    """True if a tissue-load flag fires this rep."""
    vulnerable = mu["load_tolerance"] < TISSUE_CAP_T or mu["tissue_integrity"] < TISSUE_CAP_T
    return bool(load > TISSUE_LOAD_T and vulnerable and rng.random() < TISSUE_PROB)
