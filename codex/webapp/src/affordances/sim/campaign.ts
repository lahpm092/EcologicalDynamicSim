// Campaign plan + aggregation: builds the boards×plays schedule and distills the
// records into ideal positions, pair stats, weaknesses, and clip references.
import {
  AFFORDANCES,
  PERC_W,
  POP_MEAN,
  zScore,
  type AffordanceType,
  type CampaignConfig,
  type CampaignReport,
  type ClipRef,
  type FunnelStage,
  type IdealPosition,
  type PairStat,
  type PlayRecord,
  type PlayerCampaignSummary,
  type PlayerProfile,
  type PlaySetup,
  type ProfileMap,
  type WeaknessStat,
} from "../types";
import { chooseCast, randomizedSetup } from "./setup";

export function buildCampaignPlan(config: CampaignConfig, ids: string[]): PlaySetup[][] {
  const plan: PlaySetup[][] = [];
  for (let b = 0; b < config.boards; b++) {
    const board: PlaySetup[] = [];
    for (let p = 0; p < config.playsPerBoard; p++) {
      const cast = chooseCast(ids, config.seed, b * config.playsPerBoard + p);
      board.push(randomizedSetup(cast, config.seed, b, p, config.press));
    }
    plan.push(board);
  }
  return plan;
}

const cmpStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const execEff = (prof: PlayerProfile, type: AffordanceType): number =>
  Object.entries(AFFORDANCES[type].motorW).reduce(
    (sum, [k, w]) => sum + w * zScore(prof.mu[k] ?? POP_MEAN),
    0,
  );

/** The 2 lowest-mu capacities among the failed stage's weight table. */
function implicatedCapacities(
  prof: PlayerProfile,
  type: AffordanceType,
  stage: FunnelStage,
): string[] {
  const keys =
    stage === "perceive"
      ? Object.keys(PERC_W)
      : stage === "select"
        ? ["decision_quality", "decision_speed"]
        : Object.keys(AFFORDANCES[type].motorW);
  return keys
    .slice()
    .sort((a, b) => (prof.mu[a] ?? POP_MEAN) - (prof.mu[b] ?? POP_MEAN) || cmpStr(a, b))
    .slice(0, 2);
}

export function aggregateCampaign(
  config: CampaignConfig,
  records: PlayRecord[],
  profiles: ProfileMap,
): CampaignReport {
  const surname = (id: string | null): string =>
    (id && profiles.get(id)?.surname) || (id ?? "—");

  const progressedRate = records.length
    ? records.filter((r) => r.outcome.result === "progressed").length / records.length
    : 0;
  const meanBeats = records.length
    ? records.reduce((s, r) => s + r.outcome.beats, 0) / records.length
    : 0;

  // ---- pair stats over every evaluated existing lane -------------------
  interface PairAcc {
    stat: PairStat;
    sumS: number;
  }
  const pairAcc = new Map<string, PairAcc>();
  for (const rec of records) {
    for (const beat of rec.beats) {
      for (const lane of beat.lanes) {
        if (!lane.exists) continue;
        const key = `${lane.from}|${lane.to ?? "·"}|${lane.type}`;
        let acc = pairAcc.get(key);
        if (!acc) {
          acc = {
            stat: {
              from: lane.from,
              to: lane.to,
              type: lane.type,
              attempts: 0,
              realized: 0,
              meanS: 0,
              evaluations: 0,
            },
            sumS: 0,
          };
          pairAcc.set(key, acc);
        }
        acc.stat.evaluations++;
        acc.sumS += lane.S;
        if (beat.chosenLaneId === lane.id) {
          acc.stat.attempts++;
          if (beat.realized) acc.stat.realized++;
        }
      }
    }
  }
  const pairs = [...pairAcc.values()].map((acc) => {
    acc.stat.meanS = acc.stat.evaluations ? acc.sumS / acc.stat.evaluations : 0;
    return acc.stat;
  });
  // Value-weighted ranking so a realized through ball outranks a realized hold.
  const worth = (p: PairStat): number => AFFORDANCES[p.type].value;
  pairs.sort(
    (a, b) =>
      b.realized * worth(b) - a.realized * worth(a) ||
      b.meanS * worth(b) - a.meanS * worth(a) ||
      b.attempts - a.attempts ||
      cmpStr(a.from, b.from) ||
      cmpStr(a.to ?? "", b.to ?? "") ||
      cmpStr(a.type, b.type),
  );

  // ---- ideal (outcome-weighted) start positions ------------------------
  const idealFor = (pid: string): IdealPosition => {
    let wSum = 0;
    let wx = 0;
    let wy = 0;
    let plays = 0;
    const samples: { x: number; y: number; w: number }[] = [];
    for (const rec of records) {
      const slot = rec.setup.attackers.find((a) => a.playerId === pid);
      if (!slot) continue;
      plays++;
      const w = rec.outcome.score + 0.05;
      samples.push({ x: slot.pos.x, y: slot.pos.y, w });
      wSum += w;
      wx += slot.pos.x * w;
      wy += slot.pos.y * w;
    }
    if (!plays || wSum <= 0) return { playerId: pid, mean: { x: 20, y: 15 }, spread: 0, plays: 0 };
    const mean = { x: wx / wSum, y: wy / wSum };
    const varSum = samples.reduce(
      (s, p) => s + p.w * ((p.x - mean.x) ** 2 + (p.y - mean.y) ** 2),
      0,
    );
    return { playerId: pid, mean, spread: Math.sqrt(varSum / wSum), plays };
  };

  const allIds = [...profiles.keys()];
  const idealById = new Map(allIds.map((pid) => [pid, idealFor(pid)] as const));
  const ideal = allIds.map((pid) => idealById.get(pid)!).filter((ip) => ip.plays > 0);

  // ---- per-player summaries --------------------------------------------
  const players: Record<string, PlayerCampaignSummary> = {};
  for (const pid of allIds) {
    const prof = profiles.get(pid)!;
    const present = records.filter((r) => r.setup.attackers.some((a) => a.playerId === pid));
    const meanScore = present.length
      ? present.reduce((s, r) => s + r.outcome.score, 0) / present.length
      : 0;

    const signature = pairs
      .filter((p) => p.from === pid && p.evaluations >= 2)
      .slice()
      .sort(
        (a, b) =>
          b.realized * worth(b) - a.realized * worth(a) ||
          b.meanS * worth(b) - a.meanS * worth(a) ||
          b.attempts - a.attempts ||
          cmpStr(a.type, b.type),
      )
      .slice(0, 3);

    // Weaknesses: failures grouped by (type, failedStage) from beats as carrier.
    interface FailAcc {
      type: AffordanceType;
      stage: FunnelStage;
      failures: number;
      sumS: number;
    }
    const failAcc = new Map<string, FailAcc>();
    const typeAttempts = new Map<AffordanceType, number>();
    for (const rec of records) {
      for (const beat of rec.beats) {
        if (beat.carrierId !== pid || !beat.chosenLaneId) continue;
        const lane = beat.lanes.find((l) => l.id === beat.chosenLaneId);
        if (!lane) continue;
        typeAttempts.set(lane.type, (typeAttempts.get(lane.type) ?? 0) + 1);
        if (!beat.failedStage) continue;
        const key = `${lane.type}|${beat.failedStage}`;
        let acc = failAcc.get(key);
        if (!acc) {
          acc = { type: lane.type, stage: beat.failedStage, failures: 0, sumS: 0 };
          failAcc.set(key, acc);
        }
        acc.failures++;
        acc.sumS += lane.S;
      }
    }
    let weaknesses: WeaknessStat[] = [...failAcc.values()]
      .map((acc) => {
        const label = AFFORDANCES[acc.type].label.toLowerCase();
        const attempts = typeAttempts.get(acc.type) ?? 0;
        const note =
          acc.stage === "perceive"
            ? `Never sees it: ${acc.failures} live ${label} option${acc.failures === 1 ? "" : "s"} went unperceived.`
            : `${acc.failures} of ${attempts} ${label} attempts died at ${acc.stage}.`;
        return {
          type: acc.type,
          stage: acc.stage,
          meanS: acc.failures ? acc.sumS / acc.failures : 0,
          attempts,
          failures: acc.failures,
          capacities: implicatedCapacities(prof, acc.type, acc.stage),
          note,
        };
      })
      .sort(
        (a, b) => b.failures - a.failures || a.meanS - b.meanS || cmpStr(a.type, b.type),
      )
      .slice(0, 3);

    if (!weaknesses.length) {
      // Analytic fallback: rank types by execution efficacy, worst first.
      weaknesses = (Object.keys(AFFORDANCES) as AffordanceType[])
        .map((type) => ({ type, eff: execEff(prof, type) }))
        .sort((a, b) => a.eff - b.eff || cmpStr(a.type, b.type))
        .slice(0, 2)
        .map(({ type }) => ({
          type,
          stage: "realize" as FunnelStage,
          meanS: 0,
          attempts: 0,
          failures: 0,
          capacities: implicatedCapacities(prof, type, "realize"),
          note: `Projected from capacity profile — ${AFFORDANCES[type].label.toLowerCase()} execution looks thinnest.`,
        }));
    }

    // Clips: best realized beat as carrier + most dramatic failure.
    let sig: ClipRef | null = null;
    let sigS = -1;
    let weakClip: ClipRef | null = null;
    let weakScore = -1;
    let weakIsRealize = false;
    records.forEach((rec, ri) => {
      for (const beat of rec.beats) {
        if (beat.carrierId !== pid || !beat.chosenLaneId) continue;
        const lane = beat.lanes.find((l) => l.id === beat.chosenLaneId);
        if (!lane) continue;
        const short = AFFORDANCES[lane.type].short;
        const label = AFFORDANCES[lane.type].label.toLowerCase();
        const sigGain = lane.S * AFFORDANCES[lane.type].value;
        if (beat.realized && sigGain > sigS) {
          sigS = sigGain;
          sig = {
            id: `clip_${pid}_signature`,
            playerId: pid,
            kind: "signature",
            title: `${short} · S ${lane.S.toFixed(2)}`,
            caption: `${prof.surname} reads it early and the ${label} lands clean.`,
            recordIndex: ri,
            beatIndex: beat.index,
            laneId: lane.id,
          };
        }
        if (beat.failedStage === "realize" && (!weakIsRealize || lane.pSel > weakScore)) {
          weakIsRealize = true;
          weakScore = lane.pSel;
          weakClip = {
            id: `clip_${pid}_weakness`,
            playerId: pid,
            kind: "weakness",
            title: `${short} · S ${lane.S.toFixed(2)}`,
            caption: `The right idea — ${prof.surname} picks the ${label} — but the execution gives it away.`,
            recordIndex: ri,
            beatIndex: beat.index,
            laneId: lane.id,
          };
        } else if (beat.failedStage === "perceive" && !weakIsRealize && lane.S > weakScore) {
          weakScore = lane.S;
          weakClip = {
            id: `clip_${pid}_weakness`,
            playerId: pid,
            kind: "weakness",
            title: `${short} · S ${lane.S.toFixed(2)}`,
            caption: `A live ${label} at S ${lane.S.toFixed(2)} goes unseen; ${prof.surname} never scans for it.`,
            recordIndex: ri,
            beatIndex: beat.index,
            laneId: lane.id,
          };
        }
      }
    });
    if (!sig) {
      // Fallback: a realized beat where the player was the receiver.
      let recvS = -1;
      records.forEach((rec, ri) => {
        for (const beat of rec.beats) {
          if (!beat.realized || !beat.chosenLaneId) continue;
          const lane = beat.lanes.find((l) => l.id === beat.chosenLaneId);
          if (!lane || lane.to !== pid || lane.S <= recvS) continue;
          recvS = lane.S;
          sig = {
            id: `clip_${pid}_signature`,
            playerId: pid,
            kind: "signature",
            title: `${AFFORDANCES[lane.type].short} · S ${lane.S.toFixed(2)}`,
            caption: `${prof.surname} times the run and the ${AFFORDANCES[lane.type].label.toLowerCase()} arrives on cue.`,
            recordIndex: ri,
            beatIndex: beat.index,
            laneId: lane.id,
          };
        }
      });
    }
    const clips: ClipRef[] = [];
    if (sig) clips.push(sig);
    if (weakClip) clips.push(weakClip);

    players[pid] = {
      playerId: pid,
      plays: present.length,
      meanScore,
      ideal: idealById.get(pid)!,
      signature,
      weaknesses,
      clips: clips.slice(0, 2),
    };
  }

  // ---- headline ---------------------------------------------------------
  let headline = "No plays on record yet.";
  if (records.length) {
    const typeRealized = new Map<AffordanceType, number>();
    for (const p of pairs) typeRealized.set(p.type, (typeRealized.get(p.type) ?? 0) + p.realized);
    let topType: AffordanceType | null = null;
    let topCount = -1;
    for (const [type, count] of typeRealized) {
      if (count > topCount) {
        topCount = count;
        topType = type;
      }
    }
    const axis = pairs.find((p) => p.to !== null && p.realized > 0) ?? pairs.find((p) => p.to !== null);
    const pct = Math.round(progressedRate * 100);
    const typeBit = topType ? AFFORDANCES[topType].label.toLowerCase() : "nothing";
    const axisBit = axis ? `; ${surname(axis.from)} → ${surname(axis.to)} the sharpest axis` : "";
    headline = `Progressed ${pct}% of plays — ${typeBit} realized most${axisBit}.`;
  }

  return {
    config,
    records,
    progressedRate,
    meanBeats,
    ideal,
    pairs,
    players,
    headline,
  };
}
