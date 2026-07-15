"""Dependency-free JSON-Schema validator + artifact emitter.

Ports the recursive validator in ``contract/validate_fixtures.py`` (stdlib only,
no ``jsonschema`` / ``pip``). Supported keywords:
``type / required / properties / additionalProperties / enum /
minimum / maximum / exclusiveMinimum / items / patternProperties /
minItems / maxItems / minProperties / $ref``.

Public API:
- ``load_schema(name)``   -> parsed schema dict for ``<name>.schema.json``
- ``validate(obj, name)`` -> list[str] of human-readable errors (empty == valid)
- ``emit(obj, name, out_dir)`` -> validate THEN write ``<name>.json``; raises on failure
"""
import json
import os
import re
from typing import Any, Dict, List

from ..paths import SCHEMAS_DIR

# ---- schema registry (loaded lazily, keyed by both $id and file name) --------
_BY_NAME: Dict[str, dict] = {}
_BY_ID: Dict[str, dict] = {}


class ContractError(Exception):
    """Raised when an object fails schema validation on emit."""


def _load_all() -> None:
    if _BY_NAME:
        return
    for fn in sorted(os.listdir(SCHEMAS_DIR)):
        if not fn.endswith(".schema.json"):
            continue
        with open(SCHEMAS_DIR / fn) as f:
            schema = json.load(f)
        name = fn.replace(".schema.json", "")
        _BY_NAME[name] = schema
        if "$id" in schema:
            _BY_ID[schema["$id"]] = schema


def load_schema(name: str) -> dict:
    """Return the parsed schema for ``<name>.schema.json``."""
    _load_all()
    if name not in _BY_NAME:
        raise KeyError(f"no schema named {name!r} (have {sorted(_BY_NAME)})")
    return _BY_NAME[name]


def _typ_ok(v: Any, t: str) -> bool:
    return {
        "object": isinstance(v, dict),
        "array": isinstance(v, list),
        "string": isinstance(v, str),
        "number": isinstance(v, (int, float)) and not isinstance(v, bool),
        "integer": isinstance(v, int) and not isinstance(v, bool),
        "boolean": isinstance(v, bool),
        "null": v is None,
    }[t]


def _validate(node: Any, schema: dict, path: str, errors: List[str]) -> None:
    if "$ref" in schema:
        ref = schema["$ref"]
        if ref not in _BY_ID:
            errors.append(f"{path}: unresolved $ref {ref!r}")
            return
        schema = _BY_ID[ref]
    if "type" in schema:
        t = schema["type"]
        ts = t if isinstance(t, list) else [t]
        if not any(_typ_ok(node, x) for x in ts):
            errors.append(f"{path}: expected type {t}, got {type(node).__name__}")
            return
    if "enum" in schema and node not in schema["enum"]:
        errors.append(f"{path}: value {node!r} not in enum {schema['enum']}")
    if isinstance(node, (int, float)) and not isinstance(node, bool):
        if "minimum" in schema and node < schema["minimum"]:
            errors.append(f"{path}: {node} < min {schema['minimum']}")
        if "maximum" in schema and node > schema["maximum"]:
            errors.append(f"{path}: {node} > max {schema['maximum']}")
        if "exclusiveMinimum" in schema and node <= schema["exclusiveMinimum"]:
            errors.append(f"{path}: {node} <= exclusiveMin {schema['exclusiveMinimum']}")
    if isinstance(node, dict):
        for r in schema.get("required", []):
            if r not in node:
                errors.append(f"{path}: missing required '{r}'")
        props = schema.get("properties", {})
        pp = schema.get("patternProperties", {})
        ap = schema.get("additionalProperties", True)
        if "minProperties" in schema and len(node) < schema["minProperties"]:
            errors.append(f"{path}: {len(node)} props < minProperties {schema['minProperties']}")
        for k, v in node.items():
            if k in props:
                _validate(v, props[k], f"{path}.{k}", errors)
            else:
                matched = [ps for pat, ps in pp.items() if re.search(pat, k)]
                if matched:
                    _validate(v, matched[0], f"{path}.{k}", errors)
                elif ap is False:
                    errors.append(f"{path}: additional property '{k}' not allowed")
                elif isinstance(ap, dict):
                    _validate(v, ap, f"{path}.{k}", errors)
    if isinstance(node, list):
        if "minItems" in schema and len(node) < schema["minItems"]:
            errors.append(f"{path}: {len(node)} items < minItems {schema['minItems']}")
        if "maxItems" in schema and len(node) > schema["maxItems"]:
            errors.append(f"{path}: {len(node)} items > maxItems {schema['maxItems']}")
        it = schema.get("items")
        if it:
            for i, v in enumerate(node):
                _validate(v, it, f"{path}[{i}]", errors)


def validate(obj: Any, name: str) -> List[str]:
    """Validate ``obj`` against ``<name>`` schema; return list of error strings."""
    _load_all()
    schema = load_schema(name)
    errors: List[str] = []
    _validate(obj, schema, name, errors)
    return errors


def emit(obj: Any, name: str, out_dir) -> str:
    """Validate ``obj`` against its schema THEN write ``<name>.json`` into
    ``out_dir``. Raises :class:`ContractError` on any validation failure so a
    bad artifact is never written.
    """
    errors = validate(obj, name)
    if errors:
        raise ContractError(
            f"{name} failed schema validation ({len(errors)} error(s)):\n  - "
            + "\n  - ".join(errors[:20])
        )
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(str(out_dir), f"{name}.json")
    with open(out_path, "w") as f:
        json.dump(obj, f, indent=2)
    return out_path
