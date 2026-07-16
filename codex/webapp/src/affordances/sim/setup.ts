// Play setups: the frozen scenario baseline, seeded randomized boards, and the
// rotating cast window that keeps all twelve players in near-equal use.
import {
  ATTACKERS_PER_PLAY,
  DEFENDERS_PER_PLAY,
  dist,
  type PlaySetup,
  type Vec2,
} from "../types";
import { hashSeed, mulberry32 } from "./rng";

/** contract/fixtures/scenario.json baseline — 4v3 central overload. */
export function defaultSetup(): PlaySetup {
  return {
    id: "play_baseline",
    seed: 20260715,
    boardIndex: 0,
    playIndex: 0,
    attackers: [
      { playerId: "p01", pos: { x: 20, y: 15 }, hasBall: true },
      { playerId: "p05", pos: { x: 28.5, y: 20 }, hasBall: false },
      { playerId: "p08", pos: { x: 27, y: 10 }, hasBall: false },
      { playerId: "p02", pos: { x: 24, y: 26 }, hasBall: false },
    ],
    defenders: [
      { id: "d1", pos: { x: 26, y: 16 } },
      { id: "d2", pos: { x: 29, y: 12 } },
      { id: "d3", pos: { x: 28, y: 22.5 } },
    ],
    press: 0.5,
    fatigue: 0,
  };
}

/** Rejection-sample n points in a box keeping minGap spacing (seeded, always terminates). */
function scatter(
  rng: () => number,
  n: number,
  xLo: number,
  xHi: number,
  yLo: number,
  yHi: number,
  minGap: number,
): Vec2[] {
  const pts: Vec2[] = [];
  while (pts.length < n) {
    let placed: Vec2 | null = null;
    for (let attempt = 0; attempt < 120 && !placed; attempt++) {
      const p = { x: xLo + rng() * (xHi - xLo), y: yLo + rng() * (yHi - yLo) };
      if (pts.every((q) => dist(q, p) >= minGap)) placed = p;
    }
    pts.push(placed ?? { x: xLo + rng() * (xHi - xLo), y: yLo + rng() * (yHi - yLo) });
  }
  return pts;
}

export function randomizedSetup(
  cast: string[],
  seed: number,
  boardIndex: number,
  playIndex: number,
  press: number,
): PlaySetup {
  const playSeed = hashSeed(seed, boardIndex, playIndex);
  const rng = mulberry32(playSeed);

  const spots = scatter(rng, cast.length, 13, 29, 4, 26, 4);
  let deepest = 0;
  for (let i = 1; i < spots.length; i++) if (spots[i].x < spots[deepest].x) deepest = i;
  const attackers = cast.map((playerId, i) => ({
    playerId,
    pos: spots[i],
    hasBall: i === deepest,
  }));

  const defenders = scatter(rng, DEFENDERS_PER_PLAY, 24, 34, 6, 24, 3).map((pos, i) => ({
    id: `d${i + 1}`,
    pos,
  }));

  return {
    id: `board${boardIndex}_play${playIndex}`,
    seed: playSeed,
    boardIndex,
    playIndex,
    attackers,
    defenders,
    press,
    fatigue: 0,
  };
}

function shuffled(ids: string[], seed: number): string[] {
  const arr = ids.slice();
  const rng = mulberry32(seed);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Seeded shuffle per "lap" through the roster, with a window of 4 that rotates
 * by play ordinal — every player appears once per 3 plays (12 ids), so usage is
 * near-uniform across a 40-play campaign.
 */
export function chooseCast(ids: string[], seed: number, playOrdinal: number): string[] {
  const n = ids.length;
  if (!n) return [];
  const take = Math.min(ATTACKERS_PER_PLAY, n);
  const lap = Math.floor((playOrdinal * take) / n);
  const order = shuffled(ids, hashSeed(seed, 0x5eed, lap));
  const start = (playOrdinal * take) % n;
  return Array.from({ length: take }, (_, i) => order[(start + i) % n]);
}
