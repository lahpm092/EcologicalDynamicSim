"""Closed loop: for the seeded case the prescription improves the realized rate."""
import pytest

from hpx_sim.model.capacities import invert_measurement, measure


@pytest.fixture(scope="module")
def closed(artifacts):
    return artifacts["closed_loop_result"]


def test_delta_realized_nonnegative(closed):
    assert closed["delta_realized"] >= 0


def test_post_rate_at_least_baseline(closed):
    r0 = closed["baseline"]["realized_rate"]
    r1 = closed["post"]["realized_rate"]
    assert r1 >= r0, f"R1={r1} < R0={r0}"
    assert closed["delta_realized"] == pytest.approx(r1 - r0, abs=1.5e-3)


def test_rates_are_probabilities(closed):
    assert 0.0 <= closed["baseline"]["realized_rate"] <= 1.0
    assert 0.0 <= closed["post"]["realized_rate"] <= 1.0


def test_capacity_change_targets_bottleneck_and_improves_mu(closed, artifacts):
    primary = artifacts["bottleneck"]["primary_capacity"]
    assert closed["baseline"]["primary_capacity"] == primary
    assert set(closed["capacity_change"]) == {primary}
    change = closed["capacity_change"][primary]
    assert change["after_mu"] > change["before_mu"], "training did not raise target mu"


def test_loop_is_wired_to_prescription(closed, artifacts):
    assert closed["prescription_id"] == artifacts["prescription"]["id"]
    ea = artifacts["prescription"]["expected_adaptation"]
    assert ea["capacity"] == artifacts["bottleneck"]["primary_capacity"]


def test_inverse_measurement_roundtrip_for_primary_capacity(artifacts):
    """The post-training mu synthesis relies on measure(invert(mu)) == mu."""
    cap = artifacts["bottleneck"]["primary_capacity"]
    for target in (40.0, 55.5, 72.0, 90.0):
        assert measure(cap, invert_measurement(cap, target)) == pytest.approx(target, abs=1e-6)
