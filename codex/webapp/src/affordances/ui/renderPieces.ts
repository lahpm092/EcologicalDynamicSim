// Shared: build the renderer piece set for a recorded play's opening tableau.
import type { PlayRecord, PlayerProfile, RenderPiece } from "../types";

export function piecesForSetup(
  record: PlayRecord,
  profilesById: Map<string, PlayerProfile> | null | undefined,
): RenderPiece[] {
  return [
    ...record.setup.attackers.map((a) => ({
      id: a.playerId,
      piece: profilesById?.get(a.playerId)?.piece ?? ("pawn" as const),
      team: "attack" as const,
      pos: a.pos,
      carrier: a.hasBall,
    })),
    ...record.setup.defenders.map((d) => ({
      id: d.id,
      piece: "pawn" as const,
      team: "defense" as const,
      pos: d.pos,
    })),
  ];
}
