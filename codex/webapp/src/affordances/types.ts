// Affordance Theatre — shared contract for the sim engine (sim/), the three.js
// renderer (three/), and the UI (ui/). This file is authoritative: implementations
// conform to it, not the other way around. Funnel math and constant tables are
// transcribed from engine/FORMULAS.md §4–6 (reference model v1.0.0) so the theatre
// stays formula-faithful to the Python engine.

import type { Roster } from "../contract/types";

/* ------------------------------------------------------------------ */
/* Pitch & timing constants (engine geometry, FORMULAS §4)             */
/* ------------------------------------------------------------------ */

export const PITCH_LENGTH = 40; // meters, x = attacking axis (0 → 40)
export const PITCH_WIDTH = 30; // meters, y across (0 → 30)
export const PROGRESS_X = 32; // progression line; crossing it in control = success
export const BALL_SPEED = 18; // m/s pass flight speed
export const SIM_DT = 1 / 30; // seconds of sim time per frame
export const MAX_BEATS = 7; // decision points per play
export const DEFENDERS_PER_PLAY = 3; // 4v3 micro-scenario
export const ATTACKERS_PER_PLAY = 4;

/** Point in pitch coordinates (meters). Renderer maps pitch → world internally. */
export interface Vec2 {
  x: number;
  y: number;
}

/* ------------------------------------------------------------------ */
/* Player profiles                                                     */
/* ------------------------------------------------------------------ */

export type PieceKind = "king" | "queen" | "rook" | "bishop" | "knight" | "pawn";

/** Role → chess piece. Opposition defenders are always petrol pawns. */
export const ROLE_TO_PIECE: Record<string, PieceKind> = {
  ST: "queen",
  AM: "bishop",
  W: "knight",
  FB: "knight",
  CM: "rook",
  DM: "rook",
  CB: "king",
};

/** Aggregate attribute groups (mean of member capacity mus, 0–100). */
export type AttributeKey =
  | "perception"
  | "decision"
  | "locomotor"
  | "neuromuscular"
  | "technical"
  | "physiology"
  | "resilience";

export const ATTRIBUTE_CAPACITIES: Record<AttributeKey, string[]> = {
  perception: ["visual_reaction", "mot_tracking", "anticipation", "quiet_eye", "scan_frequency"],
  decision: ["decision_speed", "decision_quality", "option_generation"],
  locomotor: ["acceleration", "max_speed", "cod_agility", "repeated_sprint"],
  neuromuscular: ["power_rsi", "max_force", "eccentric_strength", "fv_balance"],
  technical: ["execution_fidelity", "coordination_var", "bilateral_symmetry", "first_touch"],
  physiology: ["vo2max", "lactate_threshold", "running_economy", "fatigue_resistance"],
  resilience: ["hrv_readiness", "tissue_integrity", "load_tolerance"],
};

export const ATTRIBUTE_LABELS: Record<AttributeKey, string> = {
  perception: "Perception",
  decision: "Decision",
  locomotor: "Locomotor",
  neuromuscular: "Neuromuscular",
  technical: "Technical",
  physiology: "Physiology",
  resilience: "Resilience",
};

export interface PlayerProfile {
  id: string;
  name: string;
  surname: string; // last word of name, for captions ("Okafor threads…")
  role: string;
  archetype: string;
  piece: PieceKind;
  epithet: string; // invented editorial tagline, e.g. "The line-seer"
  monogram: string; // 2-letter initials for crest icons
  /** capacity mu values keyed by capacity id (27 entries) */
  mu: Record<string, number>;
  /** aggregate attribute means, 0–100 */
  attributes: Record<AttributeKey, number>;
  /** m/s top carrying/running speed derived from locomotor capacities */
  speed: number;
}

/* ------------------------------------------------------------------ */
/* Funnel constants (FORMULAS §5–6, transcribed exactly)               */
/* ------------------------------------------------------------------ */

export const POP_MEAN = 50;
export const POP_SD = 15;
export const zScore = (mu: number): number => (mu - POP_MEAN) / POP_SD;
export const logistic = (x: number): number => 1 / (1 + Math.exp(-x));

export const K_P = 1.5; // perceive slope
export const K_R = 1.4; // realize slope

export const PERC_W: Record<string, number> = {
  visual_reaction: 0.4,
  mot_tracking: 0.25,
  anticipation: 0.2,
  scan_frequency: 0.15,
};

export type AffordanceType =
  | "line_splitting_pass"
  | "through_ball_timing_run"
  | "third_man_run"
  | "switch_of_play"
  | "one_v_one_dribble"
  | "give_and_go"
  | "driving_run_into_space"
  | "hold_retain";

export interface AffordanceMeta {
  label: string; // editorial label, e.g. "Line-splitting pass"
  short: string; // compact label for chips, e.g. "Line split"
  value: number; // value prior
  turnover: number; // turnover prior
  cooperative: boolean; // reads a synergy edge
  progressive: boolean; // value ≥ 0.60
  motorW: Record<string, number>; // execution capacity weights (sum 1)
}

export const AFFORDANCES: Record<AffordanceType, AffordanceMeta> = {
  through_ball_timing_run: {
    label: "Through-ball timing run",
    short: "Through ball",
    value: 1.0,
    turnover: 0.4,
    cooperative: true,
    progressive: true,
    motorW: { execution_fidelity: 0.35, acceleration: 0.25, anticipation: 0.15, first_touch: 0.15, max_force: 0.1 },
  },
  line_splitting_pass: {
    label: "Line-splitting pass",
    short: "Line split",
    value: 0.9,
    turnover: 0.35,
    cooperative: false,
    progressive: true,
    motorW: { execution_fidelity: 0.45, first_touch: 0.2, max_force: 0.15, power_rsi: 0.1, bilateral_symmetry: 0.1 },
  },
  third_man_run: {
    label: "Third-man run",
    short: "Third man",
    value: 0.85,
    turnover: 0.28,
    cooperative: true,
    progressive: true,
    motorW: { acceleration: 0.35, execution_fidelity: 0.25, cod_agility: 0.2, repeated_sprint: 0.2 },
  },
  give_and_go: {
    label: "Give-and-go",
    short: "Give & go",
    value: 0.8,
    turnover: 0.33,
    cooperative: true,
    progressive: true,
    motorW: { first_touch: 0.3, execution_fidelity: 0.25, acceleration: 0.25, cod_agility: 0.2 },
  },
  driving_run_into_space: {
    label: "Driving run into space",
    short: "Driving run",
    value: 0.75,
    turnover: 0.25,
    cooperative: false,
    progressive: true,
    motorW: { acceleration: 0.35, max_speed: 0.3, repeated_sprint: 0.2, cod_agility: 0.15 },
  },
  one_v_one_dribble: {
    label: "1v1 dribble",
    short: "1v1",
    value: 0.7,
    turnover: 0.45,
    cooperative: false,
    progressive: true,
    motorW: { cod_agility: 0.35, acceleration: 0.25, first_touch: 0.2, execution_fidelity: 0.2 },
  },
  switch_of_play: {
    label: "Switch of play",
    short: "Switch",
    value: 0.6,
    turnover: 0.3,
    cooperative: false,
    progressive: true,
    motorW: { max_force: 0.35, execution_fidelity: 0.3, fv_balance: 0.2, bilateral_symmetry: 0.15 },
  },
  hold_retain: {
    label: "Hold & retain",
    short: "Hold",
    value: 0.15,
    turnover: 0.05,
    cooperative: false,
    progressive: false,
    motorW: { first_touch: 0.45, execution_fidelity: 0.35, coordination_var: 0.2 },
  },
};

export const REALIZE_BONUS: Partial<Record<AffordanceType, number>> = { hold_retain: 0.6 };
export const SYNERGY_COEF = 0.25;
export const FATIGUE_COEF = 0.9;
export const PROGRESSIVE_VALUE = 0.6;

export type LaneColor = "green" | "yellow" | "red";
export const laneColor = (S: number): LaneColor => (S >= 0.6 ? "green" : S >= 0.3 ? "yellow" : "red");

/* ------------------------------------------------------------------ */
/* Play simulation records                                             */
/* ------------------------------------------------------------------ */

export interface LaneEval {
  id: string;
  type: AffordanceType;
  from: string; // carrier player id
  to: string | null; // receiver id for passes, null for solo actions
  origin: Vec2; // carrier position at evaluation
  target: Vec2; // lane end point
  exists: boolean;
  difficulty: number;
  pPerc: number;
  pSel: number;
  pReal: number;
  S: number; // exists · pPerc · pReal
  color: LaneColor;
  ev: number; // value·pReal − turnover·(1 − pReal)
}

export type FunnelStage = "perceive" | "select" | "realize";

export interface Beat {
  index: number;
  t: number; // sim seconds at decision moment
  frameIndex: number;
  carrierId: string;
  lanes: LaneEval[]; // all evaluated lanes, existing first, sorted by S desc
  chosenLaneId: string | null;
  realized: boolean;
  /** stage that killed the action when not realized (or null on success) */
  failedStage: FunnelStage | null;
  note: string; // editorial caption with player surnames
}

export interface FramePiece {
  x: number;
  y: number;
  /** facing angle in radians in pitch plane (0 = +x, toward goal) */
  facing: number;
}

export interface Frame {
  t: number;
  ball: { x: number; y: number; h: number }; // h = flight height (m) for arcing passes
  carrierId: string | null; // null while ball is in flight
  pieces: Record<string, FramePiece>; // attackers by player id + defenders "d1".."d3"
}

export type PlayResult = "progressed" | "turnover" | "stalled";

export interface PlayOutcome {
  result: PlayResult;
  /** normalized quality in [0,1] used for ranking plays (progress + realization) */
  score: number;
  progressX: number; // furthest ball x reached in control
  beats: number;
  duration: number; // sim seconds
  headline: string; // e.g. "Progressed in 3 actions — through ball decisive"
}

export interface PlaySetup {
  id: string;
  seed: number;
  boardIndex: number; // 0 for stage plays
  playIndex: number;
  /** attacker placements; exactly one has hasBall = true */
  attackers: { playerId: string; pos: Vec2; hasBall: boolean }[];
  defenders: { id: string; pos: Vec2 }[];
  press: number; // 0..1
  fatigue: number; // 0 = fresh (engine convention: penalty scales with 1 − fatigueFreshness)
}

export interface PlayRecord {
  setup: PlaySetup;
  frames: Frame[]; // fixed SIM_DT spacing
  beats: Beat[];
  outcome: PlayOutcome;
}

/* ------------------------------------------------------------------ */
/* Campaign (strategy identification) aggregation                      */
/* ------------------------------------------------------------------ */

export interface CampaignConfig {
  seed: number;
  boards: number; // 4
  playsPerBoard: number; // 10
  press: number;
}

export interface PairStat {
  from: string;
  to: string | null;
  type: AffordanceType;
  attempts: number; // times chosen
  realized: number;
  meanS: number; // mean S across evaluations where lane existed
  evaluations: number;
}

export interface IdealPosition {
  playerId: string;
  mean: Vec2; // outcome-weighted mean start position across plays present
  spread: number; // weighted std-dev radius (m)
  plays: number;
}

export interface ClipRef {
  id: string;
  playerId: string;
  kind: "signature" | "weakness";
  title: string; // e.g. "Through ball · S 0.71"
  caption: string; // one editorial sentence
  recordIndex: number; // index into CampaignReport.records
  beatIndex: number;
  laneId: string | null;
}

export interface WeaknessStat {
  type: AffordanceType;
  stage: FunnelStage;
  meanS: number;
  attempts: number;
  failures: number;
  /** capacity ids most implicated (lowest z among the stage's weight table) */
  capacities: string[];
  note: string;
}

export interface PlayerCampaignSummary {
  playerId: string;
  plays: number;
  meanScore: number; // mean outcome score of plays where present
  ideal: IdealPosition;
  /** top realized/available affordances as actor, best first */
  signature: PairStat[];
  weaknesses: WeaknessStat[];
  clips: ClipRef[]; // up to 2: one signature, one weakness
}

export interface CampaignReport {
  config: CampaignConfig;
  records: PlayRecord[]; // all 40, board-major order
  progressedRate: number; // fraction of plays progressed
  meanBeats: number;
  ideal: IdealPosition[]; // one per player that appeared
  pairs: PairStat[]; // sorted by realized desc then meanS
  players: Record<string, PlayerCampaignSummary>;
  headline: string; // editorial one-liner for the report header
}

/* ------------------------------------------------------------------ */
/* Sim module API (implemented in sim/)                                */
/* ------------------------------------------------------------------ */
// sim/profile.ts  → deriveProfiles(roster: Roster): PlayerProfile[]
// sim/play.ts     → simulatePlay(profiles: Map<string, PlayerProfile>, setup: PlaySetup): PlayRecord
// sim/setup.ts    → defaultSetup(): PlaySetup                       (scenario fixture cast/positions)
//                 → randomizedSetup(cast: string[], seed, board, play, press): PlaySetup
//                 → chooseCast(profileIds: string[], seed, playOrdinal): string[]  (rotates all 12)
// sim/campaign.ts → buildCampaignPlan(config, profileIds): PlaySetup[][]   (boards × plays)
//                 → aggregateCampaign(config, records: PlayRecord[], profiles): CampaignReport
// sim/rng.ts      → mulberry32(seed): () => number, and hashSeed(...parts: number[])

export type ProfileMap = Map<string, PlayerProfile>;

/* ------------------------------------------------------------------ */
/* Renderer contract (implemented in three/board.ts)                   */
/* ------------------------------------------------------------------ */

export interface RenderPiece {
  id: string;
  piece: PieceKind;
  team: "attack" | "defense";
  pos: Vec2;
  carrier?: boolean; // gold halo ring
  selected?: boolean; // selection glow / lift
  label?: string; // surname (UI may render its own HTML labels instead)
}

export interface GhostPiece {
  id: string;
  piece: PieceKind;
  pos: Vec2;
  spread: number; // dispersion ring radius (m)
}

export interface PlaybackOptions {
  speed: number; // 1 = real time
  loop?: boolean;
  /** clip focus: camera biases toward this player and its beat lane highlights */
  focusPlayerId?: string;
  /** restrict lane drawing to this beat (clips); default draws each beat as reached */
  onlyBeatIndex?: number;
  onBeat?: (beat: Beat) => void;
  onProgress?: (t: number, duration: number) => void;
  onDone?: () => void;
}

export interface BoardRendererOptions {
  /** stage: full quality, interactive orbit + drag. mini: locked camera, cheap shadows.
   *  replay: locked cinematic camera for clips. summary: locked high camera for ghosts. */
  mode: "stage" | "mini" | "replay" | "summary";
  interactive?: boolean; // enable piece dragging + field clicks (stage only)
  onPieceDrag?: (id: string, pos: Vec2, done: boolean) => void;
  onPiecePick?: (id: string | null) => void;
}

/** One renderer instance owns one canvas + WebGL context. Always dispose(). */
export interface IBoardRenderer {
  /** replace all pieces (diffing is the renderer's job; positions in pitch coords) */
  setPieces(pieces: RenderPiece[]): void;
  /** draw affordance lanes from a beat evaluation; empty array clears */
  setLanes(lanes: LaneEval[], opts?: { chosenLaneId?: string | null; dim?: boolean }): void;
  /** translucent gold ghosts + dispersion rings for the ideal-positioning summary */
  setGhosts(ghosts: GhostPiece[]): void;
  /** animate a recorded play; returns a cancel function */
  playRecord(record: PlayRecord, opts: PlaybackOptions): () => void;
  stopPlayback(): void;
  /** re-read CSS palette vars (call on theme change) */
  refreshTheme(): void;
  resize(): void;
  /** pitch → canvas CSS pixel coords, or null if behind camera (for HTML labels) */
  projectToScreen(p: Vec2): { x: number; y: number } | null;
  dispose(): void;
}

// three/board.ts → createBoardRenderer(canvas: HTMLCanvasElement, opts: BoardRendererOptions): IBoardRenderer

/* ------------------------------------------------------------------ */
/* Palette (renderer reads live CSS vars so themes stay authoritative) */
/* ------------------------------------------------------------------ */

export const PALETTE_VARS = [
  "--bg",
  "--bg-2",
  "--panel",
  "--panel-2",
  "--border",
  "--border-strong",
  "--ink",
  "--ink-soft",
  "--ink-faint",
  "--terracotta",
  "--petrol",
  "--gold",
  "--gold-soft",
  "--lane-green",
  "--lane-yellow",
  "--lane-red",
] as const;

export type PaletteVar = (typeof PALETTE_VARS)[number];
export type Palette = Record<PaletteVar, string>;

export function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const out = {} as Palette;
  for (const v of PALETTE_VARS) out[v] = cs.getPropertyValue(v).trim();
  return out;
}

/* ------------------------------------------------------------------ */
/* Misc shared helpers                                                 */
/* ------------------------------------------------------------------ */

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

/** minimum distance from point c to segment p→q (FORMULAS §4 seg_clearance) */
export function segDistance(p: Vec2, q: Vec2, c: Vec2): number {
  const vx = q.x - p.x;
  const vy = q.y - p.y;
  const len2 = vx * vx + vy * vy;
  if (len2 === 0) return dist(p, c);
  const t = clamp(((c.x - p.x) * vx + (c.y - p.y) * vy) / len2, 0, 1);
  return Math.hypot(c.x - (p.x + t * vx), c.y - (p.y + t * vy));
}

/** Roster re-export so sim/ui share one import path for fixture loading */
export type { Roster };
