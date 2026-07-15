"""Shared fixtures for the hpx_sim test suite (stdlib + numpy + pytest only).

Session-scoped fixtures build the full artifact set once (deterministic, seeded
with DEFAULT_SEED) and run the CLI ``all`` command once into a temp directory,
so individual tests stay fast.
"""
import os
import subprocess
import sys
from pathlib import Path

import pytest

ENGINE_DIR = Path(__file__).resolve().parents[1]
if str(ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ENGINE_DIR))

from hpx_sim import DEFAULT_SEED, pipeline  # noqa: E402

# every artifact the pipeline/CLI emits, keyed by its schema name
ARTIFACT_NAMES = (
    "device_catalog",
    "roster",
    "scenario",
    "affordance_eval",
    "montecarlo_config",
    "montecarlo_result",
    "bottleneck",
    "prescription",
    "closed_loop_result",
)


def run_cli(args, out_dir):
    """Run ``python -m hpx_sim.cli <args> --out <out_dir>`` and return the process."""
    env = dict(os.environ)
    env["PYTHONPATH"] = str(ENGINE_DIR) + os.pathsep + env.get("PYTHONPATH", "")
    return subprocess.run(
        [sys.executable, "-m", "hpx_sim.cli", *args, "--out", str(out_dir)],
        cwd=str(ENGINE_DIR), env=env, check=True, capture_output=True, text=True,
    )


@pytest.fixture(scope="session")
def seed():
    return DEFAULT_SEED


@pytest.fixture(scope="session")
def artifacts():
    """One full deterministic pipeline run: {artifact_name: obj}."""
    return pipeline.run_all(DEFAULT_SEED)


@pytest.fixture(scope="session")
def world():
    """Deterministic World (roster, carrier, scene, edge_weight) for the seed."""
    return pipeline.build_world(DEFAULT_SEED)


@pytest.fixture(scope="session")
def cli_all_dir(tmp_path_factory):
    """Directory holding the JSON files written by ``hpx_sim.cli all``."""
    out = tmp_path_factory.mktemp("cli_all")
    run_cli(["all", "--seed", str(DEFAULT_SEED)], out)
    return out
