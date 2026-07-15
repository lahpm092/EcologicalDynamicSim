"""Monotonicity of the affordance funnel (direct calls into hpx_sim.affordance.funnel).

- higher perception capacity  -> higher p_perceive
- higher motor capacity       -> higher p_realize
- more fatigue (lower factor) -> lower p_realize
- tighter time / lower decision_quality -> higher selection temperature tau
"""
import pytest

from hpx_sim.affordance.funnel import p_perceive, p_realize, selection_tau
from hpx_sim.model.capacities import ALL_CAPS
from hpx_sim.scenario.affordances import MOTOR_W, PERC_W

D = 0.3        # lane difficulty
PRESS = 0.5
NDIST = 1.0    # nearby defenders
SYN = 1.0      # neutral synergy


def base_mu(**overrides):
    mu = {c: 50.0 for c in ALL_CAPS}
    mu.update(overrides)
    return mu


# ---- perceive -----------------------------------------------------------------

@pytest.mark.parametrize("cap", sorted(PERC_W))
def test_higher_perception_capacity_raises_p_perceive(cap):
    lo = p_perceive(base_mu(**{cap: 30.0}), D, PRESS, NDIST)
    mid = p_perceive(base_mu(**{cap: 50.0}), D, PRESS, NDIST)
    hi = p_perceive(base_mu(**{cap: 85.0}), D, PRESS, NDIST)
    assert lo < mid < hi


def test_p_perceive_monotone_in_capacity_grid():
    vals = [p_perceive(base_mu(visual_reaction=v), D, PRESS, NDIST)
            for v in (20, 35, 50, 65, 80, 95)]
    assert all(a < b for a, b in zip(vals, vals[1:]))
    assert all(0.0 < v < 1.0 for v in vals)


def test_more_press_lowers_p_perceive():
    mu = base_mu()
    assert p_perceive(mu, D, 0.9, NDIST) < p_perceive(mu, D, 0.1, NDIST)


# ---- realize --------------------------------------------------------------------

@pytest.mark.parametrize("typ", sorted(MOTOR_W))
def test_higher_motor_capacity_raises_p_realize(typ):
    cap = max(MOTOR_W[typ], key=MOTOR_W[typ].get)  # dominant motor weight for this type
    lo = p_realize(base_mu(**{cap: 30.0}), typ, D, 1.0, SYN)
    hi = p_realize(base_mu(**{cap: 85.0}), typ, D, 1.0, SYN)
    assert lo < hi


@pytest.mark.parametrize("typ", ["line_splitting_pass", "one_v_one_dribble", "hold_retain"])
def test_more_fatigue_lowers_p_realize(typ):
    mu = base_mu()
    # fatigue factor: 1.0 = fresh, lower = more fatigued
    vals = [p_realize(mu, typ, D, f, SYN) for f in (1.0, 0.8, 0.6, 0.4)]
    assert all(a > b for a, b in zip(vals, vals[1:])), f"{typ}: fatigue not monotone {vals}"


def test_harder_lane_lowers_p_realize():
    mu = base_mu()
    typ = "line_splitting_pass"
    assert p_realize(mu, typ, 0.9, 1.0, SYN) < p_realize(mu, typ, 0.1, 1.0, SYN)


def test_synergy_raises_p_realize_for_strong_executor():
    # synergy multiplies Exec_eff, so it helps when Exec_eff > 0
    mu = base_mu(execution_fidelity=80.0, first_touch=80.0, max_force=80.0)
    typ = "line_splitting_pass"
    assert p_realize(mu, typ, D, 1.0, 1.25) > p_realize(mu, typ, D, 1.0, 1.0)


# ---- select (temperature) --------------------------------------------------------

def test_lower_decision_quality_raises_tau():
    hi_dq = selection_tau(base_mu(decision_quality=80.0), PRESS)
    lo_dq = selection_tau(base_mu(decision_quality=30.0), PRESS)
    assert lo_dq > hi_dq


def test_tighter_time_raises_tau():
    mu = base_mu()
    # higher press = tighter time demand = noisier selection
    taus = [selection_tau(mu, p) for p in (0.1, 0.5, 0.9)]
    assert taus[0] < taus[1] < taus[2]


def test_faster_decisions_lower_tau_under_time_pressure():
    slow = selection_tau(base_mu(decision_speed=35.0), 0.9)
    fast = selection_tau(base_mu(decision_speed=65.0), 0.9)
    assert fast < slow


def test_tau_positive():
    assert selection_tau(base_mu(), 0.0) > 0.0
    assert selection_tau(base_mu(decision_quality=98.0, decision_speed=98.0), 0.0) > 0.0
