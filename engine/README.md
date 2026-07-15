# hpx_sim — HPX Ecological Dynamics Simulation Engine

Deterministic Python engine that produces every JSON artifact of the frozen contract
(`../contract/`) consumed by the React webapp. Numpy-only runtime; all math is documented in
[`FORMULAS.md`](FORMULAS.md) and pinned to `reference_model.py` (read-only spec — do not run it).

## Install

```bash
cd engine
pip install -e .            # runtime: numpy only
pip install -e ".[dev]"     # adds pytest for the test suite
```

This installs the `hpx_sim` package and an `hpx-sim` console script (equivalent to
`python -m hpx_sim.cli`).

## Run

```bash
python -m hpx_sim.cli <command> [--seed 20260715] [--out engine/artifacts]
```

- `--seed` — RNG seed (default **20260715**). Same seed ⇒ byte-identical artifacts.
- `--out` — output directory (default `engine/artifacts/`). Every file is validated against
  its JSON schema in `contract/schemas/` **before** being written; a contract violation
  raises instead of emitting.

| command | writes | pipeline step |
|---|---|---|
| `gen-data` | `device_catalog.json`, `roster.json` | **1. Data** — device catalog + 12-player synthetic roster (27-capacity vectors, synergy graph) |
| `scenario` | `scenario.json`, `affordance_eval.json` | **2. Scenario** — 4v3 snapshot + deterministic affordance-funnel frame (lanes, colors, KPIs) |
| `mc` | `montecarlo_config.json`, `montecarlo_result.json` | **3. Simulate** — 6000 seeded trials × 4 constraint conditions (epistemic + aleatoric noise) |
| `bottleneck` | `bottleneck.json` | **4a. Diagnose** — stage attribution + +1σ capacity tornado |
| `prescribe` | `bottleneck.json`, `prescription.json` | **4b. Prescribe** — CLA constraints/devices/tests for the primary capacity |
| `loop` | `closed_loop_result.json` | **5. Close the loop** — apply the dose-response, re-simulate, report ΔR; prints `R0 -> R1  ΔR=...` |
| `all` | all nine artifacts | steps 1–5 in one run |

Examples:

```bash
python -m hpx_sim.cli all --seed 20260715 --out artifacts
python -m hpx_sim.cli loop            # defaults; prints e.g. "R0 -> R1  ΔR=+0.041 ..."
```

Each subcommand deterministically recomputes its upstream stages (fixed RNG stream per stage:
roster 1, Monte Carlo 2, closed loop 3), so `mc` run alone produces exactly the same
`montecarlo_result.json` as the `mc` stage inside `all`.

## Artifacts

Land in `engine/artifacts/` by default (or `--out`). One file per contract schema:
`device_catalog, roster, scenario, affordance_eval, montecarlo_config, montecarlo_result,
bottleneck, prescription, closed_loop_result` (`.json`). Shapes/vocabulary: see
`../contract/CONTRACT.md`, `../contract/schemas/`, `../contract/enums.md`; golden examples in
`../contract/fixtures/` (frozen — never overwritten by the engine).

## Verify

```bash
python3 tests/verify.py     # dependency-free acceptance checks (schemas, determinism, monotonicity)
pytest                      # full suite, requires the [dev] extra
```

## Layout

```
hpx_sim/
  paths.py                 seeded per-stage RNG streams + canonical paths
  io/contract.py           schema loader + dependency-free validator + emit()
  catalog/devices.py       typed access to the frozen device catalog
  model/                   capacities & measurement model, PlayerVector, synergy graph
  data/synth.py            synthetic roster generator
  scenario/                geometry/difficulty + affordance weight tables
  affordance/funnel.py     perceive → select → realize funnel (core math)
  sim/                     fatigue model, Monte Carlo, bottleneck tornado
  cla/                     27-capacity CLA rule library + prescription builder
  loop/closed_loop.py      dose-response + inverse-measurement round trip + re-sim
  pipeline.py              orchestration (run_all)
  cli.py                   argparse entry point
```
