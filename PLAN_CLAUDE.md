# PLAN — CLAUDE (Simulation Engine) · Python

> **Your workstream.** You build the headless simulation engine under `engine/` and you own the
> frozen `contract/`. You never touch `codex/`. Codex builds the webapp against `contract/` in
> parallel and never touches `engine/`. The only thing between you is `contract/` — already authored
> and frozen (v1.0.0). Read `contract/CONTRACT.md` + `contract/enums.md` first.

## Role: lead + integrator (git)

You own `main`, `contract/`, `engine/`, and design authority (`DESIGN.md`). Codex works on `codex/*`
branches and opens PRs for your review.
- Commit your engine work directly to `main` (or short `engine/*` branches you self-merge).
- **Review Codex PRs**: check the branch diff against `codex/PLAN_CODEX.md` + `DESIGN.md`, verify it
  touches only `codex/`, run its build/screenshots when feasible, comment, then merge into `main`.
  Use `/code-review` on the branch diff for substantive PRs.
- Keep the frozen contract green: `python3 contract/validate_fixtures.py` must stay ✅ across merges.
- Any contract change is additive + version-bumped in `CONTRACT.md`, with regenerated fixtures.

## Mission

A transparent, testable engine that models soccer players as vectors of capacity distributions,
evaluates the affordance funnel (objective → perceived → selected → realized) for a 4v3 micro
scenario, runs Monte Carlo under constraints, classifies the bottleneck, prescribes a Constraint-Led
Approach block using real Performance Lab devices, and closes the loop with synthetic post-training
data. Every artifact it emits validates against `contract/schemas/` and matches the golden fixtures'
shape.

## Ground truth you already have

- **Reference model:** `scratchpad/gen_fixtures.py` already implements the *entire* funnel + MC +
  bottleneck + prescription + closed loop that produced the golden fixtures. **Port it into the
  module structure below** — do not reinvent the math. `contract/CONTRACT.md#the-affordance-funnel`
  is the spec; the fixtures are the expected output shape.
- **Device catalog:** transcribed from the PDF into `contract/fixtures/device_catalog.json`
  (8 groups, 35 devices, priorities, signal keys, cost bands). Mirror it to
  `engine/hpx_sim/catalog/devices.yaml` (or load the JSON directly) as the source of truth.

## Module layout (`engine/hpx_sim/`)

```
catalog/devices.py        # load device catalog (from contract JSON), typed access
model/capacities.py       # z-score helpers, 27 capacity keys, measurement model (signal->capacity, invertible)
model/player.py           # PlayerVector dataclass {mu,sigma}, sampling ~N(mu,sigma)
model/synergy.py          # synergy graph + edge_weight lookup
data/synth.py             # 12 archetyped players + device signals + synergy -> roster.json
scenario/geometry.py      # pitch, distances, segment clearance, difficulty(d), space factor
scenario/affordances.py   # affordance library (types, perceive/motor weights, value, turnover, coop, REALIZE_BONUS)
affordance/funnel.py      # p_perceive, p_select (softmax), p_realize, lane S + color, frame KPIs
sim/fatigue.py            # load accrual + fatigue penalty + tissue-flag logic
sim/montecarlo.py         # seeded trials, constraint grid sweep -> montecarlo_result.json
sim/bottleneck.py         # stage attribution + +1σ capacity sensitivity -> bottleneck.json
cla/library.py            # rule templates keyed by (stage, capacity) -> devices/tests/constraints
cla/prescribe.py          # fill a prescription from a bottleneck -> prescription.json
loop/closed_loop.py       # baseline -> prescribe -> synth post-data -> re-sim -> closed_loop_result.json
io/contract.py            # load/validate/emit JSON against contract/schemas (schema-validate on write)
cli.py                    # subcommands below
server.py                 # FastAPI (STRETCH): /players /scenario /simulate /prescribe /loop
```

Also: `engine/pyproject.toml` (package `hpx_sim`, deps: numpy; dev: pytest, jsonschema),
`engine/FORMULAS.md` (every formula + weight + assumption — expand `CONTRACT.md`'s math section),
`engine/tests/`, `engine/artifacts/` (gitignored output).

## Build order

- **E1 — catalog + measurement model.** `catalog/devices.py`, `model/capacities.py` (27 keys, `z()`,
  weighted signal→capacity with a documented weight table, and the *inverse* used later for post-data).
- **E2 — synthetic data.** `data/synth.py`: archetype profiles (`perceptor, athlete, technician,
  engine, fragile_elite, balanced, connector, poacher`), device-signal emission with noise, synergy
  graph. `hpx_sim ... gen-data` writes `roster.json` + `device_catalog.json` matching fixtures.
- **E3 — scenario + funnel.** `scenario/*`, `affordance/funnel.py`. `scenario` command writes
  `scenario.json` + `affordance_eval.json` (lanes with `S`+`color`, KPIs). Match the fixture's
  color semantics exactly (color from `exists·p_perc·p_real`; `p_sel` separate; KPI = progressive
  end-to-end sum).
- **E4 — Monte Carlo + fatigue.** `sim/montecarlo.py`, `sim/fatigue.py`. Seeded, epistemic
  (`sample_capacities`) + aleatoric layers, constraint grid, `stage_failures`, tissue flags, CI95.
- **E5 — bottleneck.** `sim/bottleneck.py`: stage attribution from `stage_failures`, `+1σ` tornado
  (use the fast deterministic `det_realized` estimator from the reference for sensitivity).
- **E6 — CLA + closed loop.** `cla/*` rule library (extend beyond the reference's 6 rules to cover
  each primary capacity/stage), `loop/closed_loop.py` (dose-response + `responder_rate` + regenerate
  consistent signals via the inverse measurement model, re-sim, ΔR, `resolved`).
- **E7 — individualized plans + team analytics (client value).** `cla/team.py`:
  run the full pipeline **for every player** → a per-player **development plan** (baseline realized
  rate, ranked bottlenecks, prescription block, device schedule, projected ΔR) and a **team report**
  (best XI / role fit from capacity–role match, on-ball vs off-ball strengths, synergy-driven
  pairings, squad-wide risk flags, and "who to train on what" priorities). Emit additive artifacts
  `player_plan.json` (array) + `team_report.json` with schemas added to `contract/` as **v1.1.0**
  (additive, backward-compatible; regenerate fixtures + bump `CONTRACT.md`). These power the
  whole-team tracking the client cares about.
- **E8 — CLI + IO + tests + FastAPI.** `io/contract.py` validates every write against
  `contract/schemas` (reuse the dependency-free validator pattern from `contract/validate_fixtures.py`
  — numpy + stdlib only, no `jsonschema`/`pip` needed). Wire all subcommands. FastAPI `server.py`
  exposing `/roster /scenario /simulate /prescribe /loop /team-report` for live UI use. Tests below.

## CLI (`python -m hpx_sim.cli <cmd>`)

`gen-data` · `scenario` · `mc` · `bottleneck` · `prescribe` · `loop` · `team-report` · `all` — each
`--seed`, `--out DIR` (default `engine/artifacts/`), writing schema-valid JSON. `loop` prints
`R0 → R1  ΔR=…`; `all` runs the whole pipeline end-to-end for the demo; `team-report` writes
`player_plan.json` + `team_report.json`.

## Verification (must pass)

- `pytest`: (1) every emitted artifact validates against its schema via `io/contract.py` + the
  `jsonschema` lib; (2) **determinism** — fixed seed reproduces identical JSON across runs;
  (3) **monotonicity** unit tests — higher capacity ⇒ higher stage prob; more fatigue ⇒ lower
  `p_real`; tighter time ⇒ higher selection noise (`tau`); (4) `gen-data` output validates against
  `roster.schema.json` and has 12 players × 27 capacities.
- `python3 contract/validate_fixtures.py` still prints `✅` (you must not break the frozen contract).
- End-to-end: `cli.py loop --seed 20260715` prints a positive ΔR on the targeted bottleneck.
- Run the `/verify` skill on the closed-loop flow before declaring done.

## Rules

- **Never edit `contract/` schemas or `codex/`.** If the model genuinely needs a new field, propose a
  contract version bump in `CONTRACT.md#change-policy` and stop — do not silently diverge.
- Keep every formula transparent: one documented weight table per stage, assumptions in `FORMULAS.md`.
- Deterministic only: seed all RNG; no wall-clock in engine logic.
