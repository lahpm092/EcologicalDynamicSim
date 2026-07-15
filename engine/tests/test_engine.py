"""Engine acceptance tests: schema validity, determinism, monotonicity, shape."""
import json
import subprocess
import sys
from pathlib import Path

import pytest

from hpx_sim import DEFAULT_SEED, pipeline
from hpx_sim.affordance.funnel import p_realize, selection_tau
from hpx_sim.io.contract import validate
from hpx_sim.model.capacities import ALL_CAPS

ARTIFACT_SCHEMA = {
    "device_catalog": "device_catalog",
    "roster": "roster",
    "scenario": "scenario",
    "affordance_eval": "affordance_eval",
    "montecarlo_config": "montecarlo_config",
    "montecarlo_result": "montecarlo_result",
    "bottleneck": "bottleneck",
    "prescription": "prescription",
    "closed_loop_result": "closed_loop_result",
}


@pytest.fixture(scope="module")
def artifacts():
    return pipeline.run_all(DEFAULT_SEED)


def test_all_artifacts_validate(artifacts):
    for name, obj in artifacts.items():
        errors = validate(obj, ARTIFACT_SCHEMA[name])
        assert not errors, f"{name} schema errors: {errors}"


def test_gen_data_shape(artifacts):
    roster = artifacts["roster"]
    assert len(roster["players"]) == 12
    for p in roster["players"]:
        assert len(p["capacities"]) == 27
        assert set(p["capacities"]) == set(ALL_CAPS)


def test_determinism_bytes(tmp_path):
    a = tmp_path / "a"
    b = tmp_path / "b"
    for d in (a, b):
        subprocess.run([sys.executable, "-m", "hpx_sim.cli", "all", "--seed",
                        str(DEFAULT_SEED), "--out", str(d)], check=True,
                       capture_output=True)
    for f in a.glob("*.json"):
        assert f.read_bytes() == (b / f.name).read_bytes(), f"{f.name} differs"


def test_determinism_in_process():
    assert json.dumps(pipeline.run_all(DEFAULT_SEED), sort_keys=True) == \
           json.dumps(pipeline.run_all(DEFAULT_SEED), sort_keys=True)


def _mu_base():
    return {c: 50.0 for c in ALL_CAPS}


def test_monotonic_capacity_raises_realize():
    lo = _mu_base()
    hi = _mu_base()
    hi["execution_fidelity"] = 90.0  # a motor weight in every pass type
    typ = "line_splitting_pass"
    assert p_realize(hi, typ, 0.3, 1.0, 1.0) > p_realize(lo, typ, 0.3, 1.0, 1.0)


def test_monotonic_fatigue_lowers_realize():
    mu = _mu_base()
    typ = "line_splitting_pass"
    fresh = p_realize(mu, typ, 0.3, 1.0, 1.0)
    tired = p_realize(mu, typ, 0.3, 0.4, 1.0)
    assert tired < fresh


def test_monotonic_press_raises_tau():
    mu = _mu_base()
    assert selection_tau(mu, 0.9) > selection_tau(mu, 0.1)


def test_prescription_devices_in_catalog(artifacts):
    dev_ids = {d["id"] for g in artifacts["device_catalog"]["groups"] for d in g["devices"]}
    for d in artifacts["prescription"]["devices"]:
        assert d["device_id"] in dev_ids


def test_closed_loop_targets_bottleneck(artifacts):
    b = artifacts["bottleneck"]
    p = artifacts["prescription"]
    c = artifacts["closed_loop_result"]
    assert p["expected_adaptation"]["capacity"] == b["primary_capacity"]
    assert c["prescription_id"] == p["id"]
    assert c["baseline"]["primary_capacity"] == b["primary_capacity"]


# ---- v1.1.0: individualized plans + team analytics ---------------------------

@pytest.fixture(scope="module")
def team_report(artifacts):
    from hpx_sim.cla.team import build_team_report
    # small trial count: shape/consistency tests, not fixture regeneration
    return build_team_report(artifacts["roster"], artifacts["scenario"], DEFAULT_SEED,
                             n_trials=400)


def test_team_report_validates(team_report):
    assert not validate(team_report["players"], "player_plan")
    assert not validate(team_report, "team_report")


def test_team_report_covers_roster(artifacts, team_report):
    roster_ids = {p["id"] for p in artifacts["roster"]["players"]}
    assert {p["player_id"] for p in team_report["players"]} == roster_ids
    xi = team_report["best_xi_by_role"]
    xi_ids = {a["player_id"] for a in xi["assignments"]}
    assert len(xi["assignments"]) == 11 and len(xi_ids) == 11
    assert xi_ids | {b["player_id"] for b in xi["bench"]} == roster_ids


def test_player_plan_internal_consistency(artifacts, team_report):
    dev_ids = {d["id"] for g in artifacts["device_catalog"]["groups"] for d in g["devices"]}
    for plan in team_report["players"]:
        assert plan["prescriptions"][0]["expected_adaptation"]["capacity"] == \
               plan["ranked_bottlenecks"][0]["capacity"]
        for rx in plan["prescriptions"]:
            assert all(d["device_id"] in dev_ids for d in rx["devices"])
        assert all(b["device_id"] in dev_ids for b in plan["device_schedule"]["blocks"])
        assert abs(plan["baseline_realized_rate"] + plan["projected_delta_realized"]
                   - plan["projected_realized_rate"]) <= 0.002
