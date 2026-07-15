# Contract Enums & Controlled Vocabulary (v1 — FROZEN)

Every string that crosses the engine↔webapp boundary is drawn from these lists. Changing a value
here is a breaking contract change (bump the version and regenerate fixtures + TS types).

## Capacity keys (27) — grouped

Each capacity is scored `{mu: 0–100, sigma > 0}`, z-scored vs a reference population
(`pop_mean = 50`, `pop_sd = 15`), so `z = (mu - 50) / 15`. Higher = better for **all** keys
(reaction-time / variability signals are inverted in the measurement model before they become a
capacity, so a high `visual_reaction` means *fast*, high `coordination_var` means *well-regulated*).

| group | capacity keys |
|-------|---------------|
| `perception`   | `visual_reaction`, `mot_tracking`, `anticipation`, `quiet_eye`, `scan_frequency` |
| `decision`     | `decision_speed`, `decision_quality`, `option_generation` |
| `locomotor`    | `acceleration`, `max_speed`, `cod_agility`, `repeated_sprint` |
| `neuromuscular`| `power_rsi`, `max_force`, `eccentric_strength`, `fv_balance` |
| `technical`    | `execution_fidelity`, `coordination_var`, `bilateral_symmetry`, `first_touch` |
| `physiology`   | `vo2max`, `lactate_threshold`, `running_economy`, `fatigue_resistance` |
| `resilience`   | `hrv_readiness`, `tissue_integrity`, `load_tolerance` |

`capacity_group` enum: `perception | decision | locomotor | neuromuscular | technical | physiology | resilience`

## Player archetypes

`archetype` enum: `perceptor | athlete | technician | engine | fragile_elite | balanced | connector | poacher`

## Soccer roles (4v3 attacking sub-phase)

`role` enum: `ST | AM | W | CM | DM | FB | CB`
`team` enum: `attack | defense`

## Affordance types

`affordance_type` enum:
`line_splitting_pass | through_ball_timing_run | third_man_run | switch_of_play | one_v_one_dribble | give_and_go | driving_run_into_space | hold_retain`

Cooperative (use a synergy edge between two players): `through_ball_timing_run`, `third_man_run`, `give_and_go`.

## Funnel stages

`stage` enum: `perceive | select | realize`  (objective existence is a gate, not a failure stage)

## Lane colors + thresholds

`color` enum: `green | yellow | red`
- `green`  : composite success `S >= 0.60`
- `yellow` : `0.30 <= S < 0.60`
- `red`    : `S < 0.30`

(Thresholds live in `CONTRACT.md#thresholds`; the engine writes the resolved color into every lane
so the UI never has to recompute them.)

## Constraint knobs (CLA)

`constraints` object keys — the manipulable dials:
| key | type | range | meaning |
|-----|------|-------|---------|
| `pitch_length`     | number (m) | 20–60 | attacking-third length |
| `pitch_width`      | number (m) | 20–68 | width |
| `numeric_relation` | enum | `4v3 \| 4v4 \| 3v3 \| 3v2` | attackers v defenders |
| `press_intensity`  | number | 0–1 | defender closing speed → time_pressure |
| `target_rule`      | enum | `progress_line \| central_lane_only \| two_touch \| switch_required` | success condition |
| `fatigue_precondition` | number | 0–1 | accumulated load fraction at kickoff |
| `ball_speed`       | number (m/s) | 8–28 | pass velocity |

## Device group ids

`device_group` enum:
`biomechanics | force_power | speed | field_load | physiology | recovery | vision | clinical`

## Device ids (catalog)

`biomechanics`: `theia3d`, `xsens_mvn`, `highspeed_cam`, `dartfish_hudl`, `vicon`
`force_power`: `vald_ecosystem`, `gymaware_vbt`, `kbox_flywheel`, `sprint_1080`, `biodex_iso`, `delsys_emg`
`speed`: `freelap_gates`, `optojump`, `stalker_radar`
`field_load`: `catapult_gps`, `polar_team_hr`, `kinexon`, `skillcorner`
`physiology`: `cosmed_k5`, `lactate_scout`, `inbody`, `dexa`, `refractometer`, `moxy_nirs`
`recovery`: `polar_h10`, `kubios`
`vision`: `senaptec_station`, `neurotracker`, `eye_tracking`, `senaptec_strobe`, `blazepod`, `dynavision_d2`, `vr_rezzil`
`clinical`: `msk_ultrasound`, `mri_latimed`

`priority` enum: `core | differentiator | advanced`  (🟢 / 🔵 / ⚪ in the PDF)
`cost_band` enum: `<1k | 1-5k | 5-15k | 15-35k | 35-80k | 80-150k | net_new_0`
