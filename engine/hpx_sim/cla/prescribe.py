"""Build a Constraint-Led Approach prescription from a bottleneck.

Matches ``prescription.schema.json`` (ported from the reference model).
"""
from .library import get_rule

# expected adaptation defaults (from reference)
DELTA_MU = 12.0
WEEKS = 6
RESPONDER_RATE = 0.8


def build_prescription(bottleneck: dict) -> dict:
    """Fill a prescription from a bottleneck dict."""
    player_id = bottleneck["player_id"]
    cap = bottleneck["primary_capacity"]
    stage = bottleneck["primary_stage"]
    label = bottleneck["label"]
    r = get_rule(cap)
    return {
        "id": f"rx_{player_id}_{cap}",
        "player_id": player_id,
        "bottleneck_label": label,
        "hypothesis": (
            f"Raising {cap} will lift realized progression rate in tight lanes under high press "
            f"by moving the {stage} stage past its current gate."
        ),
        "constraints": {
            "task": r["task"],
            "environment": r["env"],
            "individual": r["individual"],
        },
        "devices": [{"device_id": d, "use": u} for d, u in r["devices"]],
        "tests": r["tests"],
        "expected_adaptation": {
            "capacity": cap,
            "delta_mu": DELTA_MU,
            "weeks": WEEKS,
            "responder_rate": RESPONDER_RATE,
        },
        "transfer_check": (
            "Re-run the 4v3 high-press Monte Carlo with the updated vector and confirm realized "
            "affordance rate rises; verify transfer in a representative small-sided rep, not only "
            "the isolated device test."
        ),
    }
