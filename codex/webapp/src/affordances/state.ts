// Affordance Theatre — section-scoped zustand store. Owns fixture data,
// the live stage (pieces + lanes), campaign bookkeeping, and card selection.
// Separate from src/state/store.ts on purpose: this section is self-contained.
import { create } from "zustand";
import type { DeviceCatalog } from "../contract/types";
import { evaluateLanes, type Situation } from "./sim/funnel";
import { deriveProfiles, profileMap, synergyLookup, type SynergyLookup } from "./sim/profile";
import { simulatePlay } from "./sim/play";
import { defaultSetup } from "./sim/setup";
import {
  clamp,
  PITCH_LENGTH,
  PITCH_WIDTH,
  type CampaignReport,
  type LaneColor,
  type LaneEval,
  type PlayerProfile,
  type PlayRecord,
  type PlayResult,
  type PlaySetup,
  type ProfileMap,
  type Roster,
  type Vec2,
} from "./types";

/* ---------------------------------------------------------------- */
/* Local fixture types (player_plan.json — array of per-player plans) */
/* ---------------------------------------------------------------- */

export interface PlanBottleneck {
  rank: number;
  capacity: string;
  stage: string;
  delta_rate: number;
  label: string;
}

export interface PlanConstraintSets {
  task: string[];
  environment: string[];
  individual: string[];
}

export type PlanDeviceUse = "measure" | "train" | "measure_train";

export interface PlanDeviceRef {
  device_id: string;
  use: PlanDeviceUse;
}

export interface PlanPrescription {
  id: string;
  player_id: string;
  bottleneck_label: string;
  hypothesis: string;
  constraints: PlanConstraintSets;
  devices: PlanDeviceRef[];
}

export interface PlayerPlan {
  player_id: string;
  name: string;
  role: string;
  archetype: string;
  baseline_realized_rate: number;
  ranked_bottlenecks: PlanBottleneck[];
  prescriptions: PlanPrescription[];
}

/* ---------------------------------------------------------------- */
/* Small shared UI vocabulary                                        */
/* ---------------------------------------------------------------- */

export const RESULT_GLYPHS: Record<PlayResult, string> = {
  progressed: "▲",
  stalled: "●",
  turnover: "✕",
};

export const LANE_WORDS: Record<LaneColor, string> = {
  green: "live",
  yellow: "contested",
  red: "shut",
};

export function humanize(value: string): string {
  return value.replaceAll("_", " ");
}

/* ---------------------------------------------------------------- */
/* Store                                                             */
/* ---------------------------------------------------------------- */

export type TheatreMode = "stage" | "lab" | "cards";
export type TheatreStatus = "idle" | "loading" | "ready" | "error";
export type CampaignStatus = "idle" | "running" | "done";

export interface StageAttacker {
  playerId: string;
  pos: Vec2;
  hasBall: boolean;
}

export interface StageDefender {
  id: string;
  pos: Vec2;
}

export const STAGE_SEED_BASE = 20260715;
export const CAMPAIGN_BOARDS = 4;
export const CAMPAIGN_PLAYS_PER_BOARD = 10;

interface TheatreState {
  // data
  status: TheatreStatus;
  error?: string;
  profiles: PlayerProfile[] | null;
  profilesById: ProfileMap | null;
  synergy: SynergyLookup | null;
  plans: PlayerPlan[] | null;
  catalog: DeviceCatalog | null;
  init: () => Promise<void>;

  // mode
  mode: TheatreMode;
  setMode: (mode: TheatreMode) => void;

  // stage
  attackers: StageAttacker[];
  defenders: StageDefender[];
  press: number;
  fatigue: number;
  selectedPieceId: string | null;
  liveLanes: LaneEval[];
  lastPlay: PlayRecord | null;
  playing: boolean;
  stageSeed: number;
  /** bumps every time a stage playback should (re)start */
  playbackNonce: number;
  movePiece: (id: string, pos: Vec2) => void;
  giveBall: (playerId: string) => void;
  setPress: (press: number) => void;
  swapCastMember: (slotPlayerId: string, newPlayerId: string) => void;
  selectPiece: (id: string | null) => void;
  resetStage: () => void;
  runPlay: () => void;
  replayLast: () => void;
  setPlaying: (playing: boolean) => void;
  reseedStage: () => void;

  // campaign
  campaignStatus: CampaignStatus;
  progress: number[];
  records: PlayRecord[];
  report: CampaignReport | null;
  campaignSeed: number;
  setCampaignSeed: (seed: number) => void;
  startCampaign: () => void;
  setBoardProgress: (board: number, done: number) => void;
  commitCampaign: (records: PlayRecord[], report: CampaignReport) => void;
  abortCampaign: () => void;

  // cards
  selectedCardId: string | null;
  selectCard: (id: string | null) => void;
}

async function fetchJSON<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} failed: ${res.status}`);
  return (await res.json()) as T;
}

type LaneInputs = Pick<
  TheatreState,
  "profilesById" | "synergy" | "attackers" | "defenders" | "press" | "fatigue"
>;

function computeLanes(state: LaneInputs): LaneEval[] {
  const { profilesById, synergy, attackers, defenders, press, fatigue } = state;
  const carrier = attackers.find((a) => a.hasBall);
  if (!profilesById || !synergy || !carrier) return [];
  const sit: Situation = {
    carrierId: carrier.playerId,
    attackers: Object.fromEntries(attackers.map((a) => [a.playerId, a.pos])),
    defenders: defenders.map((d) => d.pos),
    press,
    fatigue,
  };
  const lanes = evaluateLanes(sit, profilesById, synergy);
  return [...lanes].sort((a, b) => Number(b.exists) - Number(a.exists) || b.S - a.S);
}

function stageFromSetup(setup: PlaySetup): {
  attackers: StageAttacker[];
  defenders: StageDefender[];
  press: number;
  fatigue: number;
} {
  return {
    attackers: setup.attackers.map((a) => ({
      playerId: a.playerId,
      pos: { ...a.pos },
      hasBall: a.hasBall,
    })),
    defenders: setup.defenders.map((d) => ({ id: d.id, pos: { ...d.pos } })),
    press: setup.press,
    fatigue: setup.fatigue,
  };
}

const initialStage = stageFromSetup(defaultSetup());

export const useTheatre = create<TheatreState>((set, get) => ({
  status: "idle",
  error: undefined,
  profiles: null,
  profilesById: null,
  synergy: null,
  plans: null,
  catalog: null,

  init: async () => {
    const { status } = get();
    if (status === "loading" || status === "ready") return;
    set({ status: "loading", error: undefined });
    try {
      const [roster, catalog, plans] = await Promise.all([
        fetchJSON<Roster>("/fixtures/roster.json"),
        fetchJSON<DeviceCatalog>("/fixtures/device_catalog.json"),
        fetchJSON<PlayerPlan[]>("/fixtures/player_plan.json"),
      ]);
      const profiles = deriveProfiles(roster);
      const profilesById = profileMap(profiles);
      const synergy = synergyLookup(roster);
      set({ status: "ready", profiles, profilesById, synergy, plans, catalog });
      set({ liveLanes: computeLanes(get()) });
    } catch (reason) {
      set({
        status: "error",
        error: reason instanceof Error ? reason.message : String(reason),
      });
    }
  },

  mode: "stage",
  setMode: (mode) => set({ mode }),

  attackers: initialStage.attackers,
  defenders: initialStage.defenders,
  press: initialStage.press,
  fatigue: initialStage.fatigue,
  selectedPieceId: null,
  liveLanes: [],
  lastPlay: null,
  playing: false,
  stageSeed: STAGE_SEED_BASE,
  playbackNonce: 0,

  movePiece: (id, pos) => {
    const clamped: Vec2 = {
      x: clamp(pos.x, 0.6, PITCH_LENGTH - 0.6),
      y: clamp(pos.y, 0.6, PITCH_WIDTH - 0.6),
    };
    set((s) => {
      const isAttacker = s.attackers.some((a) => a.playerId === id);
      const attackers = isAttacker
        ? s.attackers.map((a) => (a.playerId === id ? { ...a, pos: clamped } : a))
        : s.attackers;
      const defenders = isAttacker
        ? s.defenders
        : s.defenders.map((d) => (d.id === id ? { ...d, pos: clamped } : d));
      return { attackers, defenders, liveLanes: computeLanes({ ...s, attackers, defenders }) };
    });
  },

  giveBall: (playerId) => {
    set((s) => {
      if (!s.attackers.some((a) => a.playerId === playerId)) return s;
      const attackers = s.attackers.map((a) => ({ ...a, hasBall: a.playerId === playerId }));
      return { attackers, liveLanes: computeLanes({ ...s, attackers }) };
    });
  },

  setPress: (press) => {
    const value = clamp(press, 0, 1);
    set((s) => ({ press: value, liveLanes: computeLanes({ ...s, press: value }) }));
  },

  swapCastMember: (slotPlayerId, newPlayerId) => {
    set((s) => {
      if (slotPlayerId === newPlayerId) return s;
      if (s.attackers.some((a) => a.playerId === newPlayerId)) return s;
      if (!s.attackers.some((a) => a.playerId === slotPlayerId)) return s;
      const attackers = s.attackers.map((a) =>
        a.playerId === slotPlayerId ? { ...a, playerId: newPlayerId } : a,
      );
      const selectedPieceId = s.selectedPieceId === slotPlayerId ? newPlayerId : s.selectedPieceId;
      return { attackers, selectedPieceId, liveLanes: computeLanes({ ...s, attackers }) };
    });
  },

  selectPiece: (selectedPieceId) => set({ selectedPieceId }),

  resetStage: () => {
    const base = stageFromSetup(defaultSetup());
    set((s) => ({
      ...base,
      selectedPieceId: null,
      lastPlay: null,
      liveLanes: computeLanes({ ...s, ...base }),
    }));
  },

  runPlay: () => {
    const s = get();
    if (s.status !== "ready" || s.playing || !s.profilesById || !s.synergy) return;
    const carrier = s.attackers.find((a) => a.hasBall);
    if (!carrier) return;
    const seed = s.stageSeed;
    const setup: PlaySetup = {
      id: `stage-${seed}`,
      seed,
      boardIndex: 0,
      playIndex: 0,
      attackers: s.attackers.map((a) => ({
        playerId: a.playerId,
        pos: { ...a.pos },
        hasBall: a.hasBall,
      })),
      defenders: s.defenders.map((d) => ({ id: d.id, pos: { ...d.pos } })),
      press: s.press,
      fatigue: s.fatigue,
    };
    const record = simulatePlay(s.profilesById, s.synergy, setup);
    set({
      stageSeed: seed + 1,
      lastPlay: record,
      playing: true,
      playbackNonce: s.playbackNonce + 1,
    });
  },

  replayLast: () => {
    const s = get();
    if (!s.lastPlay || s.playing) return;
    set({ playing: true, playbackNonce: s.playbackNonce + 1 });
  },

  setPlaying: (playing) => set({ playing }),

  reseedStage: () => set({ stageSeed: STAGE_SEED_BASE }),

  campaignStatus: "idle",
  progress: [0, 0, 0, 0],
  records: [],
  report: null,
  campaignSeed: STAGE_SEED_BASE,

  setCampaignSeed: (campaignSeed) => set({ campaignSeed }),

  startCampaign: () =>
    set({
      campaignStatus: "running",
      progress: new Array(CAMPAIGN_BOARDS).fill(0),
      records: [],
      report: null,
    }),

  setBoardProgress: (board, done) =>
    set((s) => ({ progress: s.progress.map((v, i) => (i === board ? done : v)) })),

  commitCampaign: (records, report) => set({ records, report, campaignStatus: "done" }),

  // An aborted run without a committed report leaves nothing behind — stale
  // partial progress under an idle button would imply a run that isn't happening.
  abortCampaign: () =>
    set((s) =>
      s.report
        ? { campaignStatus: "done" }
        : { campaignStatus: "idle", progress: new Array(CAMPAIGN_BOARDS).fill(0), records: [] },
    ),

  selectedCardId: null,
  selectCard: (selectedCardId) => set({ selectedCardId }),
}));
