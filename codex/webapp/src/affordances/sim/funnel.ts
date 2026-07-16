// Affordance funnel — mirrors engine/FORMULAS.md §4 (difficulty/existence) and
// §6 (perceive/select/realize) exactly, generalized from the engine's fixed lane
// set to arbitrary 4v3 situations.
import {
  AFFORDANCES,
  FATIGUE_COEF,
  K_P,
  K_R,
  PERC_W,
  PITCH_LENGTH,
  PITCH_WIDTH,
  POP_MEAN,
  REALIZE_BONUS,
  SYNERGY_COEF,
  clamp,
  dist,
  laneColor,
  logistic,
  segDistance,
  zScore,
  type AffordanceType,
  type LaneEval,
  type ProfileMap,
  type Vec2,
} from "../types";
import type { SynergyLookup } from "./profile";

export interface Situation {
  carrierId: string;
  attackers: Record<string, Vec2>;
  defenders: Vec2[];
  press: number;
  /** fatigue LOAD at the decision moment (0 = fresh); fat_pen = FATIGUE_COEF·load */
  fatigue: number;
  /** consecutive beats the ball has stayed static with this carrier (holds,
   *  shielded holds, hesitations). Dynamic extension beyond FORMULAS §6: each
   *  static beat lets the press converge, so holding again loses expected value. */
  holdStreak?: number;
}

/** EV decay per static beat applied to hold_retain during selection. */
export const HOLD_STREAK_DECAY = 0.09;

export const closingSpeed = (press: number): number => 1.5 + 3.5 * press;

const clampTarget = (p: Vec2): Vec2 => ({
  x: clamp(p.x, 1, PITCH_LENGTH - 1),
  y: clamp(p.y, 1, PITCH_WIDTH - 1),
});

function minClearance(p: Vec2, q: Vec2, defenders: Vec2[]): number {
  let min = Infinity;
  for (const d of defenders) min = Math.min(min, segDistance(p, q, d));
  return min;
}

/** FORMULAS §4: d = clip(0.45·clr-term + 0.35·window-term + 0.20·dist-term, 0.02, 0.98) */
export function laneDifficulty(p: Vec2, q: Vec2, defenders: Vec2[], press: number): number {
  const clr = minClearance(p, q, defenders);
  const window = clr / closingSpeed(press);
  return clamp(
    0.45 * (1 - Math.min(clr, 4) / 4) +
      0.35 * (1 - Math.min(window, 2) / 2) +
      0.2 * (Math.min(dist(p, q), 22) / 22),
    0.02,
    0.98,
  );
}

/**
 * Third-man geometry: ball to nearest-ahead A while furthest-ahead B runs.
 * Exposed so play.ts animates the same pair the funnel scored (synergy carrier↔B).
 */
export function thirdManPair(sit: Situation): { passTo: string; runner: string } | null {
  const origin = sit.attackers[sit.carrierId];
  if (!origin) return null;
  const ahead = Object.entries(sit.attackers).filter(
    ([id, pos]) => id !== sit.carrierId && pos.x > origin.x,
  );
  if (ahead.length < 2) return null;
  let passTo = ahead[0][0];
  let bestD = Infinity;
  for (const [id, pos] of ahead) {
    const d = dist(origin, pos);
    if (d < bestD) {
      bestD = d;
      passTo = id;
    }
  }
  let runner: string | null = null;
  let bestX = -Infinity;
  for (const [id, pos] of ahead) {
    if (id === passTo) continue;
    if (pos.x > bestX) {
      bestX = pos.x;
      runner = id;
    }
  }
  return runner ? { passTo, runner } : null;
}

interface Candidate {
  type: AffordanceType;
  to: string | null;
  target: Vec2;
  exists: boolean;
  d: number;
  /** partner whose synergy edge the realize stage reads (≠ to for third-man) */
  synergyWith: string | null;
}

/**
 * Evaluate every candidate lane for the current carrier. `beat` only feeds lane
 * ids ("b{beat}_{type}_{to|solo}") — three-arg calls from other modules default it.
 */
export function evaluateLanes(
  sit: Situation,
  profiles: ProfileMap,
  synergy: SynergyLookup,
  beat = 0,
): LaneEval[] {
  const carrier = profiles.get(sit.carrierId);
  const origin = sit.attackers[sit.carrierId];
  if (!carrier || !origin) return [];

  const mates = Object.entries(sit.attackers).filter(([id]) => id !== sit.carrierId);
  const defs = sit.defenders;
  const muZ = (k: string): number => zScore(carrier.mu[k] ?? POP_MEAN);

  // Passes are struck past the immediate presser: clearance/difficulty for a
  // pass lane is measured from a release point ~1.2 m along the lane, not from
  // the carrier's feet (dynamic extension — the engine's static scene never has
  // a defender inside touch range, the converging press here always does).
  const releaseFrom = (target: Vec2): Vec2 => {
    const d = dist(origin, target);
    if (d < 1e-6) return origin;
    const k = Math.min(1.2, 0.4 * d) / d;
    return { x: origin.x + (target.x - origin.x) * k, y: origin.y + (target.y - origin.y) * k };
  };

  const passGate = (target: Vec2): boolean =>
    minClearance(releaseFrom(target), target, defs) > 0.8 && target.x >= origin.x - 2;

  const cands: Candidate[] = [];
  const push = (
    type: AffordanceType,
    to: string | null,
    rawTarget: Vec2,
    exists: boolean,
    synergyWith: string | null = null,
  ): void => {
    const target = clampTarget(rawTarget);
    cands.push({
      type,
      to,
      target,
      exists,
      d:
        type === "hold_retain"
          ? 0.1
          : laneDifficulty(to !== null ? releaseFrom(target) : origin, target, defs, sit.press),
      synergyWith,
    });
  };

  for (const [id, pos] of mates) {
    push("line_splitting_pass", id, pos, passGate(clampTarget(pos)));
  }
  for (const [id, pos] of mates) {
    if (pos.x < origin.x - 2) continue; // through balls only for ahead-ish teammates
    const target = clampTarget({ x: pos.x + 3, y: pos.y });
    push("through_ball_timing_run", id, target, passGate(target), id);
  }

  let nearest: [string, Vec2] | null = null;
  let nearestD = Infinity;
  for (const [id, pos] of mates) {
    const d = dist(origin, pos);
    if (d < nearestD) {
      nearestD = d;
      nearest = [id, pos];
    }
  }
  if (nearest && nearestD <= 14) {
    push("give_and_go", nearest[0], nearest[1], passGate(clampTarget(nearest[1])), nearest[0]);
  }

  const tm = thirdManPair(sit);
  if (tm) {
    const target = clampTarget(sit.attackers[tm.passTo]);
    push("third_man_run", tm.passTo, target, passGate(target), tm.runner);
  }

  let widest: [string, Vec2] | null = null;
  let widestDy = 0;
  for (const [id, pos] of mates) {
    const dy = Math.abs(pos.y - origin.y);
    if (dy > widestDy) {
      widestDy = dy;
      widest = [id, pos];
    }
  }
  if (widest && widestDy >= 10) {
    push("switch_of_play", widest[0], widest[1], passGate(clampTarget(widest[1])));
  }

  // Solo lanes drift toward the y-half with fewer defenders; the driving run mirrors.
  const upDefs = defs.filter((d) => d.y > PITCH_WIDTH / 2).length;
  const downDefs = defs.length - upDefs;
  const sign =
    upDefs === downDefs ? (origin.y <= PITCH_WIDTH / 2 ? -1 : 1) : upDefs < downDefs ? 1 : -1;

  const dribbleTarget = clampTarget({ x: origin.x + 6, y: origin.y + sign });
  push("one_v_one_dribble", null, dribbleTarget, minClearance(origin, dribbleTarget, defs) > 0.4);
  const driveTarget = clampTarget({ x: origin.x + 9, y: origin.y - sign * 2 });
  push("driving_run_into_space", null, driveTarget, minClearance(origin, driveTarget, defs) > 0.4);
  push("hold_retain", null, { x: origin.x - 2, y: origin.y }, true);

  // Funnel stages (FORMULAS §6).
  const percEff = Object.entries(PERC_W).reduce((sum, [k, w]) => sum + w * muZ(k), 0);
  const fatPen = FATIGUE_COEF * sit.fatigue;
  const timeDemand = 0.6 + 0.8 * sit.press;
  const tau = Math.max(
    0.5 *
      Math.exp(-0.5 * muZ("decision_quality")) *
      (1 + 0.6 * Math.max(0, timeDemand - muZ("decision_speed"))),
    1e-3,
  );

  const lanes: LaneEval[] = cands.map((c) => {
    const meta = AFFORDANCES[c.type];
    const ndist = defs.filter((d) => dist(d, c.target) <= 4).length;
    const dPerc = 1.0 * c.d + 0.8 * sit.press + 0.5 * (ndist / 3) - 0.6;
    const pPerc = c.exists ? logistic(K_P * (percEff - dPerc)) : 0;

    const execEff = Object.entries(meta.motorW).reduce((sum, [k, w]) => sum + w * muZ(k), 0);
    const edge = meta.cooperative && c.synergyWith ? synergy(sit.carrierId, c.synergyWith) : 0;
    const mult = meta.cooperative ? 1 + SYNERGY_COEF * edge : 1;
    const dReal = -0.4 + 1.2 * c.d;
    const pReal = logistic(K_R * (execEff * mult - dReal - fatPen + (REALIZE_BONUS[c.type] ?? 0)));
    const holdDecay =
      c.type === "hold_retain" ? HOLD_STREAK_DECAY * (sit.holdStreak ?? 0) : 0;
    const ev = meta.value * pReal - meta.turnover * (1 - pReal) - holdDecay;
    const S = c.exists ? pPerc * pReal : 0;

    return {
      id: `b${beat}_${c.type}_${c.to ?? "solo"}`,
      type: c.type,
      from: sit.carrierId,
      to: c.to,
      origin: { x: origin.x, y: origin.y },
      target: c.target,
      exists: c.exists,
      difficulty: c.d,
      pPerc,
      pSel: 0,
      pReal,
      S,
      color: laneColor(S),
      ev,
    };
  });

  // Softmax selection over existing lanes only.
  const existing = lanes.filter((l) => l.exists);
  if (existing.length) {
    const logits = existing.map((l) => l.ev / tau);
    const maxLogit = Math.max(...logits);
    const exps = logits.map((v) => Math.exp(v - maxLogit));
    const total = exps.reduce((a, b) => a + b, 0);
    existing.forEach((l, i) => {
      l.pSel = exps[i] / total;
    });
  }

  const byId = (a: LaneEval, b: LaneEval): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  existing.sort((a, b) => b.S - a.S || byId(a, b));
  const missing = lanes.filter((l) => !l.exists).sort((a, b) => b.pReal - a.pReal || byId(a, b));
  return [...existing, ...missing];
}
