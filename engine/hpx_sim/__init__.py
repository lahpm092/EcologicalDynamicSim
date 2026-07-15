"""hpx_sim — HPX Ecological Dynamics soccer simulation engine.

A transparent, deterministic port of the pinned reference model
(``engine/reference_model.py``). Models players as vectors of capacity
distributions, evaluates the affordance funnel (objective -> perceived ->
selected -> realized) for a 4v3 micro-scenario, runs seeded Monte Carlo under
constraints, classifies the bottleneck, prescribes a Constraint-Led Approach
block using real Performance Lab devices, and closes the loop with synthetic
post-training data. Every emitted artifact validates against ``contract/schemas``.
"""

__version__ = "1.0.0"
VERSION = "1.0.0"
DEFAULT_SEED = 20260715

from . import paths  # noqa: F401

__all__ = ["__version__", "VERSION", "DEFAULT_SEED", "paths"]
