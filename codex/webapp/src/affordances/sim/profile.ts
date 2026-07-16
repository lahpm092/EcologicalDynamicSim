// Roster → theatre profiles: attribute aggregates, chess piece, epithet, speed,
// plus the symmetric synergy lookup used by cooperative affordances.
import {
  ATTRIBUTE_CAPACITIES,
  POP_MEAN,
  ROLE_TO_PIECE,
  clamp,
  zScore,
  type AttributeKey,
  type PlayerProfile,
  type ProfileMap,
  type Roster,
} from "../types";

export type SynergyLookup = (a: string, b: string) => number;

/** Authored editorial taglines — unique per roster player, falling back to the
 *  archetype line for any future cast additions. */
const EPITHETS: Record<string, string> = {
  perceptor: "The line-seer",
  athlete: "The burst",
  technician: "The metronome",
  engine: "The furnace",
  fragile_elite: "The glass blade",
  balanced: "The keystone",
  connector: "The hinge",
  poacher: "The ambush",
};

const PLAYER_EPITHETS: Record<string, string> = {
  p01: "The line-seer", // Okafor — perceptor, AM
  p02: "The burst", // Marchand — athlete, W
  p03: "The metronome", // Takahashi — technician, CM
  p04: "The furnace", // Alvarez — engine, CM
  p05: "The glass blade", // Lindqvist — fragile elite, ST
  p06: "The keystone", // Devlin — balanced, AM
  p07: "The hinge", // Haddad — connector, DM
  p08: "The ambush", // Pierce — poacher, ST
  p09: "The long gallop", // Sokolova — athlete, FB
  p10: "The quiet touch", // Ndiaye — technician, W
  p11: "The cartographer", // Moretti — perceptor, CM
  p12: "The anchor", // Reyes — balanced, CB
};

export function deriveProfiles(roster: Roster): PlayerProfile[] {
  return roster.players.map((player) => {
    const mu: Record<string, number> = {};
    for (const [cap, d] of Object.entries(player.capacities)) mu[cap] = d.mu;

    const attributes = {} as Record<AttributeKey, number>;
    for (const key of Object.keys(ATTRIBUTE_CAPACITIES) as AttributeKey[]) {
      const caps = ATTRIBUTE_CAPACITIES[key];
      attributes[key] = caps.reduce((sum, c) => sum + (mu[c] ?? POP_MEAN), 0) / caps.length;
    }

    const words = player.name.trim().split(/\s+/);
    const surname = words[words.length - 1];
    const monogram =
      words.length >= 2 ? (words[0][0] + surname[0]).toUpperCase() : surname.slice(0, 2).toUpperCase();
    const pace = ((mu.acceleration ?? POP_MEAN) + (mu.max_speed ?? POP_MEAN)) / 2;

    return {
      id: player.id,
      name: player.name,
      surname,
      role: player.role,
      archetype: player.archetype,
      piece: ROLE_TO_PIECE[player.role] ?? "pawn",
      epithet: PLAYER_EPITHETS[player.id] ?? EPITHETS[player.archetype] ?? "The keystone",
      monogram,
      mu,
      attributes,
      speed: clamp(5.2 + 1.1 * zScore(pace), 3.5, 8.5),
    };
  });
}

export function profileMap(profiles: PlayerProfile[]): ProfileMap {
  return new Map(profiles.map((p) => [p.id, p]));
}

export function synergyLookup(roster: Roster): SynergyLookup {
  const edges = new Map<string, number>();
  for (const e of roster.synergy_graph.edges) edges.set(`${e.a}|${e.b}`, e.weight);
  return (a, b) => edges.get(`${a}|${b}`) ?? edges.get(`${b}|${a}`) ?? 0;
}
