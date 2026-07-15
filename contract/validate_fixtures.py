"""Offline validator for the frozen contract: checks each fixture against its JSON Schema
(subset: type/required/properties/additionalProperties/enum/min/max/exclusiveMinimum/items/
patternProperties/minItems/maxItems/minProperties/$ref) plus cross-fixture id consistency."""
import json, os, re, glob

ROOT="/Users/hive/Claude Code/EcologicalDynamicSim/contract"
schemas={}
for f in glob.glob(f"{ROOT}/schemas/*.schema.json"):
    s=json.load(open(f)); schemas[s["$id"]]=s
by_name={os.path.basename(f).replace(".schema.json",""):json.load(open(f)) for f in glob.glob(f"{ROOT}/schemas/*.schema.json")}

errors=[]
def err(path,msg): errors.append(f"{path}: {msg}")

def typ_ok(v,t):
    return {"object":isinstance(v,dict),"array":isinstance(v,list),"string":isinstance(v,str),
            "number":isinstance(v,(int,float)) and not isinstance(v,bool),
            "integer":isinstance(v,int) and not isinstance(v,bool),
            "boolean":isinstance(v,bool),"null":v is None}[t]

def validate(node,schema,path="$"):
    if "$ref" in schema:
        schema=schemas[schema["$ref"]]
    if "type" in schema:
        t=schema["type"]; ts=t if isinstance(t,list) else [t]
        if not any(typ_ok(node,x) for x in ts):
            err(path,f"expected type {t}, got {type(node).__name__}"); return
    if "enum" in schema and node not in schema["enum"]:
        err(path,f"value {node!r} not in enum {schema['enum']}")
    if isinstance(node,(int,float)) and not isinstance(node,bool):
        if "minimum" in schema and node<schema["minimum"]: err(path,f"{node} < min {schema['minimum']}")
        if "maximum" in schema and node>schema["maximum"]: err(path,f"{node} > max {schema['maximum']}")
        if "exclusiveMinimum" in schema and node<=schema["exclusiveMinimum"]: err(path,f"{node} <= exclusiveMin")
    if isinstance(node,dict):
        for r in schema.get("required",[]):
            if r not in node: err(path,f"missing required '{r}'")
        props=schema.get("properties",{}); pp=schema.get("patternProperties",{})
        ap=schema.get("additionalProperties",True)
        if "minProperties" in schema and len(node)<schema["minProperties"]:
            err(path,f"{len(node)} props < minProperties {schema['minProperties']}")
        for k,v in node.items():
            if k in props: validate(v,props[k],f"{path}.{k}")
            else:
                matched=[ps for pat,ps in pp.items() if re.search(pat,k)]
                if matched: validate(v,matched[0],f"{path}.{k}")
                elif ap is False: err(path,f"additional property '{k}' not allowed")
                elif isinstance(ap,dict): validate(v,ap,f"{path}.{k}")
    if isinstance(node,list):
        if "minItems" in schema and len(node)<schema["minItems"]: err(path,f"{len(node)} items < minItems")
        if "maxItems" in schema and len(node)>schema["maxItems"]: err(path,f"{len(node)} items > maxItems")
        it=schema.get("items")
        if it:
            for i,v in enumerate(node): validate(v,it,f"{path}[{i}]")

pairs=[("device_catalog","device_catalog"),("roster","roster"),("scenario","scenario"),
       ("affordance_eval","affordance_eval"),("montecarlo_config","montecarlo_config"),
       ("montecarlo_result","montecarlo_result"),("bottleneck","bottleneck"),
       ("prescription","prescription"),("closed_loop_result","closed_loop_result")]
fx={}
for fixture,schema in pairs:
    data=json.load(open(f"{ROOT}/fixtures/{fixture}.json")); fx[fixture]=data
    validate(data,by_name[schema],f"{fixture}")

# cross-fixture id consistency
rp={p["id"] for p in fx["roster"]["players"]}
att={p["id"] for p in fx["scenario"]["players"] if p["team"]=="attack"}
dev_ids={d["id"] for g in fx["device_catalog"]["groups"] for d in g["devices"]}
if not att<=rp: err("xref","scenario attackers not all in roster")
if fx["affordance_eval"]["carrier_id"] not in rp: err("xref","carrier not in roster")
for d in fx["prescription"]["devices"]:
    if d["device_id"] not in dev_ids: err("xref",f"prescription device {d['device_id']} not in catalog")
if fx["closed_loop_result"]["prescription_id"]!=fx["prescription"]["id"]:
    err("xref","closed_loop prescription_id mismatch")
if fx["bottleneck"]["primary_capacity"]!=fx["prescription"]["expected_adaptation"]["capacity"]:
    err("xref","bottleneck primary_capacity != prescription target")

print(f"schemas: {len(schemas)} | fixtures: {len(fx)} | device_ids: {len(dev_ids)}")
if errors:
    print(f"\n❌ {len(errors)} ERRORS:")
    for e in errors[:40]: print("  -",e)
else:
    print("\n✅ ALL FIXTURES VALID against schemas + cross-references consistent")
