"""Dependency-free acceptance checks (no pytest needed).

Run: ``python3 -m tests.verify`` from engine/, or ``python3 engine/tests/verify.py``.
Exits non-zero on any failure.
"""
import json
import subprocess
import sys
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE))

from hpx_sim import DEFAULT_SEED, pipeline  # noqa: E402
from hpx_sim.affordance.funnel import p_realize, selection_tau  # noqa: E402
from hpx_sim.io.contract import validate  # noqa: E402
from hpx_sim.model.capacities import ALL_CAPS  # noqa: E402

SCHEMA = {
    "device_catalog": "device_catalog", "roster": "roster", "scenario": "scenario",
    "affordance_eval": "affordance_eval", "montecarlo_config": "montecarlo_config",
    "montecarlo_result": "montecarlo_result", "bottleneck": "bottleneck",
    "prescription": "prescription", "closed_loop_result": "closed_loop_result",
}

fails = []


def check(name, cond, detail=""):
    print(f"  [{'ok' if cond else 'FAIL'}] {name}{(' - ' + detail) if detail and not cond else ''}")
    if not cond:
        fails.append(name)


print("building artifacts...")
arts = pipeline.run_all(DEFAULT_SEED)

print("schema validation (via io/contract):")
for name, obj in arts.items():
    errs = validate(obj, SCHEMA[name])
    check(f"{name} valid", not errs, str(errs[:3]))

print("shape:")
roster = arts["roster"]
check("12 players", len(roster["players"]) == 12)
check("27 caps/player", all(set(p["capacities"]) == set(ALL_CAPS) for p in roster["players"]))

print("cross-refs:")
dev_ids = {d["id"] for g in arts["device_catalog"]["groups"] for d in g["devices"]}
check("rx devices in catalog", all(d["device_id"] in dev_ids for d in arts["prescription"]["devices"]))
check("rx targets bottleneck cap",
      arts["prescription"]["expected_adaptation"]["capacity"] == arts["bottleneck"]["primary_capacity"])
check("closed_loop prescription_id", arts["closed_loop_result"]["prescription_id"] == arts["prescription"]["id"])

print("monotonicity:")
lo = {c: 50.0 for c in ALL_CAPS}
hi = dict(lo); hi["execution_fidelity"] = 90.0
check("higher capacity -> higher p_real",
      p_realize(hi, "line_splitting_pass", 0.3, 1.0, 1.0) > p_realize(lo, "line_splitting_pass", 0.3, 1.0, 1.0))
check("more fatigue -> lower p_real",
      p_realize(lo, "line_splitting_pass", 0.3, 0.4, 1.0) < p_realize(lo, "line_splitting_pass", 0.3, 1.0, 1.0))
check("tighter time (press) -> higher tau", selection_tau(lo, 0.9) > selection_tau(lo, 0.1))

print("determinism (in-process):")
check("run_all reproducible",
      json.dumps(pipeline.run_all(DEFAULT_SEED), sort_keys=True) == json.dumps(arts, sort_keys=True))

print("determinism (byte-identical CLI runs):")
import tempfile
with tempfile.TemporaryDirectory() as td:
    a, b = Path(td) / "a", Path(td) / "b"
    for d in (a, b):
        subprocess.run([sys.executable, "-m", "hpx_sim.cli", "all", "--seed", str(DEFAULT_SEED),
                        "--out", str(d)], check=True, capture_output=True, cwd=str(ENGINE))
    same = all((a / f.name).read_bytes() == (b / f.name).read_bytes() for f in a.glob("*.json"))
    check("two CLI 'all' runs byte-identical", same)

print()
if fails:
    print(f"FAILED: {fails}")
    sys.exit(1)
print("ALL CHECKS PASSED")
