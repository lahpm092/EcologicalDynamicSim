# HPX Simulator Contract (v1.0.0 — FROZEN)

This is the **single source of truth** shared by the two agents. The Python engine (`engine/`,
Claude) *produces* these artifacts; the React webapp (`codex/webapp/`, Codex) *consumes* them.
Neither side may add, rename, or retype a field without bumping the version here and regenerating
`schemas/`, `fixtures/`, and the webapp's TS types.

- **Schemas:** `contract/schemas/*.schema.json` (JSON Schema draft 2020-12).
- **Golden fixtures:** `contract/fixtures/*.json` — one realistic, mutually-consistent example per
  schema. The webapp builds entirely against these; the engine is tested to reproduce their shape.
- **Vocabulary:** `contract/enums.md` (every controlled string).
- **Validator:** `python3 contract/validate_fixtures.py` → must print `✅ ALL FIXTURES VALID`.
  Run it in CI on both sides before building.

Units: distances in **meters** (pitch origin bottom-left, x = length/attacking axis, y = width),
velocities **m/s**, capacities on a **0–100** scale (population mean 50, sd 15), probabilities in
**[0,1]**, time in **ms** for device metrics unless suffixed otherwise.

---

## Artifacts (produced by → consumed by)

| Artifact | Engine command | UI screen |
|----------|----------------|-----------|
| `device_catalog.json` | `gen-data` | catalog references in Prescription |
| `roster.json` | `gen-data` | Roster / Player Vectors |
| `scenario.json` | `scenario` | Scenario Studio |
| `affordance_eval.json` | `scenario` | Scenario Studio (lanes) |
| `montecarlo_config.json` | `mc` (input) | MC Dashboard (run config) |
| `montecarlo_result.json` | `mc` | MC Dashboard |
| `bottleneck.json` | `bottleneck` | MC Dashboard (bottleneck panel) |
| `prescription.json` | `prescribe` | Prescription (CLA) |
| `closed_loop_result.json` | `loop` | Closed Loop |

---

## The affordance funnel (reference math — mirrored in `engine/FORMULAS.md`)

`z(mu) = (mu - 50) / 15`, `logistic(x) = 1 / (1 + e^-x)`. Slopes `k_p = 1.5`, `k_r = 1.4`.

1. **Objective** — geometry only. `difficulty d ∈ [0,1]` from lane clearance (min defender distance
   to the pass/run segment, scaled by pitch `space = pitch_length/40`), the closing `window`
   (`clearance / (1.5 + 3.5·press_intensity)`), and pass distance. A lane `exists` when clearance
   clears a per-type margin and the target is ahead of the carrier.
2. **Perceived** `p_perc = logistic(k_p·(Perc_eff − D_perc))`,
   `Perc_eff = 0.40·z(visual_reaction) + 0.25·z(mot_tracking) + 0.20·z(anticipation) + 0.15·z(scan_frequency)`,
   `D_perc = 1.0·d + 0.8·press + 0.5·(n_distractors/3) − 0.60`.
3. **Selected** — softmax over *perceived* options (competitive):
   `EV_i = value_i·p_real_i − turnover_i·(1−p_real_i)`,
   `tau = 0.5·exp(−0.5·z(decision_quality))·(1 + 0.6·max(0, time_demand − z(decision_speed)))`,
   `p_sel = softmax(EV/tau)`. Low decision quality or tight time → higher `tau` → noisier choice.
4. **Realized** `p_real = logistic(k_r·(Exec_eff·synergy − D_real − fatigue_penalty + bonus))`,
   `Exec_eff = Σ motor_weight·z(capacity)` (per affordance type),
   `D_real = −0.40 + 1.2·d`, `fatigue_penalty = 0.9·(1 − fatigue)`,
   `synergy = 1 + 0.25·edge_weight` for cooperative types (else 1),
   `bonus`: safe options carry a realize bonus (`hold_retain = 0.60`).

**Lane color** uses `S = exists · p_perc · p_real` (realizability of the option *if attempted*):
`green S ≥ 0.60 · yellow 0.30 ≤ S < 0.60 · red S < 0.30`. Selection competition (`p_sel`) is a
separate field, reported per lane and folded into the aggregate KPI — it does **not** dilute lane
color. The engine writes the resolved `color` so the UI never recomputes thresholds.

**Frame `realized_affordance_rate`** (KPI) = Σ over *progressive* lanes (`value ≥ 0.6`) of
`exists · p_perc · p_sel · p_real` — the end-to-end probability the carrier perceives, chooses, and
executes a progressive affordance. This is the master metric the whole loop tries to raise, and it is
consistent with the Monte Carlo "progress" outcome rate.

---

## Field notes (non-obvious semantics)

- **`player_vector.capacities`** must contain **all 27** keys from `enums.md`; each is `{mu, sigma}`.
  `sigma` is the player's own uncertainty (measurement + trait), used by the epistemic MC layer.
- **`roster.synergy_graph.edges[].weight`** = `0.35·tempo_sync + 0.35·spatial + 0.30·min(tempo,spatial)`;
  only cooperative affordance types read it. Edges are directed as authored but treated undirected on lookup.
- **`scenario.players[].id`** matches a roster id for `team:"attack"`; defenders use free ids
  (`d1..dn`) and are not required in the roster.
- **`affordance_eval.lanes[].to`** is `null` for solo affordances (`one_v_one_dribble`,
  `driving_run_into_space`, `hold_retain`). `geometry` carries endpoints in meters for drawing.
- **`montecarlo_result.per_condition[].stage_failures`** = share of *failed* trials attributed to
  each funnel stage (≈ sums to 1); it feeds the bottleneck's `stage_attribution`.
- **`bottleneck.capacity_sensitivity`** = ranked `+1σ` counterfactual uplift in realized rate per
  capacity (a tornado); `primary_capacity` is the top entry, `primary_stage` the dominant failure stage.
- **`prescription.devices[].device_id`** must exist in `device_catalog`; `use ∈ {measure, train, measure_train}`.
- **`closed_loop_result.resolved`** is `true` only if the targeted bottleneck stops being primary
  after the synthetic post-training shift. `delta_realized = post − baseline` (can be small/positive;
  a persistent bottleneck with a positive delta is a valid, realistic outcome).

---

## Change policy

Additive, backward-compatible fields → bump patch (1.0.x) and note here. Renames/retypes/removals →
bump minor or major, regenerate schemas + fixtures + TS types, and re-run the validator on both sides.
The `version` string appears in `device_catalog.json` and `roster.json`.

### v1.1.0 (additive — 2026-07-15)

Two **additive** artifacts for individualized plans + team analytics. No existing schema, fixture,
or enum changed; v1.0.0 consumers are unaffected.

| Artifact | Schema | Engine command | Notes |
|----------|--------|----------------|-------|
| `player_plan.json` | `schemas/player_plan.schema.json` | `team-report` | **Array**, one development plan per roster player run as the carrier of the baseline 4v3 scene under high press: baseline realized rate, top-3 ranked bottlenecks (+1σ tornado), one CLA prescription per bottleneck (same shape as `prescription.schema.json`, `$ref: hpx/prescription`), a weekly `device_schedule` referencing catalog device ids, and the closed-loop projected ΔR / post rate on the primary bottleneck. |
| `team_report.json` | `schemas/team_report.schema.json` | `team-report` | Squad analytics over those plans: `players` (the same plan array), `best_xi_by_role` (greedy highest-fit-first over a 2-2-1-2-1-2-1 formation, fit = role-weighted capacity μ), `on_ball_vs_off_ball` (ranked creator vs runner scores), `synergy_pairings` (top edges + cooperative affordances they unlock, realize multiplier `1 + 0.25·weight`), `squad_risk_flags` (`tissue_integrity` / `load_tolerance` μ < 45), `training_priorities` (capacities ranked by squad-aggregate +1σ uplift). |

Golden fixtures are generated **from the frozen v1.0.0 fixture roster + scenario** (seed 20260715)
so the fixture set stays mutually consistent, and are mirrored to `codex/webapp/public/fixtures/`.
Validator: `contract/validate_fixtures.py` remains frozen at the v1.0.0 checks;
`engine/tests/validate_fixtures_v11.py` runs those same checks **plus** the v1.1.0 schemas and
cross-references (regenerate via `engine/tests/gen_team_fixtures.py`).
