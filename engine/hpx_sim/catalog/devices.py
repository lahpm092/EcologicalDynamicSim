"""Load the frozen device catalog from ``contract/fixtures/device_catalog.json``
and provide typed access by device id / group id.

The catalog is the source of truth for prescription ``device_id`` references, so
we load the contract fixture directly rather than re-authoring it here.
"""
import json
from dataclasses import dataclass
from typing import Dict, List, Optional

from ..paths import FIXTURES_DIR


@dataclass(frozen=True)
class Device:
    id: str
    name: str
    priority: str          # core | differentiator | advanced
    metrics: List[str]
    signal_keys: List[str]
    cost_band: str
    group_id: str


class DeviceCatalog:
    """Typed, indexed view over the device catalog JSON."""

    def __init__(self, raw: dict):
        self.version: str = raw["version"]
        self.raw: dict = raw
        self._by_id: Dict[str, Device] = {}
        self._by_group: Dict[str, List[Device]] = {}
        for group in raw["groups"]:
            gid = group["id"]
            self._by_group.setdefault(gid, [])
            for d in group["devices"]:
                dev = Device(
                    id=d["id"], name=d["name"], priority=d["priority"],
                    metrics=list(d["metrics"]), signal_keys=list(d["signal_keys"]),
                    cost_band=d["cost_band"], group_id=gid,
                )
                self._by_id[dev.id] = dev
                self._by_group[gid].append(dev)

    def device(self, device_id: str) -> Device:
        return self._by_id[device_id]

    def has(self, device_id: str) -> bool:
        return device_id in self._by_id

    def group(self, group_id: str) -> List[Device]:
        return list(self._by_group.get(group_id, []))

    def ids(self) -> List[str]:
        return list(self._by_id.keys())

    def group_ids(self) -> List[str]:
        return list(self._by_group.keys())

    def as_dict(self) -> dict:
        """Return the raw catalog dict (schema-valid for emission)."""
        return self.raw


def load_catalog(path: Optional[str] = None) -> DeviceCatalog:
    """Load the device catalog. Defaults to the frozen contract fixture."""
    p = path or (FIXTURES_DIR / "device_catalog.json")
    with open(p) as f:
        raw = json.load(f)
    return DeviceCatalog(raw)
