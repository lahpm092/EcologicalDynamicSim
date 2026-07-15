# HPX Ecological Dynamics Simulator — Model Formulas (v1.0.0)

This document is the full, human-readable derivation of every formula, weight table, and
constant in the `hpx_sim` engine. It mirrors the summary in `contract/CONTRACT.md` but with
complete derivations and a worked example. Every number here is sourced from the pinned
reference model (`engine/reference_model.py`) as ported into the `hpx_sim` modules cited in
each section — the code is the authority; this document restates it exactly.

Units: distances in **meters** (pitch origin bottom-left, x = attacking axis), velocities in
**m/s**, capacities on a **0–100** scale, probabilities in **[0, 1]**.

---

## 0. Assumptions (read first)

The engine is a *synthetic, deterministic demonstrator* of the ecological-dynamics loop —
not a fitted statistical model. Its explicit assumptions:

1. **Gaussian capacities.** Each capacity is a latent trait ~ N(mu, sigma) on a 0–100 scale
   with population mean **50** and population SD **15** (`POP_MEAN`, `POP_SD` in
   `hpx_sim/model/capacities.py`). `sigma` is the *player's own* epistemic uncertainty
   (measurement + trait variability), not the population SD.
2. **Higher is always better.** Reaction-time / variability signals are inverted before they
   become a capacity (high `visual_reaction` = fast; high `coordination_var` = well-regulated).
3. **Synthetic data.** The 12-player roster, positions, synergy edges, and archetype offsets
   are authored, seed-jittered constructs (`hpx_sim/data/synth.py`), not measured athletes.
4. **Static frame.** The 4v3 scenario is a single frozen snapshot; players have zero velocity.
   Dynamics enter only through the press/fatigue/pitch constraint knobs.
5. **Logistic gates.** Perceive and realize are logistic functions of a (skill − demand)
   margin, with hand-set slopes k_p = 1.5, k_r = 1.4. Selection is a softmax over expected
   value with a skill-dependent temperature.
6. **Determinism.** All randomness flows from one seed (default **20260715**) through
   `numpy.random.SeedSequence([seed, stream])` with fixed per-stage streams
   (roster = 1, Monte Carlo = 2, closed loop = 3; `hpx_sim/paths.py`). No wall-clock anywhere.
   The same seed reproduces every artifact byte-for-byte.
7. **Coherent training response.** The closed loop assumes all device signals feeding a
   capacity move together to the new value (Section 9) — the strongest single assumption.

---

## 1. Capacity scale and z-scoring

Source: `hpx_sim/model/capacities.py`.

There are **27 capacities** in 7 groups (see `contract/enums.md`):

| group | capacities | funnel stage |
|---|---|---|
| `perception` | `visual_reaction, mot_tracking, anticipation, quiet_eye, scan_frequency` | perceive |
| `decision` | `decision_speed, decision_quality, option_generation` | select |
| `locomotor` | `acceleration, max_speed, cod_agility, repeated_sprint` | realize |
| `neuromuscular` | `power_rsi, max_force, eccentric_strength, fv_balance` | realize |
| `technical` | `execution_fidelity, coordination_var, bilateral_symmetry, first_touch` | realize |
| `physiology` | `vo2max, lactate_threshold, running_economy, fatigue_resistance` | realize |
| `resilience` | `hrv_readiness, tissue_integrity, load_tolerance` | realize |

All funnel math operates on population z-scores:

```
z(mu) = (mu − 50) / 15
logistic(x) = 1 / (1 + e^(−x))
```

`STAGE_OF_CAPACITY` maps perception → `perceive`, decision → `select`, everything else →
`realize`; the bottleneck and closed loop use this mapping to label stages.

---

## 2. Measurement model (signals → capacity) and its exact inverse

Source: `hpx_sim/model/capacities.py` (`CAP_SIGNALS`, `measure`, `invert_measurement`).

Each capacity `mu` is a weighted average of device *signals*, each pre-converted to the same
0–100 capacity-equivalent scale (reaction-time / variability signals inverted so higher =
better). Every capacity has a primary and secondary signal:

```
mu(cap) = 0.70 · signal_primary + 0.30 · signal_secondary        (weights sum to 1)
```

(`_PRIMARY_W = 0.70`, `_SECONDARY_W = 0.30`; signal keys are `{cap}_primary`,
`{cap}_secondary`.)

**Inverse.** Because signals share the capacity's units and weights sum to 1, the model is
exactly invertible *under a coherent-response assumption*: to hit a target `mu`, every
contributing signal moves to that same value:

```
invert_measurement(cap, mu*) = { every signal := mu* }
measure(cap, invert_measurement(cap, mu*)) == mu*                (exact identity)
```

The closed loop (Section 9) uses this inverse to synthesize post-training device signals that
are consistent with a shifted capacity, then re-measures them to recover the vector — a full
round trip through the measurement model, mirroring how real post-tests would be re-scored.

---

## 3. Synthetic roster and synergy graph

Source: `hpx_sim/data/synth.py`, `hpx_sim/model/synergy.py`.

**Player capacity generation** (RNG stream 1). For player of archetype `a`, group `g`,
capacity `k`:

```
mu    = clip( 50 + ARCH[a][g] + SPECIAL[a].get(k, 0) + jitter·N(0, 3),  8, 96 )
sigma = clip( base_sd + N(0, 1),  3.5, 12 )
base_sd = 6.0 + 2.5·[g ∈ {resilience, perception}]        (lower-confidence groups)
```

with `jitter = 1.0`. `ARCH` is the archetype → per-group offset table (points on 0–100), e.g.
`perceptor: perception +18, decision +12, technical +2, locomotor −4, neuromuscular −4,
physiology −2, resilience +2`; `SPECIAL` layers capacity-specific nudges (e.g. `perceptor:
visual_reaction +8, scan_frequency +6`; `fragile_elite: tissue_integrity −8,
load_tolerance −8`). Full tables in `hpx_sim/data/synth.py`. The roster is 12 fixed
players (`ROSTER_SPEC`), each with all 27 capacities.

**Synergy edge weight** (undirected on lookup, authored directed):

```
weight = 0.35·tempo_sync + 0.35·spatial + 0.30·min(tempo_sync, spatial)
```

Only cooperative affordance types read it (Section 5).

---

## 4. Objective stage — geometry and lane difficulty

Source: `hpx_sim/scenario/geometry.py`.

Baseline scene: 40×30 m pitch, progression line x = 32, carrier **p01** at (20, 15),
attackers p05 (28.5, 20), p08 (27, 10), p02 (24, 26); defenders d1 (26, 16), d2 (29, 12),
d3 (28, 22.5). Default constraints: `press_intensity 0.5`, `fatigue_precondition 0.0`,
`ball_speed 18`, `numeric_relation "4v3"`.

**Segment clearance** = minimum Euclidean distance from any defender to the pass/run segment
p→q (point-to-segment projection, `seg_clearance`).

**Difficulty** `d ∈ [0.02, 0.98]` of moving the ball from p to q under press:

```
clr     = seg_clearance(p, q) · space,    space = pitch_length / 40
closing = 1.5 + 3.5·press
window  = clr / closing                               (time-window proxy, m per closing-speed)
d = clip( 0.45·(1 − min(clr, 4)/4)
        + 0.35·(1 − min(window, 2)/2)
        + 0.20·(min(dist(p,q), 22)/22),   0.02, 0.98 )
```

Reference scales: `CLR_REF = 4` m, `WIN_REF = 2`, `DIST_REF = 22` m; component weights
0.45 / 0.35 / 0.20 (clearance / window / distance). Higher press shrinks the window and
raises difficulty; a longer pitch (space > 1) inflates effective clearance and lowers it.

**Candidate lanes** (fixed set, `hpx_sim/scenario/affordances.py`): l1/l2 line-splitting
passes to p05/p08, l3 through-ball to p05's run (+3 m x), l4 switch to p02, l5 1v1 dribble
(carrier +6, +1), l6 give-and-go with p08, l7 driving run (+9, −2), l8 hold/retain (−2, 0).

**Existence gates:**

```
hold_retain:                          exists always;  d = 0.10, clr = 9.0 (fixed)
one_v_one_dribble, driving_run:       exists ⇔ clr > 0.4
all passing lanes:                    exists ⇔ clr > 0.8  AND  q_x ≥ C_x − 2   (target ahead)
```

`ndist` = number of defenders within 4 m of the lane target q (distractor count).

---

## 5. Affordance value tables

Source: `hpx_sim/scenario/affordances.py`.

**Perceive weights** (shared across types, sum to 1):

```
PERC_W = visual_reaction 0.40 · mot_tracking 0.25 · anticipation 0.20 · scan_frequency 0.15
```

**Motor (execution) weights per affordance type** (each row sums to 1):

| type | weights |
|---|---|
| `line_splitting_pass` | execution_fidelity .45, first_touch .20, max_force .15, power_rsi .10, bilateral_symmetry .10 |
| `through_ball_timing_run` | execution_fidelity .35, acceleration .25, anticipation .15, first_touch .15, max_force .10 |
| `third_man_run` | acceleration .35, execution_fidelity .25, cod_agility .20, repeated_sprint .20 |
| `switch_of_play` | max_force .35, execution_fidelity .30, fv_balance .20, bilateral_symmetry .15 |
| `one_v_one_dribble` | cod_agility .35, acceleration .25, first_touch .20, execution_fidelity .20 |
| `give_and_go` | first_touch .30, execution_fidelity .25, acceleration .25, cod_agility .20 |
| `driving_run_into_space` | acceleration .35, max_speed .30, repeated_sprint .20, cod_agility .15 |
| `hold_retain` | first_touch .45, execution_fidelity .35, coordination_var .20 |

**Value / turnover priors per type:**

| type | value | turnover |
|---|---|---|
| `through_ball_timing_run` | 1.00 | 0.40 |
| `line_splitting_pass` | 0.90 | 0.35 |
| `third_man_run` | 0.85 | 0.28 |
| `give_and_go` | 0.80 | 0.33 |
| `driving_run_into_space` | 0.75 | 0.25 |
| `one_v_one_dribble` | 0.70 | 0.45 |
| `switch_of_play` | 0.60 | 0.30 |
| `hold_retain` | 0.15 | 0.05 |

**Cooperative set** (reads a synergy edge): `through_ball_timing_run`, `third_man_run`,
`give_and_go`. **Realize bonus**: `REALIZE_BONUS = {hold_retain: 0.60}` (safe options are
intrinsically high-probability); all other types get 0.

---

## 6. The affordance funnel (four stages)

Source: `hpx_sim/affordance/funnel.py`. Slopes `K_P = 1.5`, `K_R = 1.4`.

### 6.1 Perceive

```
Perc_eff = Σ_k PERC_W[k] · z(mu[k])
D_perc   = 1.0·d + 0.8·press + 0.5·(ndist/3) − 0.60
p_perc   = logistic( 1.5 · (Perc_eff − D_perc) )
```

(constants `W_D_DIFF = 1.0`, `W_D_PRESS = 0.8`, `W_D_DIST = 0.5`, `PERC_OFFSET = 0.60`).
A non-existent lane has `p_perc = 0`.

### 6.2 Select (competitive softmax)

Per-lane expected value and skill-dependent temperature:

```
EV_i = value_i · p_real_i − turnover_i · (1 − p_real_i)
time_demand = 0.6 + 0.8·press
tau = 0.5 · exp(−0.5 · z(decision_quality)) · (1 + 0.6 · max(0, time_demand − z(decision_speed)))
p_sel = softmax( EV / max(tau, 1e−3) )      over existing lanes (non-existing get EV = −9 → 0)
```

(constants `TAU_BASE 0.5`, `TAU_DQ_COEF 0.5`, `TAU_TIME_COEF 0.6`, `TIME_DEMAND_BASE 0.6`,
`TIME_DEMAND_PRESS 0.8`). Low decision quality or tight time → higher tau → noisier, more
uniform choice; high skill → sharper, more greedy choice.

### 6.3 Realize

```
Exec_eff  = Σ_k MOTOR_W[type][k] · z(mu[k])
fat_pen   = 0.9 · (1 − fatigue)                fatigue ∈ [0,1], 1 = fresh (FATIGUE_COEF = 0.9)
D_real    = −0.40 + 1.2·d                      (REALIZE_D0 = −0.40, REALIZE_D_DIFF = 1.2)
synergy   = 1 + 0.25·edge_weight(carrier, to)  for cooperative types, else 1   (SYNERGY_COEF = 0.25)
bonus     = REALIZE_BONUS.get(type, 0)
p_real    = logistic( 1.4 · (Exec_eff·synergy − D_real − fat_pen + bonus) )
```

The fatigue penalty is **additive** on the margin (not multiplicative on skill) so it bites
even when `Exec_eff ≈ 0` (population-average performer).

### 6.4 Lane color and frame KPIs

```
S = exists · p_perc · p_real          (realizability of the option IF attempted)
color: green if S ≥ 0.60;  yellow if 0.30 ≤ S < 0.60;  red if S < 0.30
```

Selection competition (`p_sel`) is reported per lane but deliberately does **not** dilute
color — a great option stays green even if the player would rarely pick it.

Frame KPIs (a lane is *progressive* when `value ≥ 0.60`, `PROGRESSIVE_VALUE`):

```
realized_affordance_rate = Σ_{progressive lanes} exists · p_perc · p_sel · p_real     (master KPI)
progression_prob         = Σ_{all lanes}        exists · p_perc · p_sel · p_real · value
turnover_risk            = Σ_{all lanes}        p_sel · turnover
best_lane_id             = argmax_lane S
```

All three are clipped to [0, 1]. `realized_affordance_rate` is the end-to-end probability the
carrier perceives, chooses, *and* executes a progressive affordance in this frame — the
quantity the whole closed loop tries to raise, consistent with the Monte Carlo "progress"
outcome.

### 6.5 Fast deterministic estimator (`det_realized`)

Used by the sensitivity tornado (Sections 8–9) to avoid a full MC per counterfactual:

```
det_realized(mu, press) = p_perc · p_real  of the max-EV progressive existing lane
                          (EV = value·p_real − turnover·(1 − p_real));  0 if none exists
```

---

## 7. Monte Carlo procedure

Source: `hpx_sim/sim/montecarlo.py`, `hpx_sim/sim/fatigue.py`. RNG stream 2.
`DEFAULT_N_TRIALS = 6000` per condition.

**Constraint grid** (4 conditions):

| label | press | fatigue_pre | pitch_length |
|---|---|---|---|
| baseline 4v3 · med press | 0.50 | 0.0 | 40 |
| high press | 0.85 | 0.0 | 40 |
| larger pitch | 0.50 | 0.0 | 52 |
| fatigued · high press | 0.85 | 0.6 | 40 |

**Each trial** (two noise layers):

1. **Epistemic draw:** sample the carrier's capacity vector `mu_k ~ N(mu_k, sigma_k)`,
   clipped to [5, 98] (`PlayerVector.sample`).
2. **Fatigue factor:** `fatigue = clip(1 − 0.5·fat_pre − 0.02·U(0,1), 0.4, 1.0)`
   (`FAT_PRE_COEF 0.5`, `FAT_NOISE_COEF 0.02`, bounds [0.4, 1.0]).
3. **Aleatoric funnel:**
   - compute lanes (Section 6.1/6.3 probabilities) with `space = pitch_length/40`;
   - **perceive**: each existing lane independently survives with prob `p_perc`; if none
     survive → outcome `("fail", "perceive")`;
   - **select**: softmax over surviving lanes (same tau formula, sampled draw); choosing
     `hold_retain` counts as `("fail", "select")` (a safe non-answer);
   - **realize**: Bernoulli(`p_real`) of the chosen lane; success →
     `"progress"` if `value ≥ 0.6` else `"ok"`; failure → `("turnover", "realize")`.

**Per-trial load and tissue model:**

```
load = (0.6 + 0.8·press) · (1 + fat_pre)                       (LOAD_BASE, LOAD_PRESS)
trajectory increment = linspace(fat_pre, fat_pre + 0.15·load, 6)   (6 steps, TRAJ_LOAD_COEF 0.15)
tissue flag fires ⇔ load > 1.1 AND (load_tolerance < 45 OR tissue_integrity < 45)
                    AND U(0,1) < 0.5
```

**Aggregation per condition** (`rr = realized/n` where realized counts `"progress"` trials):

```
realized_rate, progression_odds, turnover_risk = counts / n
ci95 = rr ± 1.96·sqrt(rr(1−rr)/n), clipped to [0,1]
stage_failures[s] = (failed trials attributed to stage s) / (total failed trials)   (sums to 1)
fatigue = { mean_end_load, trajectory (mean 6-step curve) }
tissue_flag_rate = tissue flags / n
```

`stage_failures` counts `fail` and `turnover` outcomes by the stage where they occurred; it
feeds the bottleneck's `stage_attribution` directly.

---

## 8. Bottleneck diagnosis

Source: `hpx_sim/sim/bottleneck.py`. Target condition defaults: label `"high press"`,
press 0.85.

1. **Stage attribution** = `stage_failures` of the target MC condition;
   `primary_stage = argmax`.
2. **Capacity sensitivity (tornado):** for each of the 27 capacities,

   ```
   delta_rate(cap) = det_realized(mu with mu_cap := min(98, mu_cap + sigma_cap), press)
                   − det_realized(mu, press)
   ```

   i.e. a deterministic **+1σ counterfactual** uplift, ranked descending; the top 12 are
   reported (`TOP_SENS = 12`). `primary_capacity` = top entry.
3. **Severity** `= clip(stage_failures[primary_stage] + delta_rate[top], 0, 1)`.
4. **Label** = `"{Perception|Decision|Execution}-limited: {primary_capacity} under high press"`
   via `STAGE_LABELS` (perceive → Perception-limited, select → Decision-limited,
   realize → Execution-limited).

---

## 9. CLA prescription and closed-loop dose-response

Sources: `hpx_sim/cla/library.py`, `hpx_sim/cla/prescribe.py`, `hpx_sim/loop/closed_loop.py`.
RNG stream 3.

**Rule library.** `RULES` maps **all 27 capacities** (the reference had ~6; the port extends
coverage) to a Constraint-Led template: devices (`device_id` must exist in the frozen
`device_catalog.json`, `use ∈ {measure, train, measure_train}`), tests (always including
`sim_realized_rate` as the transfer KPI), and task / environment / individual constraints.
Stage attribution reuses `STAGE_OF_CAPACITY`.

**Prescription** for the bottleneck's `primary_capacity` fills the template plus the expected
adaptation defaults:

```
delta_mu = 12.0 points     weeks = 6     responder_rate = 0.8
```

**Closed loop:**

1. **Baseline** `R0` = Monte Carlo progress-rate (n = 6000) at press 0.85, fat_pre 0
   (`fatigue = clip(1 − 0.5·fat_pre, 0.4, 1) = 1`), sampling capacities as in Section 7.
2. **Dose-response:** effective shift `delta = delta_mu · responder_rate = 12.0·0.8 = 9.6`.
   Target `mu* = min(98, mu_cap + delta)`; post-training signals are synthesized via
   `invert_measurement(cap, mu*)` and re-measured (`measure`) — the exact round trip of
   Section 2 — giving `after_mu == mu*`.
3. **Re-sim** `R1` with `mu_cap := after_mu` (same MC procedure, same stream, continuing RNG
   state). `delta_realized = R1 − R0`.
4. **Post tornado:** recompute the +1σ sensitivity ranking on the shifted vector;
   `new_primary` = new top capacity, `new_stage = STAGE_OF_CAPACITY[new_primary]`.
   `resolved = (new_primary != primary_cap)` — true only if the targeted bottleneck stops
   being the primary limiter. A persistent bottleneck with a positive `delta_realized` is a
   valid, realistic outcome.

---

## 10. Worked example (seed 20260715, lane l1, baseline press 0.5, fresh)

Carrier p01 "Nadia Okafor" (perceptor). Generated mu values used below:
`visual_reaction 77.6, mot_tracking 70.7, anticipation 73.6, scan_frequency 73.9,
decision_quality 59.6, decision_speed 61.4, execution_fidelity 59.3, first_touch 53.6,
power_rsi 46.0, bilateral_symmetry 44.9, max_force 44.6`.

**Geometry** — lane l1 (`line_splitting_pass` p01 → p05, (20,15) → (28.5,20)):

```
dist = 9.8615 m;  clearance = 2.1802 m (nearest: d1);  space = 1
closing = 1.5 + 3.5·0.5 = 3.25;  window = 2.1802/3.25 = 0.6708
d = 0.45·(1 − 2.1802/4) + 0.35·(1 − 0.6708/2) + 0.20·(9.8615/22)
  = 0.2047 + 0.2326 + 0.0897 = 0.527
exists: clr 2.18 > 0.8 and 28.5 ≥ 18 ✓;  ndist = 1 (only d3 within 4 m of p05)
```

**Perceive:**

```
Perc_eff = 0.40·z(77.6) + 0.25·z(70.7) + 0.20·z(73.6) + 0.15·z(73.9)
         = 0.40·1.840 + 0.25·1.380 + 0.20·1.573 + 0.15·1.593 = 1.6347
D_perc   = 1.0·0.527 + 0.8·0.5 + 0.5·(1/3) − 0.60 = 0.4937
p_perc   = logistic(1.5·(1.6347 − 0.4937)) = logistic(1.7115) = 0.847
```

**Realize** (non-cooperative → synergy = 1; fresh → fat_pen = 0; bonus = 0):

```
Exec_eff = 0.45·z(59.3) + 0.20·z(53.6) + 0.10·z(46.0) + 0.10·z(44.9) + 0.15·z(44.6)
         = 0.2790 + 0.0480 − 0.0267 − 0.0340 − 0.0540 = 0.2123
D_real   = −0.40 + 1.2·0.527 = 0.2324
p_real   = logistic(1.4·(0.2123 − 0.2324)) = logistic(−0.0281) = 0.493
```

**Select** (over the 7 existing lanes):

```
tau = 0.5·exp(−0.5·0.640)·(1 + 0.6·max(0, 1.0 − 0.760)) = 0.5·0.7261·1.144 = 0.4154
EV(l1) = 0.90·0.493 − 0.35·(1 − 0.493) = 0.266;   softmax over EVs → p_sel(l1) = 0.165
```

**Lane summary:** `S(l1) = 0.847·0.493 = 0.418` → **yellow**. Full engine frame at seed
20260715: l8 hold_retain is the only green (S 0.806, but value 0.15 — safe non-answer),
l1–l4/l6 yellow, l5 non-existent, l7 red. KPIs: `realized_affordance_rate 0.369,
progression_prob 0.324, turnover_risk 0.305, best_lane_id l8`. (The frozen
`affordance_eval.json` fixture shows the same qualitative pattern with slightly different
values — the Phase-0 reference drew all roster jitter from one sequential RNG, while the
engine uses independent per-stage streams, so the generated mu values differ by a point or
two. The formulas and geometry are identical.) The perceptor sees plenty (p_perc ≈ 0.85+ everywhere) but execution
capacities near/below the mean cap `p_real` around 0.5 — an **Execution-limited** profile,
which is exactly what the bottleneck stage then reports under high press.

---

## 11. Where each constant lives

| constant | value | file |
|---|---|---|
| POP_MEAN / POP_SD | 50 / 15 | `model/capacities.py` |
| signal weights | 0.70 / 0.30 | `model/capacities.py` |
| K_P / K_R | 1.5 / 1.4 | `affordance/funnel.py` |
| D_perc weights, offset | 1.0, 0.8, 0.5, −0.60 | `affordance/funnel.py` |
| D_real | −0.40 + 1.2·d | `affordance/funnel.py` |
| fatigue penalty coef | 0.9 | `affordance/funnel.py` |
| synergy coef | 0.25 | `affordance/funnel.py` |
| tau constants | 0.5, 0.5, 0.6, 0.6, 0.8 | `affordance/funnel.py` |
| color thresholds | 0.60 / 0.30 | `affordance/funnel.py` |
| progressive cutoff | value ≥ 0.60 | `affordance/funnel.py` |
| CLR_REF / WIN_REF / DIST_REF | 4 / 2 / 22 | `scenario/geometry.py` |
| difficulty weights | 0.45 / 0.35 / 0.20 | `scenario/geometry.py` |
| existence gates | 0.4 / 0.8 / −2 m | `affordance/funnel.py` (`lane_probs`) |
| hold_retain bonus | 0.60 | `scenario/affordances.py` |
| PERC_W / MOTOR_W / VALUE / TURN | tables §5 | `scenario/affordances.py` |
| synergy edge weight | 0.35/0.35/0.30·min | `model/synergy.py` |
| load / trajectory / tissue | 0.6, 0.8, 0.15, 1.1, 45, 0.5 | `sim/fatigue.py` |
| fatigue factor | 1 − 0.5·fat_pre − 0.02·U, [0.4, 1] | `sim/fatigue.py` |
| N trials / conditions | 6000 / grid §7 | `sim/montecarlo.py` |
| sample clip | [5, 98] | `model/player.py` |
| roster mu/sigma clips | [8, 96] / [3.5, 12] | `data/synth.py` |
| tornado clip / top-k | 98 / 12 | `sim/bottleneck.py` |
| delta_mu / weeks / responder_rate | 12 / 6 / 0.8 | `cla/prescribe.py` |
| default seed / streams | 20260715 / 1, 2, 3 | `__init__.py`, `paths.py` |
