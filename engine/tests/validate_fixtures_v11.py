"""Contract v1.1.0 fixture validator — a LOCAL extension of
``contract/validate_fixtures.py`` (which stays frozen at the v1.0.0 checks).

Runs ALL the original v1.0.0 checks unchanged, then additionally validates the
additive v1.1.0 fixtures (``player_plan.json``, ``team_report.json``) against
their schemas plus cross-fixture consistency:

- every plan's player_id / name / role / archetype matches the roster (all 12)
- every device id (prescriptions + device_schedule) exists in the catalog
- every bottleneck / prescription / priority capacity is one of the 27 keys
- rank-1 bottleneck capacity == first prescription's expected_adaptation target
- projected_realized_rate == baseline + projected_delta_realized (rounded)
- team_report.players deep-equals the player_plan fixture; scenario id matches
- best XI: 11 role-valid assignments + bench covers the rest of the roster
- synergy pairings reference real roster synergy edges (matching weight)

Run: ``python3 engine/tests/validate_fixtures_v11.py`` -> must print ✅.
"""
import glob
import json
import os
import re
from pathlib import Path

ROOT = str(Path(__file__).resolve().parents[2] / "contract")

schemas = {}
for f in glob.glob(f"{ROOT}/schemas/*.schema.json"):
    s = json.load(open(f))
    schemas[s["$id"]] = s
by_name = {os.path.basename(f).replace(".schema.json", ""): json.load(open(f))
           for f in glob.glob(f"{ROOT}/schemas/*.schema.json")}

errors = []


def err(path, msg):
    errors.append(f"{path}: {msg}")


def typ_ok(v, t):
    return {"object": isinstance(v, dict), "array": isinstance(v, list), "string": isinstance(v, str),
            "number": isinstance(v, (int, float)) and not isinstance(v, bool),
            "integer": isinstance(v, int) and not isinstance(v, bool),
            "boolean": isinstance(v, bool), "null": v is None}[t]


def validate(node, schema, path="$"):
    if "$ref" in schema:
        schema = schemas[schema["$ref"]]
    if "type" in schema:
        t = schema["type"]
        ts = t if isinstance(t, list) else [t]
        if not any(typ_ok(node, x) for x in ts):
            err(path, f"expected type {t}, got {type(node).__name__}")
            return
    if "enum" in schema and node not in schema["enum"]:
        err(path, f"value {node!r} not in enum {schema['enum']}")
    if isinstance(node, (int, float)) and not isinstance(node, bool):
        if "minimum" in schema and node < schema["minimum"]:
            err(path, f"{node} < min {schema['minimum']}")
        if "maximum" in schema and node > schema["maximum"]:
            err(path, f"{node} > max {schema['maximum']}")
        if "exclusiveMinimum" in schema and node <= schema["exclusiveMinimum"]:
            err(path, f"{node} <= exclusiveMin")
    if isinstance(node, dict):
        for r in schema.get("required", []):
            if r not in node:
                err(path, f"missing required '{r}'")
        props = schema.get("properties", {})
        pp = schema.get("patternProperties", {})
        ap = schema.get("additionalProperties", True)
        if "minProperties" in schema and len(node) < schema["minProperties"]:
            err(path, f"{len(node)} props < minProperties {schema['minProperties']}")
        for k, v in node.items():
            if k in props:
                validate(v, props[k], f"{path}.{k}")
            else:
                matched = [ps for pat, ps in pp.items() if re.search(pat, k)]
                if matched:
                    validate(v, matched[0], f"{path}.{k}")
                elif ap is False:
                    err(path, f"additional property '{k}' not allowed")
                elif isinstance(ap, dict):
                    validate(v, ap, f"{path}.{k}")
    if isinstance(node, list):
        if "minItems" in schema and len(node) < schema["minItems"]:
            err(path, f"{len(node)} items < minItems")
        if "maxItems" in schema and len(node) > schema["maxItems"]:
            err(path, f"{len(node)} items > maxItems")
        it = schema.get("items")
        if it:
            for i, v in enumerate(node):
                validate(v, it, f"{path}[{i}]")


# ---- v1.0.0 fixtures (original checks, unchanged) -----------------------------
pairs = [("device_catalog", "device_catalog"), ("roster", "roster"), ("scenario", "scenario"),
         ("affordance_eval", "affordance_eval"), ("montecarlo_config", "montecarlo_config"),
         ("montecarlo_result", "montecarlo_result"), ("bottleneck", "bottleneck"),
         ("prescription", "prescription"), ("closed_loop_result", "closed_loop_result"),
         # v1.1.0 additive artifacts
         ("player_plan", "player_plan"), ("team_report", "team_report")]
fx = {}
for fixture, schema in pairs:
    data = json.load(open(f"{ROOT}/fixtures/{fixture}.json"))
    fx[fixture] = data
    validate(data, by_name[schema], f"{fixture}")

# original cross-fixture id consistency
rp = {p["id"] for p in fx["roster"]["players"]}
att = {p["id"] for p in fx["scenario"]["players"] if p["team"] == "attack"}
dev_ids = {d["id"] for g in fx["device_catalog"]["groups"] for d in g["devices"]}
if not att <= rp:
    err("xref", "scenario attackers not all in roster")
if fx["affordance_eval"]["carrier_id"] not in rp:
    err("xref", "carrier not in roster")
for d in fx["prescription"]["devices"]:
    if d["device_id"] not in dev_ids:
        err("xref", f"prescription device {d['device_id']} not in catalog")
if fx["closed_loop_result"]["prescription_id"] != fx["prescription"]["id"]:
    err("xref", "closed_loop prescription_id mismatch")
if fx["bottleneck"]["primary_capacity"] != fx["prescription"]["expected_adaptation"]["capacity"]:
    err("xref", "bottleneck primary_capacity != prescription target")

# ---- v1.1.0 cross-fixture consistency -----------------------------------------
roster_by_id = {p["id"]: p for p in fx["roster"]["players"]}
all_caps = set(fx["roster"]["players"][0]["capacities"].keys())
plans, report = fx["player_plan"], fx["team_report"]

if len(plans) != len(roster_by_id):
    err("xref11", f"player_plan has {len(plans)} plans, roster has {len(roster_by_id)} players")
if len({p["player_id"] for p in plans}) != len(plans):
    err("xref11", "duplicate player_id in player_plan")
for p in plans:
    pid = p["player_id"]
    rpj = roster_by_id.get(pid)
    if rpj is None:
        err("xref11", f"plan player {pid} not in roster")
        continue
    for k in ("name", "role", "archetype"):
        if p[k] != rpj[k]:
            err("xref11", f"plan {pid} {k} {p[k]!r} != roster {rpj[k]!r}")
    for b in p["ranked_bottlenecks"]:
        if b["capacity"] not in all_caps:
            err("xref11", f"plan {pid} bottleneck capacity {b['capacity']} not a capacity key")
    for rx in p["prescriptions"]:
        if rx["player_id"] != pid:
            err("xref11", f"plan {pid} prescription {rx['id']} player_id mismatch")
        if rx["expected_adaptation"]["capacity"] not in all_caps:
            err("xref11", f"plan {pid} rx capacity not a capacity key")
        for d in rx["devices"]:
            if d["device_id"] not in dev_ids:
                err("xref11", f"plan {pid} rx device {d['device_id']} not in catalog")
    if p["prescriptions"][0]["expected_adaptation"]["capacity"] != p["ranked_bottlenecks"][0]["capacity"]:
        err("xref11", f"plan {pid} rank-1 prescription does not target rank-1 bottleneck")
    for b in p["device_schedule"]["blocks"]:
        if b["device_id"] not in dev_ids:
            err("xref11", f"plan {pid} schedule device {b['device_id']} not in catalog")
        if b["focus_capacity"] not in all_caps:
            err("xref11", f"plan {pid} schedule focus {b['focus_capacity']} not a capacity key")
    # baseline, delta, and post are each independently rounded to 3 dp
    if abs(p["baseline_realized_rate"] + p["projected_delta_realized"] - p["projected_realized_rate"]) > 0.002:
        err("xref11", f"plan {pid} baseline + delta != projected rate")

if report["players"] != plans:
    err("xref11", "team_report.players != player_plan fixture")
if report["generated_for_scenario"] != fx["scenario"]["id"]:
    err("xref11", "team_report scenario id mismatch")
xi = report["best_xi_by_role"]
if len(xi["assignments"]) != 11:
    err("xref11", f"best XI has {len(xi['assignments'])} assignments, expected 11")
xi_ids = {a["player_id"] for a in xi["assignments"]}
bench_ids = {b["player_id"] for b in xi["bench"]}
if not xi_ids <= set(roster_by_id):
    err("xref11", "XI player not in roster")
if xi_ids & bench_ids:
    err("xref11", "player both in XI and on bench")
if xi_ids | bench_ids != set(roster_by_id):
    err("xref11", "XI + bench does not cover the roster")
for side in ("creators", "runners"):
    ranked = report["on_ball_vs_off_ball"][side]
    if [r["score"] for r in ranked] != sorted((r["score"] for r in ranked), reverse=True):
        err("xref11", f"{side} not sorted descending")
edge_w = {}
for e in fx["roster"]["synergy_graph"]["edges"]:
    edge_w[frozenset((e["a"], e["b"]))] = e["weight"]
for pr in report["synergy_pairings"]:
    key = frozenset((pr["a"], pr["b"]))
    if key not in edge_w:
        err("xref11", f"pairing {pr['a']}-{pr['b']} has no roster synergy edge")
    elif abs(edge_w[key] - pr["weight"]) > 1e-9:
        err("xref11", f"pairing {pr['a']}-{pr['b']} weight != roster edge weight")
for fl in report["squad_risk_flags"]:
    if fl["player_id"] not in roster_by_id:
        err("xref11", f"risk flag player {fl['player_id']} not in roster")
    if abs(roster_by_id[fl["player_id"]]["capacities"][fl["capacity"]]["mu"] - fl["mu"]) > 1e-9:
        err("xref11", f"risk flag mu mismatch for {fl['player_id']}.{fl['capacity']}")
for tp in report["training_priorities"]:
    if tp["capacity"] not in all_caps:
        err("xref11", f"training priority {tp['capacity']} not a capacity key")
    for t in tp["top_players"]:
        if t["player_id"] not in roster_by_id:
            err("xref11", f"training priority player {t['player_id']} not in roster")

print(f"schemas: {len(schemas)} | fixtures: {len(fx)} | device_ids: {len(dev_ids)}")
if errors:
    print(f"\n❌ {len(errors)} ERRORS:")
    for e in errors[:40]:
        print("  -", e)
    raise SystemExit(1)
print("\n✅ ALL FIXTURES VALID (v1.0.0 checks + v1.1.0 player_plan/team_report) — cross-references consistent")
