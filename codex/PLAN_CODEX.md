# PLAN — CODEX (Desktop Web Simulator) · React + TypeScript

> **Your workstream.** You build the desktop web app under `codex/webapp/`. You depend on **only**
> `../contract/` (frozen v1.0.0) — schemas, `enums.md`, `CONTRACT.md`, and the golden fixtures in
> `../contract/fixtures/`. You never read or import anything from `../engine/`. A running Python
> engine is **not** required at any point: build the entire UI against the static fixtures, which are
> already copied into `webapp/public/fixtures/`. When the engine later exports real artifacts, they
> have the identical shape, so integration is a one-line data-source switch.

## Mission

A polished, single-page desktop simulator with five screens that make the ecological-dynamics model
legible: player capacity vectors, a live 4v3 pitch with green/yellow/red affordance lanes, a Monte
Carlo dashboard with a bottleneck diagnosis, a CLA prescription view, and a closed-loop before/after.
Read `../contract/CONTRACT.md` first — it defines every field, unit, the funnel, and the color rule.

## Stack & scaffold (already stubbed in `webapp/`)

- **Vite + React 18 + TypeScript**, **Zustand** for state, plain CSS modules or a tiny utility layer
  (no heavy UI kit). Charts: hand-rolled **SVG** (radar, tornado, distributions, pitch) — no external
  chart lib needed; keep it self-contained. Dark/light via `prefers-color-scheme` + a toggle.
- `webapp/package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`,
  `src/App.tsx` are scaffolded. `npm install && npm run dev` runs a placeholder that already loads a
  fixture — replace it screen by screen.
- **Contract types:** `src/contract/types.ts` is stubbed with hand-written interfaces mirroring the
  schemas. Keep them in sync with `../contract/schemas/`; optionally generate them with
  `json-schema-to-typescript` via `npm run gen:types`.
- **Data layer:** `src/data/source.ts` exposes `loadRoster()`, `loadScenario()`, `loadAffordanceEval()`,
  `loadMonteCarlo()`, `loadBottleneck()`, `loadPrescription()`, `loadClosedLoop()`, `loadCatalog()`.
  It reads from `/fixtures/*.json` (Vite serves `public/`) behind a `DataSource` interface. Later a
  `HttpSource` hitting the engine's FastAPI drops in without touching screens. **Fixtures are synced
  from the contract** via `npm run sync:fixtures` (copies `../contract/fixtures` → `public/fixtures`).

## Folder layout (`webapp/src/`)

```
contract/types.ts         # TS interfaces for all 10 artifacts (mirror ../contract/schemas)
data/source.ts            # DataSource interface + FixtureSource (default) + HttpSource (later)
state/store.ts            # Zustand: selected player, scenario constraints, active screen
components/               # RadarChart, PitchCanvas, LaneOverlay, FunnelBar, Tornado, DistBar, StatTile, DeviceChip, ColorLegend
screens/                  # Roster, ScenarioStudio, MonteCarlo, Prescription, ClosedLoop
styles/                   # tokens (colors incl. green/yellow/red lane palette), layout
App.tsx                   # left nav (5 screens) + theme toggle + data-source badge
```

## Screens (build in this order)

**W1 — scaffold + contract types + data layer.** Get `loadRoster()` rendering a raw list, theme
toggle, left-nav shell. Everything else builds on this.

**W2 — Roster / Player Vectors** (`roster.json`, `device_catalog.json`)
- Player grid; select one → **radar chart** of 27 capacities grouped into the 7 groups, each spoke
  showing `mu` with a **±σ uncertainty band**. Archetype + role badges.
- **Synergy graph:** nodes = players, edges from `synergy_graph.edges` with width ∝ `weight`; hover
  highlights a player's strongest partnerships. (Force-directed or a simple circular layout is fine.)

**W3 — Scenario Studio (4v3)** (`scenario.json`, `affordance_eval.json`) — the centerpiece
- **Top-down pitch** (SVG, meters → px) with the progression line, attackers (blue), defenders (red),
  ball. Players are **draggable** (updates local scenario state; recompute stays stubbed until engine
  is wired — for now, dragging re-reads the fixture / interpolates, that's fine for the POC).
- **Affordance lanes:** draw each lane from `lanes[].geometry` colored by `lanes[].color`
  (green/yellow/red per `ColorLegend`). Non-existent lanes (`exists:false`) shown faint/dashed.
- **Lane inspector:** click a lane → **FunnelBar** breakdown `exists → p_perc → p_sel → p_real → S`
  with the numbers, plus `type`, `to`, `difficulty`, cooperative flag.
- **Constraint knobs** (from `scenario.constraints`, ranges in `enums.md`): press intensity, pitch
  size, numeric relation, target rule, fatigue precondition, ball speed. Wire them to state; show the
  KPI tiles (`realized_affordance_rate`, `progression_prob`, `turnover_risk`) from `kpis`.

**W4 — Monte Carlo Dashboard** (`montecarlo_result.json`, `montecarlo_config.json`, `bottleneck.json`)
- Run-config summary (n_trials, seed, sampling). **Condition comparison** across
  `per_condition[]`: realized_rate (with CI95 whiskers), progression_odds, turnover_risk,
  tissue_flag_rate — as grouped bars; a small **fatigue trajectory** line per condition.
- **Bottleneck panel:** `stage_attribution` as a 3-segment bar (perceive/select/realize) +
  **capacity-sensitivity Tornado** (`capacity_sensitivity[]`, `delta_rate` per capacity). Headline
  the `label`, `primary_stage`, `primary_capacity`.

**W5 — Prescription (CLA)** (`prescription.json`) + **Closed Loop** (`closed_loop_result.json`)
- **Prescription card:** hypothesis; three constraint columns (task / environment / individual);
  **device chips** (look up name/group from `device_catalog`, badge the `use`); tests list; expected
  adaptation (`capacity`, `+delta_mu` over `weeks`, responder rate); transfer check.
- **Closed Loop:** baseline vs post side-by-side — realized_rate **ΔR** as the hero stat, bottleneck
  before/after (with `resolved` badge), and the `capacity_change` before→after bar. A "Run cycle"
  button animates baseline → post.

## Design bar

Before writing chart/pitch/tile code, load the **`dataviz`** skill (color, legends, tornado, stat
tiles) and the **`artifact-design`** fundamentals. Keep the lane palette accessible in both themes;
green/yellow/red must stay distinguishable for color-vision deficiency (pair color with
icon/label/position, not color alone).

## Acceptance criteria

- `npm run dev` boots with **no console errors**; all five screens navigable.
- Every screen renders purely from `public/fixtures/*.json` with **no engine dependency**.
- Radar shows uncertainty bands; pitch shows correctly-colored lanes matching `affordance_eval.json`;
  MC dashboard shows the bottleneck tornado; closed loop shows ΔR.
- Types compile (`npm run build`) with no `any` on contract boundaries.
- Verify visually with the `/run` skill (launch dev server, screenshot each screen).

## Rules

- **Only** import from `src/` and read `/fixtures/*.json`. Never import from `../engine/`.
- Treat `../contract/` as read-only. If you find a field you need that isn't in a schema, flag it in
  `CONTRACT.md#change-policy` terms — don't invent contract fields.
- Keep the `DataSource` seam clean so swapping `FixtureSource` → `HttpSource` needs zero screen edits.
