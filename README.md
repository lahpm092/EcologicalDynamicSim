# Ecological Dynamics Simulator — HPX Performance Lab

A desktop web simulator, grounded in **ecological dynamics**, that models soccer players as vectors
of capacity distributions, simulates the **affordance funnel** (objective → perceived → selected →
realized) in a 4v3 micro-scenario, runs **Monte Carlo** under constraints to find each player's
**bottleneck**, and prescribes **Constraint-Led Approach** training that uses the actual HPX
Performance Lab devices — then **closes the loop** with synthetic post-training data to show the
change in realized affordance rate.

Proof-of-concept on **synthetic data**. Formulas are transparent; assumptions are documented.

## Two agents, built in parallel

| Folder | Owner | What | Language | Brief |
|--------|-------|------|----------|-------|
| `engine/` | **Claude** | headless simulation engine, emits JSON artifacts | Python | `PLAN_CLAUDE.md` |
| `codex/webapp/` | **Codex** | desktop web app, 5 screens | React + TS | `codex/PLAN_CODEX.md` |
| `contract/` | shared, **frozen** | JSON Schemas + golden fixtures + semantics | — | `contract/CONTRACT.md` |
| `DESIGN.md` | shared | "Sepia Atlas" design system (sepia + low-poly) both agents build to | — | `DESIGN.md` |

**Collaboration (git):** Claude leads and owns `main`. Codex works on `codex/*` branches and opens
PRs; Claude reviews the diff (must touch only `codex/`), then merges. Contract stays green
(`python3 contract/validate_fixtures.py`) across every merge.

**The seam.** The two agents share only `contract/` (frozen v1.0.0). Codex builds the whole UI
against `contract/fixtures/*.json`; the engine is tested to emit those same shapes. Neither agent
writes into the other's folder, so they build fully in parallel. Integration at the end is a
one-line data-source switch in the webapp (fixtures → engine artifacts / FastAPI).

```
                 ┌─────────────────── contract/  (FROZEN) ───────────────────┐
   engine/ ────► │  schemas/*.schema.json   fixtures/*.json   CONTRACT.md     │ ◄──── codex/webapp/
   (Claude)      └────────────────────────────────────────────────────────────┘        (Codex)
   produces JSON artifacts                                          consumes fixtures now, artifacts later
```

## Contract-first rule

`contract/` is the source of truth. Changing a field means bumping the version in
`contract/CONTRACT.md#change-policy` and regenerating schemas, fixtures, and the webapp's TS types.
Validate any time with:

```bash
python3 contract/validate_fixtures.py     # -> ✅ ALL FIXTURES VALID
```

## Run

**Engine (Claude):**
```bash
cd engine && pip install -e ".[dev]"
python -m hpx_sim.cli gen-data --seed 20260715
python -m hpx_sim.cli loop --seed 20260715     # prints R0 -> R1  ΔR=…
pytest
```

**Webapp (Codex):**
```bash
cd codex/webapp && npm install
npm run sync:fixtures    # copy ../../contract/fixtures -> public/fixtures
npm run dev              # http://localhost:5173
```

## Screen 06 — Affordance theatre (three.js)

A live 3D companion to the analytical screens: the 12 roster players as **low-poly chess
pieces** (role → piece: ST queen, AM bishop, W/FB knight, CM/DM rook, CB king; opposition =
petrol pawns) on a sepia parchment pitch, rendered in three.js to the Sepia Atlas design
system. Three acts:

1. **The stage** — drag pieces into position, grant the ball, and watch affordance lanes
   (the same perceive → select → realize funnel as the engine, ported to TypeScript in
   `src/affordances/sim/`) recompute live; run a full multi-beat play with editorial captions.
2. **Strategy lab** — one button runs **4 boards × 10 plays = 40 randomized simulations**
   rendered in real time, then aggregates outcome-weighted **ideal positions** (gold ghost
   pieces + dispersion rings), a **who-affords-whom** pair ranking, and auto-captures two
   replay clips per player (signature + weakness).
3. **Player atlas** — a card per player (invented crest icons, no photos) with signature
   affordances, where they break down (funnel stage + implicated capacities), the
   device-backed training prescription from `player_plan.json`, and the captured clips
   replayed on looping cinematic boards.

The gate math mirrors `engine/FORMULAS.md` §4–6 exactly; dynamic-play extensions beyond the
engine's single-frame scene (release-point clearance, hold-streak press convergence,
second-ball recoveries priced by the engine's turnover priors) are documented inline in
`src/affordances/sim/`. Deterministic: same seed → identical 40-play campaign.

## Model in one paragraph

Each player is 27 latent capacities `{mu, sigma}` (0–100, pop mean 50 / sd 15) across perception,
decision, locomotor, neuromuscular, technical, physiology, resilience — derived from the 8 device
groups in the HPX menu. An affordance (e.g. a line-splitting pass) passes four gates: it must
**exist** (geometry), be **perceived** (vision capacities vs. time pressure), be **selected**
(competitive softmax over options, sharpened by decision quality/speed), and be **realized** (motor
capacities vs. difficulty, degraded by fatigue, lifted by synergy for cooperative actions). Monte
Carlo over constraints yields progression odds, turnover risk, fatigue, tissue flags, and a
bottleneck (which stage and which capacity most limits the realized rate). That bottleneck maps to a
device-backed CLA prescription; synthetic post-data re-runs the sim to show the lift. Full math:
`contract/CONTRACT.md` and `engine/FORMULAS.md`.

## Source

Device catalog transcribed from `HPX-Equipamiento-Performance-Lab.pdf` (8 groups, 35 devices) into
`contract/fixtures/device_catalog.json`.
