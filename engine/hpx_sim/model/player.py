"""PlayerVector: a player as a vector of capacity distributions {mu, sigma}."""
from dataclasses import dataclass, field
from typing import Dict

import numpy as np

from .capacities import ALL_CAPS

# clip bounds for a sampled capacity (matches reference sample_caps)
SAMPLE_LO, SAMPLE_HI = 5.0, 98.0


@dataclass
class PlayerVector:
    id: str
    name: str
    archetype: str
    role: str
    capacities: Dict[str, Dict[str, float]] = field(default_factory=dict)

    def mu(self) -> Dict[str, float]:
        """Return {capacity: mu}."""
        return {k: v["mu"] for k, v in self.capacities.items()}

    def sigma(self) -> Dict[str, float]:
        """Return {capacity: sigma}."""
        return {k: v["sigma"] for k, v in self.capacities.items()}

    def sample(self, rng: "np.random.Generator") -> Dict[str, float]:
        """Draw one capacity vector ~N(mu, sigma), clipped to [5, 98]."""
        return {
            k: float(np.clip(rng.normal(v["mu"], v["sigma"]), SAMPLE_LO, SAMPLE_HI))
            for k, v in self.capacities.items()
        }

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "archetype": self.archetype,
            "role": self.role,
            "capacities": self.capacities,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "PlayerVector":
        return cls(
            id=d["id"], name=d["name"], archetype=d["archetype"],
            role=d["role"], capacities=d["capacities"],
        )

    def validate_keys(self) -> None:
        missing = [c for c in ALL_CAPS if c not in self.capacities]
        if missing:
            raise ValueError(f"player {self.id} missing capacities: {missing}")
