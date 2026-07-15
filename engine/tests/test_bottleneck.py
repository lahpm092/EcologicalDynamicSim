"""Bottleneck: sensitivity tornado is ranked descending and drives primary_capacity."""
from hpx_sim.model.capacities import ALL_CAPS
from hpx_sim.sim.bottleneck import STAGE_LABELS, capacity_sensitivity


def _deltas(sens):
    return [s["delta_rate"] for s in sens]


def test_artifact_capacity_sensitivity_sorted_desc(artifacts):
    deltas = _deltas(artifacts["bottleneck"]["capacity_sensitivity"])
    assert deltas == sorted(deltas, reverse=True)


def test_primary_capacity_is_top_sensitivity_entry(artifacts):
    b = artifacts["bottleneck"]
    assert b["primary_capacity"] == b["capacity_sensitivity"][0]["capacity"]


def test_capacity_sensitivity_direct_call(world):
    sens = capacity_sensitivity(world.carrier, world.scene, world.edge_weight, press=0.85)
    assert [s["capacity"] for s in sens] and len(sens) == len(ALL_CAPS)
    assert {s["capacity"] for s in sens} == set(ALL_CAPS)
    deltas = _deltas(sens)
    assert deltas == sorted(deltas, reverse=True)


def test_direct_ranking_matches_artifact(world, artifacts):
    sens = capacity_sensitivity(world.carrier, world.scene, world.edge_weight, press=0.85)
    top = artifacts["bottleneck"]["capacity_sensitivity"]
    assert sens[: len(top)] == top
    assert artifacts["bottleneck"]["primary_capacity"] == sens[0]["capacity"]


def test_stage_attribution_and_label_consistent(artifacts):
    b = artifacts["bottleneck"]
    sf = b["stage_attribution"]
    assert set(sf) == {"perceive", "select", "realize"}
    assert b["primary_stage"] == max(sf, key=sf.get)
    assert b["label"].startswith(STAGE_LABELS[b["primary_stage"]])
    assert b["primary_capacity"] in b["label"]
    assert 0.0 <= b["severity"] <= 1.0
