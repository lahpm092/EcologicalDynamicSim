"""Synergy graph + undirected edge-weight lookup.

Edge weight (from CONTRACT.md):
    weight = 0.35*tempo_sync + 0.35*spatial + 0.30*min(tempo_sync, spatial)

Edges are authored directed but treated undirected on lookup. Only cooperative
affordance types read the weight.
"""
from typing import Dict, List, Tuple

W_TEMPO = 0.35
W_SPATIAL = 0.35
W_MIN = 0.30


def edge_weight_value(tempo_sync: float, spatial: float) -> float:
    return round(W_TEMPO * tempo_sync + W_SPATIAL * spatial + W_MIN * min(tempo_sync, spatial), 3)


def make_edge(a: str, b: str, tempo_sync: float, spatial: float) -> dict:
    return {
        "a": a, "b": b,
        "tempo_sync": round(tempo_sync, 3),
        "spatial": round(spatial, 3),
        "weight": edge_weight_value(tempo_sync, spatial),
    }


class SynergyGraph:
    """Undirected synergy lookup over a list of edge dicts."""

    def __init__(self, edges: List[dict]):
        self.edges = edges
        self._lookup: Dict[Tuple[str, str], float] = {}
        for e in edges:
            key = frozenset((e["a"], e["b"]))
            self._lookup[tuple(sorted((e["a"], e["b"])))] = e["weight"]

    def edge_weight(self, a: str, b: str) -> float:
        """Undirected weight between a and b (0.0 if no edge)."""
        if a is None or b is None:
            return 0.0
        return self._lookup.get(tuple(sorted((a, b))), 0.0)

    def to_dict(self) -> dict:
        return {"edges": self.edges}


def edge_weight(edges: List[dict], a: str, b: str) -> float:
    """Stateless undirected lookup helper."""
    for e in edges:
        if {e["a"], e["b"]} == {a, b}:
            return e["weight"]
    return 0.0
