"""Synthetic data generation: archetyped roster + device signals + synergy graph."""
from .synth import (
    ARCH,
    ROSTER_SPEC,
    SPECIAL,
    build_roster,
    make_capacities,
    player_signals,
)

__all__ = [
    "ARCH", "ROSTER_SPEC", "SPECIAL",
    "build_roster", "make_capacities", "player_signals",
]
