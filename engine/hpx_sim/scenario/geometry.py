"""Pitch geometry: distances, segment clearance, and lane difficulty.

Ported exactly from the reference model (CLR_REF / WIN_REF / DIST_REF and the
difficulty weighting). Also constructs the baseline 4v3 scenario snapshot.
"""
import math
from dataclasses import dataclass, field
from typing import Dict, List, Tuple

import numpy as np

# ---- baseline 4v3 layout (meters) -------------------------------------------
CARRIER = "p01"
ATTACKERS: Dict[str, Tuple[float, float]] = {
    "p01": (20.0, 15.0), "p05": (28.5, 20.0), "p08": (27.0, 10.0), "p02": (24.0, 26.0),
}
DEFENDERS: Dict[str, Tuple[float, float]] = {
    "d1": (26.0, 16.0), "d2": (29.0, 12.0), "d3": (28.0, 22.5),
}
ATT_ROLES: Dict[str, str] = {"p01": "AM", "p05": "ST", "p08": "ST", "p02": "W"}
PITCH: Tuple[float, float] = (40.0, 30.0)
PROG_LINE = 32.0

CONSTRAINTS = {
    "pitch_length": 40.0, "pitch_width": 30.0, "numeric_relation": "4v3",
    "press_intensity": 0.5, "target_rule": "progress_line",
    "fatigue_precondition": 0.0, "ball_speed": 18.0,
}

# difficulty reference scales
CLR_REF, WIN_REF, DIST_REF = 4.0, 2.0, 22.0

# difficulty component weights (in one place)
W_CLEARANCE = 0.45
W_WINDOW = 0.35
W_DISTANCE = 0.20


def dist(a: Tuple[float, float], b: Tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def seg_clearance(defenders: Dict[str, Tuple[float, float]],
                  p: Tuple[float, float], q: Tuple[float, float]) -> float:
    """Minimum distance from any defender to the segment p-q."""
    best = 99.0
    px, py = p
    qx, qy = q
    dx, dy = qx - px, qy - py
    L2 = dx * dx + dy * dy
    for d in defenders.values():
        t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((d[0] - px) * dx + (d[1] - py) * dy) / L2))
        proj = (px + t * dx, py + t * dy)
        best = min(best, dist(d, proj))
    return best


def difficulty(p: Tuple[float, float], q: Tuple[float, float], press: float,
               defenders: Dict[str, Tuple[float, float]], space: float = 1.0) -> Tuple[float, float]:
    """Return (difficulty in [0.02, 0.98], clearance). ``space = pitch_length/40``."""
    clr = seg_clearance(defenders, p, q) * space
    d = dist(p, q)
    closing = 1.5 + 3.5 * press
    window = clr / closing
    val = (W_CLEARANCE * (1 - min(clr, CLR_REF) / CLR_REF)
           + W_WINDOW * (1 - min(window, WIN_REF) / WIN_REF)
           + W_DISTANCE * min(d, DIST_REF) / DIST_REF)
    return float(np.clip(val, 0.02, 0.98)), clr


@dataclass
class Scene:
    """Static geometry for the funnel: positions + carrier + constraints."""
    carrier: str
    attackers: Dict[str, Tuple[float, float]]
    defenders: Dict[str, Tuple[float, float]]
    att_roles: Dict[str, str]
    pitch: Tuple[float, float]
    prog_line: float
    constraints: dict = field(default_factory=dict)

    def space(self, pitch_len: float = None) -> float:
        pl = self.pitch[0] if pitch_len is None else pitch_len
        return pl / 40.0


def build_scene() -> Scene:
    return Scene(
        carrier=CARRIER, attackers=dict(ATTACKERS), defenders=dict(DEFENDERS),
        att_roles=dict(ATT_ROLES), pitch=PITCH, prog_line=PROG_LINE,
        constraints=dict(CONSTRAINTS),
    )


def build_scenario() -> dict:
    """Build the scenario dict (schema: scenario.schema.json)."""
    scene = build_scene()
    players: List[dict] = []
    for pid, (x, y) in scene.attackers.items():
        players.append({"id": pid, "team": "attack", "role": scene.att_roles[pid],
                        "x": x, "y": y, "vx": 0.0, "vy": 0.0, "has_ball": pid == scene.carrier})
    for did, (x, y) in scene.defenders.items():
        players.append({"id": did, "team": "defense", "role": "CB",
                        "x": x, "y": y, "vx": 0.0, "vy": 0.0})
    return {
        "id": "scn_4v3_baseline",
        "name": "4v3 attacking third — central overload",
        "pitch": {"length": scene.pitch[0], "width": scene.pitch[1]},
        "progression_line": scene.prog_line,
        "players": players,
        "ball": {"x": 20.0, "y": 15.0, "carrier_id": scene.carrier},
        "constraints": dict(scene.constraints),
    }
