// Kinematic play simulator. Each play is a sequence of decision beats — sample a
// lane from pSel, then gate it through perceive/realize rolls — rendered into
// fixed-SIM_DT frames. All randomness derives from setup.seed via mulberry32.
import {
  AFFORDANCES,
  BALL_SPEED,
  MAX_BEATS,
  PITCH_LENGTH,
  PITCH_WIDTH,
  PROGRESS_X,
  SIM_DT,
  clamp,
  dist,
  segDistance,
  type AffordanceType,
  type Beat,
  type Frame,
  type FramePiece,
  type LaneEval,
  type PlayRecord,
  type PlayResult,
  type PlaySetup,
  type ProfileMap,
  type Vec2,
} from "../types";
import { closingSpeed, evaluateLanes, thirdManPair, type Situation } from "./funnel";
import type { SynergyLookup } from "./profile";
import { hashSeed, mulberry32 } from "./rng";

const MAX_FRAMES = 900;
const DRIFT_SPEED = 1.5; // m/s supportive off-ball drift
const SPACING = 3; // m attackers keep from teammates while drifting
const MARK_STANDOFF = 1.5; // m goal-side marking distance

const clampPoint = (p: Vec2): Vec2 => ({
  x: clamp(p.x, 1, PITCH_LENGTH - 1),
  y: clamp(p.y, 1, PITCH_WIDTH - 1),
});

function closestPointOnSeg(p: Vec2, q: Vec2, c: Vec2): Vec2 {
  const vx = q.x - p.x;
  const vy = q.y - p.y;
  const len2 = vx * vx + vy * vy;
  if (len2 === 0) return { x: p.x, y: p.y };
  const t = clamp(((c.x - p.x) * vx + (c.y - p.y) * vy) / len2, 0, 1);
  return { x: p.x + t * vx, y: p.y + t * vy };
}

export function simulatePlay(
  profiles: ProfileMap,
  synergy: SynergyLookup,
  setup: PlaySetup,
): PlayRecord {
  const rng = mulberry32(hashSeed(setup.seed, 0x51ab));
  const pick = (variants: string[]): string =>
    variants[Math.floor(rng() * variants.length) % variants.length];
  const fmt = (v: number): string => v.toFixed(2);
  const surname = (id: string | null): string =>
    (id && profiles.get(id)?.surname) || (id ?? "—");
  const speedOf = (id: string): number => profiles.get(id)?.speed ?? 6;

  const attackerIds = setup.attackers.map((a) => a.playerId);
  const defenderIds = setup.defenders.map((d) => d.id);
  const allIds = [...attackerIds, ...defenderIds];
  const pos = new Map<string, Vec2>();
  const prev = new Map<string, Vec2>();
  const face = new Map<string, number>();
  for (const a of setup.attackers) pos.set(a.playerId, { ...a.pos });
  for (const d of setup.defenders) pos.set(d.id, { ...d.pos });
  for (const [id, p] of pos) {
    prev.set(id, { ...p });
    face.set(id, 0);
  }

  const starter = setup.attackers.find((a) => a.hasBall) ?? setup.attackers[0];
  let carrierId: string | null = starter.playerId;
  const ball = { x: starter.pos.x, y: starter.pos.y, h: 0 };
  const startX = ball.x;
  let maxControlledX = ball.x;

  // Per-play fixed press jitter per defender.
  const pressJitter = new Map(defenderIds.map((id) => [id, rng() * 0.6 - 0.3] as const));

  let t = 0;
  const frames: Frame[] = [];
  const beats: Beat[] = [];
  let involved = new Set<string>(); // actors the current action animates itself
  const drift = new Map<string, Vec2>(); // supportive targets, refreshed per beat

  const pushFrame = (): void => {
    const pieces: Record<string, FramePiece> = {};
    for (const id of allIds) {
      const p = pos.get(id)!;
      p.x = clamp(p.x, 1, PITCH_LENGTH - 1);
      p.y = clamp(p.y, 1, PITCH_WIDTH - 1);
      const q = prev.get(id)!;
      const dx = p.x - q.x;
      const dy = p.y - q.y;
      let f = face.get(id)!;
      if (Math.hypot(dx, dy) > 1e-4) f = Math.atan2(dy, dx);
      else {
        const bx = ball.x - p.x;
        const by = ball.y - p.y;
        if (Math.hypot(bx, by) > 1e-4) f = Math.atan2(by, bx);
      }
      face.set(id, f);
      pieces[id] = { x: p.x, y: p.y, facing: f };
      q.x = p.x;
      q.y = p.y;
    }
    if (carrierId) {
      const c = pos.get(carrierId)!;
      ball.x = c.x;
      ball.y = c.y;
      ball.h = 0;
      maxControlledX = Math.max(maxControlledX, ball.x);
    }
    frames.push({ t, ball: { x: ball.x, y: ball.y, h: ball.h }, carrierId, pieces });
  };

  const stepAmbient = (): void => {
    // Uninvolved attackers drift supportively, keeping spacing.
    for (const id of attackerIds) {
      if (involved.has(id) || id === carrierId) continue;
      const target = drift.get(id);
      if (!target) continue;
      const p = pos.get(id)!;
      const d = dist(p, target);
      if (d < 0.25) continue;
      const step = Math.min(DRIFT_SPEED * SIM_DT, d);
      const nx = p.x + ((target.x - p.x) / d) * step;
      const ny = p.y + ((target.y - p.y) / d) * step;
      const crowded = attackerIds.some(
        (o) => o !== id && dist({ x: nx, y: ny }, pos.get(o)!) < SPACING,
      );
      if (!crowded) {
        p.x = nx;
        p.y = ny;
      }
    }
    // Defenders: nearest to the ball presses; the others mark goal-side.
    let presser = defenderIds[0];
    let bestD = Infinity;
    for (const id of defenderIds) {
      const d = dist(pos.get(id)!, ball);
      if (d < bestD) {
        bestD = d;
        presser = id;
      }
    }
    const markable = attackerIds.filter((id) => id !== carrierId);
    const claimed = new Set<string>();
    for (const id of defenderIds) {
      const speed = Math.max(0.6, closingSpeed(setup.press) + (pressJitter.get(id) ?? 0));
      const p = pos.get(id)!;
      let target: Vec2 | null = null;
      if (id === presser) target = { x: ball.x, y: ball.y };
      else {
        let markId: string | null = null;
        let md = Infinity;
        for (const m of markable) {
          if (claimed.has(m)) continue;
          const dd = dist(p, pos.get(m)!);
          if (dd < md) {
            md = dd;
            markId = m;
          }
        }
        if (markId) {
          claimed.add(markId);
          const a = pos.get(markId)!;
          // On the segment attacker → (PROGRESS_X+4, attacker.y), 1.5 m off the attacker.
          const dir = PROGRESS_X + 4 >= a.x ? 1 : -1;
          target = { x: a.x + dir * MARK_STANDOFF, y: a.y };
        }
      }
      if (!target) continue;
      const d = dist(p, target);
      if (d > 0.2) {
        const step = Math.min(speed * SIM_DT, d);
        p.x += ((target.x - p.x) / d) * step;
        p.y += ((target.y - p.y) / d) * step;
      }
    }
  };

  /** Advance sim time; mover runs before ambient each frame, returning true stops early. */
  const advance = (seconds: number, mover?: (u: number) => boolean | void): void => {
    const steps = Math.max(1, Math.round(seconds / SIM_DT));
    for (let s = 0; s < steps; s++) {
      if (frames.length >= MAX_FRAMES) return;
      const stop = mover?.((s + 1) / steps) === true;
      stepAmbient();
      t += SIM_DT;
      pushFrame();
      if (stop) return;
    }
  };

  const refreshDrift = (): void => {
    for (const id of attackerIds) {
      if (id === carrierId) continue;
      const p = pos.get(id)!;
      drift.set(id, clampPoint({ x: p.x + 3 + rng() * 5, y: p.y + rng() * 8 - 4 }));
    }
  };

  const moveToward = (id: string, target: Vec2, maxStep: number): void => {
    const p = pos.get(id)!;
    const d = dist(p, target);
    if (d <= 1e-6) return;
    const step = Math.min(maxStep, d);
    p.x += ((target.x - p.x) / d) * step;
    p.y += ((target.y - p.y) / d) * step;
  };

  /** Ball flight with parabolic height; peak ≈ min(2.5, 0.15·flight distance). */
  const flight = (to: Vec2, extra?: (u: number) => void): void => {
    const from = { x: ball.x, y: ball.y };
    const d = dist(from, to);
    const dur = Math.max(d / BALL_SPEED, SIM_DT);
    const peak = Math.min(2.5, 0.15 * d);
    carrierId = null;
    advance(dur, (u) => {
      ball.x = from.x + (to.x - from.x) * u;
      ball.y = from.y + (to.y - from.y) * u;
      ball.h = Math.max(0, 4 * peak * u * (1 - u));
      extra?.(u);
    });
    ball.x = to.x;
    ball.y = to.y;
    ball.h = 0;
  };

  const runRealized = (lane: LaneEval, sit: Situation): void => {
    const actor = lane.from;
    switch (lane.type) {
      case "line_splitting_pass":
      case "switch_of_play": {
        const rid = lane.to!;
        involved = new Set([actor, rid]);
        flight({ ...pos.get(rid)! });
        carrierId = rid;
        break;
      }
      case "through_ball_timing_run": {
        const rid = lane.to!;
        involved = new Set([actor, rid]);
        const rFrom = { ...pos.get(rid)! };
        const target = clampPoint(lane.target);
        flight(target, (u) => {
          const rp = pos.get(rid)!;
          rp.x = rFrom.x + (target.x - rFrom.x) * u;
          rp.y = rFrom.y + (target.y - rFrom.y) * u;
        });
        carrierId = rid;
        break;
      }
      case "third_man_run": {
        const rid = lane.to!;
        const runner = thirdManPair(sit)?.runner ?? null;
        involved = new Set(runner ? [actor, rid, runner] : [actor, rid]);
        const runFrom = runner ? { ...pos.get(runner)! } : null;
        const runTo = runFrom ? clampPoint({ x: runFrom.x + 4, y: runFrom.y }) : null;
        flight({ ...pos.get(rid)! }, (u) => {
          if (runner && runFrom && runTo) {
            const rp = pos.get(runner)!;
            rp.x = runFrom.x + (runTo.x - runFrom.x) * u;
            rp.y = runFrom.y + (runTo.y - runFrom.y) * u;
          }
        });
        carrierId = rid;
        break;
      }
      case "give_and_go": {
        const mate = lane.to!;
        involved = new Set([actor, mate]);
        const origin = pos.get(actor)!;
        const sprintTo = clampPoint({ x: origin.x + 4, y: origin.y });
        const spd = speedOf(actor);
        const sprint = (): void => moveToward(actor, sprintTo, spd * SIM_DT);
        flight({ ...pos.get(mate)! }, sprint); // leg 1 out
        carrierId = mate;
        advance(0.2, sprint); // wall touch while the runner keeps going
        flight({ ...pos.get(actor)! }); // leg 2 back into the sprint
        carrierId = actor;
        break;
      }
      case "one_v_one_dribble":
      case "driving_run_into_space": {
        involved = new Set([actor]);
        const target = clampPoint(lane.target);
        const spd = speedOf(actor);
        const dur = Math.max(dist(pos.get(actor)!, target) / spd, SIM_DT);
        advance(dur, () => {
          moveToward(actor, target, spd * SIM_DT);
          return pos.get(actor)!.x >= PROGRESS_X; // cut the run at the line
        });
        break; // carrier keeps the ball; pushFrame snaps it along
      }
      case "hold_retain": {
        involved = new Set([actor]);
        advance(0.6); // shield
        break;
      }
    }
  };

  /** Realize failure: ball cut out at the nearest defender's closest point on the lane. */
  const runInterception = (lane: LaneEval): void => {
    const from = { x: ball.x, y: ball.y };
    const target = clampPoint(lane.target);
    let interceptor = defenderIds[0];
    let best = Infinity;
    for (const id of defenderIds) {
      const sd = segDistance(from, target, pos.get(id)!);
      if (sd < best) {
        best = sd;
        interceptor = id;
      }
    }
    const point = closestPointOnSeg(from, target, pos.get(interceptor)!);
    involved = new Set(lane.to ? [lane.from, lane.to] : [lane.from]);
    carrierId = null;
    const cutD = dist(from, point);
    const fullD = Math.max(dist(from, target), 1e-6);
    const peak = Math.min(2.5, 0.15 * fullD);
    const frac = Math.min(cutD / fullD, 1);
    advance(Math.max(cutD / BALL_SPEED, SIM_DT), (u) => {
      ball.x = from.x + (point.x - from.x) * u;
      ball.y = from.y + (point.y - from.y) * u;
      const uu = u * frac;
      ball.h = Math.max(0, 4 * peak * uu * (1 - uu));
    });
    ball.x = point.x;
    ball.y = point.y;
    ball.h = 0;
    advance(0.5); // defenders converge on the loose ball
  };

  /** Realize failure the defense doesn't claim: half-blocked ball squirts loose,
   *  nearest attacker reacts first and play survives (EV already prices clean
   *  turnovers at `turnover·(1−pReal)` — the rest of the failures are this). */
  const runSecondBall = (lane: LaneEval): string => {
    const from = { x: ball.x, y: ball.y };
    const target = clampPoint(lane.target);
    const along = 0.45 + rng() * 0.3;
    const scatter = clampPoint({
      x: from.x + (target.x - from.x) * along + (rng() * 4 - 2),
      y: from.y + (target.y - from.y) * along + (rng() * 4 - 2),
    });
    involved = new Set(lane.to ? [lane.from, lane.to] : [lane.from]);
    carrierId = null;
    const d = Math.max(dist(from, scatter), 1e-6);
    advance(Math.max(d / BALL_SPEED, SIM_DT), (u) => {
      ball.x = from.x + (scatter.x - from.x) * u;
      ball.y = from.y + (scatter.y - from.y) * u;
      ball.h = Math.max(0, 0.9 * u * (1 - u));
    });
    ball.x = scatter.x;
    ball.y = scatter.y;
    ball.h = 0;
    let recoverer = attackerIds[0];
    let best = Infinity;
    for (const id of attackerIds) {
      const rd = dist(pos.get(id)!, scatter);
      if (rd < best) {
        best = rd;
        recoverer = id;
      }
    }
    involved = new Set([recoverer]);
    const spd = speedOf(recoverer);
    // Chase until actually on the ball (hard cap only as a frames safety net) —
    // possession from range would let the next frame teleport the ball.
    advance(Math.min(3.0, Math.max(best / spd + 0.2, SIM_DT)), () => {
      moveToward(recoverer, scatter, spd * SIM_DT);
      return dist(pos.get(recoverer)!, scatter) < 0.3;
    });
    const rp = pos.get(recoverer)!;
    ball.x = rp.x;
    ball.y = rp.y;
    carrierId = recoverer;
    return recoverer;
  };

  /** Theatrical finish: low rising strike toward the goal mouth, then settle. */
  const runFinish = (): void => {
    const from = { x: ball.x, y: ball.y };
    const goal = { x: PITCH_LENGTH, y: PITCH_WIDTH / 2 };
    involved = new Set(carrierId ? [carrierId] : []);
    carrierId = null;
    advance(0.8, (u) => {
      ball.x = from.x + (goal.x - from.x) * u;
      ball.y = from.y + (goal.y - from.y) * u;
      ball.h = 1.4 * u * u;
    });
    const h0 = ball.h;
    advance(0.5, (u) => {
      ball.h = Math.max(0, h0 * (1 - u));
    });
    ball.h = 0;
  };

  pushFrame(); // t = 0 tableau

  let result: PlayResult | null = null;
  let decisiveType: AffordanceType | null = null;
  let fatigueLoad = setup.fatigue;
  let holdStreak = 0; // static-pressure beats with the current carrier

  for (let beatIndex = 0; beatIndex < MAX_BEATS && !result; beatIndex++) {
    if (frames.length >= MAX_FRAMES - 60 || !carrierId) break;
    involved = new Set([carrierId]);
    refreshDrift();
    advance(beatIndex === 0 ? 1.0 : 0.7); // scan pause before the decision

    const actor = carrierId;
    const sit: Situation = {
      carrierId: actor,
      attackers: Object.fromEntries(attackerIds.map((id) => [id, { ...pos.get(id)! }])),
      defenders: defenderIds.map((id) => ({ ...pos.get(id)! })),
      press: setup.press,
      fatigue: fatigueLoad,
      holdStreak,
    };
    const lanes = evaluateLanes(sit, profiles, synergy, beatIndex);
    if (!lanes.length) break;
    const existing = lanes.filter((l) => l.exists);

    // Sample the selection from pSel (existing lanes sum to 1).
    const roll = rng();
    let chosen = existing[existing.length - 1] ?? lanes[0];
    let cum = 0;
    for (const lane of existing) {
      cum += lane.pSel;
      if (roll < cum) {
        chosen = lane;
        break;
      }
    }

    const beat: Beat = {
      index: beatIndex,
      t,
      frameIndex: Math.max(frames.length - 1, 0),
      carrierId: actor,
      lanes,
      chosenLaneId: chosen.id,
      realized: false,
      failedStage: null,
      note: "",
    };
    beats.push(beat);

    const meta = AFFORDANCES[chosen.type];
    const label = meta.label.toLowerCase();
    const cname = surname(actor);
    const s2 = fmt(chosen.S);

    if (rng() >= chosen.pPerc) {
      beat.failedStage = "perceive";
      beat.note =
        chosen.type === "hold_retain"
          ? pick([
              `${cname} dwells on the ball and the moment drifts by.`,
              `${cname} plays it safe a beat too long — the press keeps closing.`,
            ])
          : pick([
              `${cname} never sees it — the ${label} was live at S ${s2}.`,
              `A ${label} opens at S ${s2}; ${cname} never sees it and the press closes.`,
            ]);
      involved = new Set([actor]);
      advance(0.6); // hesitation — defenders keep closing
    } else if (rng() >= chosen.pReal) {
      beat.failedStage = "realize";
      if (chosen.type === "hold_retain") {
        beat.note = pick([
          `${cname} loses the first touch but shields the ball back in (S ${s2}).`,
          `${cname} is jostled off the hold and wrestles it back — play survives (S ${s2}).`,
        ]);
        involved = new Set([actor]);
        advance(0.6);
      } else if (rng() < meta.turnover) {
        beat.note = pick([
          `${cname} attempts the ${label} — cut out (S ${s2}).`,
          `The ${label} is on at S ${s2}, but ${cname}'s weight of pass betrays it.`,
        ]);
        decisiveType = chosen.type;
        runInterception(chosen);
        result = "turnover";
      } else {
        const recoverer = runSecondBall(chosen);
        beat.note = pick([
          `${cname}'s ${label} is half-blocked — ${surname(recoverer)} reacts first to the second ball.`,
          `The ${label} breaks off a petrol shin; ${surname(recoverer)} tidies it up (S ${s2}).`,
        ]);
        // A scrappy recovery in control past the line still progresses the play.
        if (carrierId) maxControlledX = Math.max(maxControlledX, pos.get(carrierId)!.x);
        if (carrierId && pos.get(carrierId)!.x >= PROGRESS_X) {
          result = "progressed";
          runFinish();
        }
      }
    } else {
      beat.realized = true;
      const rname = chosen.to ? surname(chosen.to) : null;
      beat.note = rname
        ? pick([
            `${cname} threads the ${label} to ${rname} — S ${s2}.`,
            `${meta.label} from ${cname} finds ${rname} in stride (S ${s2}).`,
          ])
        : chosen.type === "hold_retain"
          ? pick([
              `${cname} kills the tempo and keeps it — ${label} at S ${s2}.`,
              `${cname} shields and resets; the ${label} buys a beat (S ${s2}).`,
            ])
          : pick([
              `${cname} takes the ${label} on — S ${s2}.`,
              `${cname} attacks the gap; ${label} at S ${s2}.`,
            ]);
      decisiveType = chosen.type;
      runRealized(chosen, sit);
      // Receptions register control before any flight/finish nulls carrierId.
      if (carrierId) maxControlledX = Math.max(maxControlledX, pos.get(carrierId)!.x);
      if (carrierId && pos.get(carrierId)!.x >= PROGRESS_X) {
        result = "progressed";
        runFinish();
      }
    }
    fatigueLoad += 0.05; // load accrues per completed beat
    // Ball moved on (any realized non-hold) → the press resets; otherwise it converges.
    holdStreak = beat.realized && chosen.type !== "hold_retain" ? 0 : holdStreak + 1;
  }

  if (!result) result = "stalled";

  const short = decisiveType ? AFFORDANCES[decisiveType].short.toLowerCase() : "nothing";
  const nActions = beats.length;
  let headline: string;
  if (result === "progressed") {
    headline = pick([
      `Progressed in ${nActions} action${nActions === 1 ? "" : "s"} — ${short} decisive`,
      `Progressed in ${nActions} — the ${short} broke the line`,
    ]);
  } else if (result === "turnover") {
    headline = pick([
      `Turnover — ${short} cut out`,
      `Turnover — the ${short} dies in traffic`,
    ]);
  } else {
    headline = pick([
      "Stalled — press swallowed every lane",
      "Stalled — nothing worth the risk ever opened",
    ]);
  }

  const denom = Math.max(PROGRESS_X - startX, 1e-6);
  const score = clamp(
    0.55 * ((maxControlledX - startX) / denom) +
      0.45 * (result === "progressed" ? 1 : 0) -
      0.15 * (result === "turnover" ? 1 : 0),
    0,
    1,
  );

  return {
    setup,
    frames,
    beats,
    outcome: {
      result,
      score,
      progressX: maxControlledX,
      beats: beats.length,
      duration: t,
      headline,
    },
  };
}
