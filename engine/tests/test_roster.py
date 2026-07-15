"""gen-data roster shape: 10-14 players, all 27 capacity keys, sigma > 0."""
import math

from hpx_sim import DEFAULT_SEED
from hpx_sim.data.synth import build_roster
from hpx_sim.model.capacities import ALL_CAPS
from hpx_sim.model.player import SAMPLE_HI, SAMPLE_LO


def test_roster_player_count(artifacts):
    assert 10 <= len(artifacts["roster"]["players"]) <= 14


def test_every_player_has_all_27_capacities(artifacts):
    assert len(ALL_CAPS) == 27
    for p in artifacts["roster"]["players"]:
        assert set(p["capacities"]) == set(ALL_CAPS), f"{p['id']} capacity keys wrong"


def test_every_capacity_has_positive_sigma_and_sane_mu(artifacts):
    for p in artifacts["roster"]["players"]:
        for cap, dist in p["capacities"].items():
            assert dist["sigma"] > 0, f"{p['id']}.{cap} sigma not > 0"
            assert math.isfinite(dist["mu"]) and math.isfinite(dist["sigma"])
            assert SAMPLE_LO <= dist["mu"] <= SAMPLE_HI, f"{p['id']}.{cap} mu out of range"


def test_player_ids_unique(artifacts):
    ids = [p["id"] for p in artifacts["roster"]["players"]]
    assert len(ids) == len(set(ids))


def test_synergy_edges_reference_roster_players(artifacts):
    roster = artifacts["roster"]
    ids = {p["id"] for p in roster["players"]}
    edges = roster["synergy_graph"]["edges"]
    assert edges, "synergy graph has no edges"
    for e in edges:
        assert e["a"] in ids and e["b"] in ids, f"edge {e} references unknown player"


def test_build_roster_shape_holds_for_other_seeds():
    for seed in (DEFAULT_SEED, 1, 424242):
        roster = build_roster(seed)
        assert 10 <= len(roster["players"]) <= 14
        for p in roster["players"]:
            assert set(p["capacities"]) == set(ALL_CAPS)
            assert all(d["sigma"] > 0 for d in p["capacities"].values())
