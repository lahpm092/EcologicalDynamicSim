// TS interfaces mirroring ../../contract/schemas (FROZEN v1.0.0).
// Keep in sync with the JSON Schemas; `npm run gen:types` can regenerate into ./generated.

export type CapacityGroup =
  | "perception" | "decision" | "locomotor" | "neuromuscular"
  | "technical" | "physiology" | "resilience";

export type CapacityKey =
  | "visual_reaction" | "mot_tracking" | "anticipation" | "quiet_eye" | "scan_frequency"
  | "decision_speed" | "decision_quality" | "option_generation"
  | "acceleration" | "max_speed" | "cod_agility" | "repeated_sprint"
  | "power_rsi" | "max_force" | "eccentric_strength" | "fv_balance"
  | "execution_fidelity" | "coordination_var" | "bilateral_symmetry" | "first_touch"
  | "vo2max" | "lactate_threshold" | "running_economy" | "fatigue_resistance"
  | "hrv_readiness" | "tissue_integrity" | "load_tolerance";

export const CAPACITY_GROUPS: Record<CapacityGroup, CapacityKey[]> = {
  perception: ["visual_reaction", "mot_tracking", "anticipation", "quiet_eye", "scan_frequency"],
  decision: ["decision_speed", "decision_quality", "option_generation"],
  locomotor: ["acceleration", "max_speed", "cod_agility", "repeated_sprint"],
  neuromuscular: ["power_rsi", "max_force", "eccentric_strength", "fv_balance"],
  technical: ["execution_fidelity", "coordination_var", "bilateral_symmetry", "first_touch"],
  physiology: ["vo2max", "lactate_threshold", "running_economy", "fatigue_resistance"],
  resilience: ["hrv_readiness", "tissue_integrity", "load_tolerance"],
};

export type Archetype =
  | "perceptor" | "athlete" | "technician" | "engine"
  | "fragile_elite" | "balanced" | "connector" | "poacher";
export type Role = "ST" | "AM" | "W" | "CM" | "DM" | "FB" | "CB";
export type Team = "attack" | "defense";
export type AffordanceType =
  | "line_splitting_pass" | "through_ball_timing_run" | "third_man_run" | "switch_of_play"
  | "one_v_one_dribble" | "give_and_go" | "driving_run_into_space" | "hold_retain";
export type Stage = "perceive" | "select" | "realize";
export type LaneColor = "green" | "yellow" | "red";
export type DeviceGroupId =
  | "biomechanics" | "force_power" | "speed" | "field_load"
  | "physiology" | "recovery" | "vision" | "clinical";

export interface CapacityDist { mu: number; sigma: number; }

export interface PlayerVector {
  id: string; name: string; archetype: Archetype; role: Role;
  capacities: Record<CapacityKey, CapacityDist>;
}

export interface SynergyEdge { a: string; b: string; tempo_sync: number; spatial: number; weight: number; }
export interface Roster { version: string; seed: number; players: PlayerVector[]; synergy_graph: { edges: SynergyEdge[] }; }

export interface Constraints {
  pitch_length: number; pitch_width: number;
  numeric_relation: "4v3" | "4v4" | "3v3" | "3v2";
  press_intensity: number;
  target_rule: "progress_line" | "central_lane_only" | "two_touch" | "switch_required";
  fatigue_precondition: number; ball_speed: number;
}
export interface ScenarioPlayer { id: string; team: Team; role: Role; x: number; y: number; vx: number; vy: number; has_ball?: boolean; }
export interface Scenario {
  id: string; name: string;
  pitch: { length: number; width: number };
  progression_line: number;
  players: ScenarioPlayer[];
  ball: { x: number; y: number; carrier_id?: string | null };
  constraints: Constraints;
}

export interface Lane {
  id: string; type: AffordanceType; from: string; to: string | null; cooperative?: boolean;
  exists: boolean; difficulty: number; p_perc: number; p_sel: number; p_real: number;
  S: number; color: LaneColor; geometry?: Record<string, number>;
}
export interface AffordanceEval {
  scenario_id: string; carrier_id: string; lanes: Lane[];
  kpis: { realized_affordance_rate: number; progression_prob: number; turnover_risk: number; best_lane_id?: string | null };
}

export interface MonteCarloConfig {
  scenario_id: string; n_trials: number; seed: number; sample_capacities: boolean;
  constraint_grid: { label: string; constraints: Partial<Constraints> }[];
}
export interface ConditionResult {
  label: string; constraints: Partial<Constraints>;
  realized_rate: number; progression_odds: number; turnover_risk: number;
  fatigue: { mean_end_load: number; trajectory: number[] };
  tissue_flag_rate: number;
  ci95: { realized_rate_lo: number; realized_rate_hi: number };
  stage_failures?: Record<Stage, number>;
}
export interface MonteCarloResult { scenario_id: string; n_trials: number; seed: number; per_condition: ConditionResult[]; }

export interface Bottleneck {
  scenario_id: string; player_id: string; condition_label: string;
  stage_attribution: Record<Stage, number>;
  capacity_sensitivity: { capacity: CapacityKey; delta_rate: number }[];
  primary_stage: Stage; primary_capacity: CapacityKey; severity?: number; label: string;
}

export interface Prescription {
  id: string; player_id: string; bottleneck_label: string; hypothesis: string;
  constraints: { task: string[]; environment: string[]; individual: string[] };
  devices: { device_id: string; use: "measure" | "train" | "measure_train" }[];
  tests: string[];
  expected_adaptation: { capacity: CapacityKey; delta_mu: number; weeks: number; responder_rate?: number };
  transfer_check: string;
}

export interface ClosedLoopResult {
  player_id: string; scenario_id: string; condition_label: string; prescription_id: string;
  baseline: { realized_rate: number; bottleneck_label: string; primary_stage: Stage; primary_capacity: CapacityKey };
  post: { realized_rate: number; bottleneck_label: string; primary_stage: Stage; primary_capacity: CapacityKey };
  delta_realized: number; resolved: boolean;
  capacity_change?: Record<string, { before_mu: number; after_mu: number }>;
}

export interface Device { id: string; name: string; priority: "core" | "differentiator" | "advanced"; metrics: string[]; signal_keys: string[]; cost_band: string; }
export interface DeviceGroup { id: DeviceGroupId; name: string; differentiator?: boolean; devices: Device[]; }
export interface DeviceCatalog { version: string; groups: DeviceGroup[]; }

export const LANE_COLORS: Record<LaneColor, string> = { green: "#2f9e44", yellow: "#e8a33d", red: "#e5484d" };
