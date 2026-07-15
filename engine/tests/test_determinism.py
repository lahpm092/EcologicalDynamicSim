"""Determinism: the same seed always produces identical artifacts."""
import json

from conftest import ARTIFACT_NAMES, run_cli
from hpx_sim import DEFAULT_SEED, pipeline


def _canon(objs: dict) -> str:
    return json.dumps(objs, sort_keys=True)


def test_run_all_twice_identical_json():
    a = pipeline.run_all(DEFAULT_SEED)
    b = pipeline.run_all(DEFAULT_SEED)
    assert _canon(a) == _canon(b)


def test_cli_matches_in_process_pipeline(artifacts, cli_all_dir):
    """The files the CLI writes are exactly the objects run_all builds."""
    for name in ARTIFACT_NAMES:
        with open(cli_all_dir / f"{name}.json") as f:
            assert json.load(f) == artifacts[name], f"{name} differs CLI vs in-process"


def test_cli_all_byte_identical_across_runs(cli_all_dir, tmp_path):
    """A second 'all' run with the same seed reproduces every file byte-for-byte."""
    second = tmp_path / "second"
    run_cli(["all", "--seed", str(DEFAULT_SEED)], second)
    for name in ARTIFACT_NAMES:
        a = (cli_all_dir / f"{name}.json").read_bytes()
        b = (second / f"{name}.json").read_bytes()
        assert a == b, f"{name}.json not byte-identical across runs"


def test_different_seed_changes_stochastic_artifacts():
    """Sanity check that the seed actually feeds the stochastic stages."""
    other = pipeline.run_all(DEFAULT_SEED + 1)
    base = pipeline.run_all(DEFAULT_SEED)
    assert base["roster"] != other["roster"], "roster ignored the seed"
    assert base["montecarlo_result"] != other["montecarlo_result"], "MC ignored the seed"
    # frozen catalog and static scenario geometry are seed-independent
    assert base["device_catalog"] == other["device_catalog"]
    assert base["scenario"] == other["scenario"]
