"""Canonical filesystem locations + deterministic RNG helpers.

All paths are derived from this file's location so the package is importable
from anywhere. The contract lives as a sibling of ``engine/``.
"""
from pathlib import Path

import numpy as np

# .../engine/hpx_sim/paths.py -> parents[0]=hpx_sim, [1]=engine, [2]=repo root
ENGINE_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = ENGINE_DIR.parent
CONTRACT_DIR = REPO_ROOT / "contract"
SCHEMAS_DIR = CONTRACT_DIR / "schemas"
FIXTURES_DIR = CONTRACT_DIR / "fixtures"
DEFAULT_ARTIFACTS_DIR = ENGINE_DIR / "artifacts"


def make_rng(seed: int, stream: int = 0) -> "np.random.Generator":
    """Deterministic, independent RNG per (seed, stream).

    Using a ``SeedSequence`` over ``[seed, stream]`` means each pipeline stage
    gets a reproducible, statistically independent stream, and a subcommand run
    on its own produces byte-identical output to the same stage inside ``all``.
    """
    return np.random.default_rng(np.random.SeedSequence([int(seed), int(stream)]))


# stream ids (kept in one place so stages never collide)
STREAM_ROSTER = 1
STREAM_MC = 2
STREAM_LOOP = 3
