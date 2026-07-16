// Faceted-gem player crest: a deterministic low-poly shard field derived from
// the player id, a minimal chess-piece silhouette on top, serif monogram.
// No photos anywhere — the crest IS the player's face in this atlas.
import { useId, useMemo } from "react";
import { hashSeed, mulberry32 } from "../sim/rng";
import type { PieceKind, PlayerProfile } from "../types";

const GLYPHS: Record<PieceKind, string> = {
  king: "♚",
  queen: "♛",
  rook: "♜",
  bishop: "♝",
  knight: "♞",
  // U+FE0E forces text presentation — some platforms give the pawn an emoji face.
  pawn: "♟︎",
};

export function pieceGlyph(kind: PieceKind): string {
  return GLYPHS[kind];
}

/** Abstract 2px-ink silhouettes, one per piece kind, drawn in a 64×64 frame.
 *  All share the same base line (y=47) so the set reads as one family. */
const PIECE_PATHS: Record<PieceKind, string> = {
  pawn: "M27 20a5 5 0 1 0 10 0a5 5 0 1 0 -10 0 M32 25l-6 19h12l-6-19 M24 47h16",
  rook: "M26 44V20h12v24 M26 15v5m6-5v5m6-5v5 M24 15h16 M23 47h18",
  bishop:
    "M32 14c5.5 6.5 7.5 11 7.5 16.5c0 5.5-3 9.5-7.5 9.5s-7.5-4-7.5-9.5c0-5.5 2-10 7.5-16.5Z M29 27l6-6 M26 44h12 M23 47h18",
  knight:
    "M26 44c0-9 2-15 7-19l-3-8 7 5c5 2 7 6 6 12l-5-2c1 4 2 7 2 12 M23 47h18",
  queen: "M23 30l-2-10 6 5 5-9 5 9 6-5-2 10 M23 30c0 8 2 11 4 14h10c2-3 4-6 4-14 M23 47h18",
  king: "M32 11v8 M28 15h8 M26 44c-2-8-1-13 6-15c7 2 8 7 6 15 M24 44h16 M23 47h18",
};

/** Shard tint pool: team accent mixed toward gold / indigo, per DESIGN.md. */
const TINTS = [
  "var(--terracotta)",
  "var(--gold)",
  "var(--indigo)",
  "var(--terracotta-soft)",
  "var(--gold-soft)",
  "var(--petrol-soft)",
] as const;

interface Shard {
  points: string;
  fill: string;
  opacity: number;
}

function buildShards(playerId: string): Shard[] {
  const seed = hashSeed(...[...playerId].map((c) => c.charCodeAt(0)), playerId.length);
  const rng = mulberry32(seed);
  const count = 5 + Math.floor(rng() * 3); // 5–7 facets
  const cx = 30 + rng() * 6;
  const cy = 28 + rng() * 8;
  const shards: Shard[] = [];
  for (let i = 0; i < count; i += 1) {
    const a0 = ((i + rng() * 0.6) / count) * Math.PI * 2;
    const a1 = ((i + 1 + rng() * 0.6) / count) * Math.PI * 2;
    const r0 = 26 + rng() * 14;
    const r1 = 26 + rng() * 14;
    const jx = cx + (rng() - 0.5) * 10;
    const jy = cy + (rng() - 0.5) * 10;
    const p1 = `${(cx + Math.cos(a0) * r0).toFixed(1)},${(cy + Math.sin(a0) * r0).toFixed(1)}`;
    const p2 = `${(cx + Math.cos(a1) * r1).toFixed(1)},${(cy + Math.sin(a1) * r1).toFixed(1)}`;
    shards.push({
      points: `${jx.toFixed(1)},${jy.toFixed(1)} ${p1} ${p2}`,
      fill: TINTS[Math.floor(rng() * TINTS.length)],
      opacity: 0.38 + rng() * 0.5,
    });
  }
  return shards;
}

const GEM_OUTLINE = "32,1.5 59,15 59,45 32,62.5 5,45 5,15";

interface PlayerCrestProps {
  profile: PlayerProfile;
  size?: number;
}

export function PlayerCrest({ profile, size = 48 }: PlayerCrestProps) {
  const clipId = useId();
  const shards = useMemo(() => buildShards(profile.id), [profile.id]);

  return (
    <svg
      className="aff-crest"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label={`${profile.name} crest — ${profile.piece}`}
    >
      <defs>
        <clipPath id={clipId}>
          <polygon points={GEM_OUTLINE} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <polygon points={GEM_OUTLINE} className="aff-crest__ground" />
        {shards.map((shard, i) => (
          <polygon key={i} points={shard.points} fill={shard.fill} opacity={shard.opacity} />
        ))}
      </g>
      <polygon points={GEM_OUTLINE} className="aff-crest__edge" />
      <path className="aff-crest__piece" d={PIECE_PATHS[profile.piece]} />
      <text className="aff-crest__monogram" x="57" y="59" textAnchor="end">
        {profile.monogram}
      </text>
    </svg>
  );
}
