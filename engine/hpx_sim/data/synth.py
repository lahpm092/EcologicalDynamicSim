"""Synthetic roster generation (ported from the reference model).

12 archetyped players, each a full 27-capacity vector; a synergy graph; and,
for internal use (closed loop), per-capacity device signals produced via the
invertible measurement model.
"""
from typing import Dict, List, Tuple

import numpy as np

from .. import VERSION
from ..model.capacities import ALL_CAPS, GROUPS, invert_measurement
from ..model.player import PlayerVector
from ..model.synergy import SynergyGraph, make_edge
from ..paths import STREAM_ROSTER, make_rng

# archetype -> per-group mean offset (points on 0-100), plus specific overrides
ARCH: Dict[str, Dict[str, float]] = {
    "perceptor":     {"perception": 18, "decision": 12, "technical": 2, "locomotor": -4, "neuromuscular": -4, "physiology": -2, "resilience": 2},
    "athlete":       {"locomotor": 20, "neuromuscular": 15, "physiology": 8, "perception": -6, "technical": -4, "decision": -2, "resilience": 4},
    "technician":    {"technical": 18, "decision": 8, "perception": 4, "locomotor": -3, "neuromuscular": -2, "physiology": 0, "resilience": 2},
    "engine":        {"physiology": 20, "locomotor": 6, "neuromuscular": -4, "perception": -2, "technical": -2, "decision": 2, "resilience": 8},
    "fragile_elite": {"perception": 14, "technical": 14, "decision": 10, "locomotor": 8, "neuromuscular": 6, "physiology": 0, "resilience": -24},
    "balanced":      {"perception": 4, "decision": 4, "locomotor": 4, "neuromuscular": 4, "technical": 4, "physiology": 4, "resilience": 4},
    "connector":     {"decision": 14, "perception": 10, "technical": 6, "locomotor": -2, "neuromuscular": -2, "physiology": 2, "resilience": 4},
    "poacher":       {"perception": 10, "locomotor": 14, "technical": 8, "neuromuscular": 8, "decision": 2, "physiology": -6, "resilience": 2},
}
# capacity-specific nudges layered on the group offset
SPECIAL: Dict[str, Dict[str, float]] = {
    "poacher": {"anticipation": 8, "acceleration": 8, "first_touch": 6},
    "connector": {"scan_frequency": 10, "option_generation": 12},
    "engine": {"fatigue_resistance": 12, "repeated_sprint": 10},
    "fragile_elite": {"tissue_integrity": -8, "load_tolerance": -8},
    "perceptor": {"visual_reaction": 8, "scan_frequency": 6},
    "technician": {"first_touch": 8, "execution_fidelity": 6},
}

ROSTER_SPEC: List[Tuple[str, str, str, str]] = [
    ("p01", "Nadia Okafor", "perceptor", "AM"),
    ("p02", "Théo Marchand", "athlete", "W"),
    ("p03", "Ren Takahashi", "technician", "CM"),
    ("p04", "Beatriz Alvarez", "engine", "CM"),
    ("p05", "Kai Lindqvist", "fragile_elite", "ST"),
    ("p06", "Marco Devlin", "balanced", "AM"),
    ("p07", "Youssef Haddad", "connector", "DM"),
    ("p08", "Dylan Pierce", "poacher", "ST"),
    ("p09", "Ana Sokolova", "athlete", "FB"),
    ("p10", "Ibrahim Ndiaye", "technician", "W"),
    ("p11", "Lucas Moretti", "perceptor", "CM"),
    ("p12", "Sofia Reyes", "balanced", "CB"),
]

# synergy edges among a connected subset (attackers + connector)
_EDGE_SPEC: List[Tuple[str, str, float, float]] = [
    ("p01", "p05", 0.82, 0.78), ("p01", "p08", 0.74, 0.71), ("p01", "p02", 0.68, 0.66),
    ("p05", "p08", 0.63, 0.70), ("p02", "p01", 0.68, 0.66), ("p07", "p01", 0.80, 0.75),
    ("p07", "p03", 0.77, 0.72), ("p03", "p04", 0.71, 0.69), ("p11", "p01", 0.66, 0.70),
    ("p08", "p02", 0.60, 0.64), ("p10", "p02", 0.58, 0.61), ("p04", "p05", 0.55, 0.60),
]


def make_capacities(archetype: str, rng: "np.random.Generator", jitter: float = 1.0) -> Dict[str, Dict[str, float]]:
    """Build one player's 27-capacity {mu, sigma} vector for an archetype."""
    off = ARCH[archetype]
    sp = SPECIAL.get(archetype, {})
    caps: Dict[str, Dict[str, float]] = {}
    for g, keys in GROUPS.items():
        for k in keys:
            mu = 50 + off.get(g, 0) + sp.get(k, 0) + jitter * rng.normal(0, 3)
            mu = float(np.clip(mu, 8, 96))
            # resilience / vision-derived signals carry a touch more spread
            base_sd = 6.0 + (2.5 if g in ("resilience", "perception") else 0.0)
            sigma = float(np.clip(base_sd + rng.normal(0, 1.0), 3.5, 12))
            caps[k] = {"mu": round(mu, 1), "sigma": round(sigma, 1)}
    return caps


def player_signals(player: PlayerVector) -> Dict[str, Dict[str, float]]:
    """Device signals consistent with a player's capacity means (measurement
    inverse). ``{capacity: {signal_key: value}}``. Used by the closed loop.
    """
    return {cap: invert_measurement(cap, player.capacities[cap]["mu"]) for cap in ALL_CAPS}


def build_roster(seed: int) -> dict:
    """Generate the full roster dict (schema: roster.schema.json)."""
    rng = make_rng(seed, STREAM_ROSTER)
    players = []
    for pid, name, arch, role in ROSTER_SPEC:
        pv = PlayerVector(id=pid, name=name, archetype=arch, role=role,
                          capacities=make_capacities(arch, rng, jitter=1.0))
        pv.validate_keys()
        players.append(pv.to_dict())
    edges = [make_edge(a, b, t, s) for (a, b, t, s) in _EDGE_SPEC]
    return {
        "version": VERSION,
        "seed": int(seed),
        "players": players,
        "synergy_graph": SynergyGraph(edges).to_dict(),
    }
