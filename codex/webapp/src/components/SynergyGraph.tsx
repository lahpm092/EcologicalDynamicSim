import { useState, type KeyboardEvent } from "react";
import type { PlayerVector, SynergyEdge } from "../contract/types";

interface SynergyGraphProps {
  players: readonly PlayerVector[];
  edges: readonly SynergyEdge[];
  selectedPlayerId: string | null;
  onSelectPlayer: (playerId: string) => void;
}

interface NetworkEdge extends SynergyEdge {
  key: string;
}

interface NodePosition {
  id: string;
  x: number;
  y: number;
}

const VIEW_SIZE = 640;
const CENTER = VIEW_SIZE / 2;
const NETWORK_RADIUS = 235;
const STRONGEST_PARTNER_COUNT = 3;

function edgeKey(a: string, b: string): string {
  return [a, b].sort().join("::");
}

function consolidateEdges(edges: readonly SynergyEdge[]): NetworkEdge[] {
  const byPair = new Map<string, NetworkEdge>();
  edges.forEach((edge) => {
    const key = edgeKey(edge.a, edge.b);
    const current = byPair.get(key);
    if (!current || edge.weight > current.weight) byPair.set(key, { ...edge, key });
  });
  return [...byPair.values()];
}

function playerFirstName(name: string): string {
  return name.split(" ")[0];
}

function formatArchetype(value: string): string {
  return value.replaceAll("_", " ");
}

export function SynergyGraph({ players, edges, selectedPlayerId, onSelectPlayer }: SynergyGraphProps) {
  const [hoveredPlayerId, setHoveredPlayerId] = useState<string | null>(null);
  const networkEdges = consolidateEdges(edges);
  const activePlayerId = hoveredPlayerId ?? selectedPlayerId;
  const playersById = new Map(players.map((player) => [player.id, player]));
  const positions = new Map<string, NodePosition>(players.map((player, index) => {
    const angle = (Math.PI * 2 * index) / players.length - Math.PI / 2;
    return [player.id, {
      id: player.id,
      x: CENTER + Math.cos(angle) * NETWORK_RADIUS,
      y: CENTER + Math.sin(angle) * NETWORK_RADIUS,
    }];
  }));

  const activeEdges = activePlayerId
    ? networkEdges
      .filter((edge) => edge.a === activePlayerId || edge.b === activePlayerId)
      .sort((left, right) => right.weight - left.weight)
    : [];
  const strongestEdgeKeys = new Set(activeEdges.slice(0, STRONGEST_PARTNER_COUNT).map((edge) => edge.key));
  const strongestPartnerIds = new Set(activeEdges.slice(0, STRONGEST_PARTNER_COUNT).map((edge) =>
    edge.a === activePlayerId ? edge.b : edge.a));
  const activePlayer = activePlayerId ? playersById.get(activePlayerId) : undefined;

  function selectFromKeyboard(event: KeyboardEvent<SVGGElement>, playerId: string): void {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onSelectPlayer(playerId);
  }

  return (
    <section className="synergy-graph" aria-labelledby="synergy-title">
      <div className="chart-panel__heading">
        <div>
          <p className="roster-kicker">Cooperative affordance layer</p>
          <h3 id="synergy-title">Partnership constellation</h3>
        </div>
        <span className="synergy-graph__count">{networkEdges.length} unique links</span>
      </div>

      <div className="synergy-graph__frame">
        <svg
          className="synergy-graph__svg"
          viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
          role="group"
          aria-label="Player partnership network. Choose a player to highlight their three strongest links."
        >
          <defs>
            <radialGradient id="synergy-wash" cx="50%" cy="48%" r="55%">
              <stop offset="0%" className="synergy-wash__inner" />
              <stop offset="100%" className="synergy-wash__outer" />
            </radialGradient>
          </defs>
          <circle cx={CENTER} cy={CENTER} r="265" fill="url(#synergy-wash)" className="synergy-orbit__wash" />
          <circle cx={CENTER} cy={CENTER} r={NETWORK_RADIUS} className="synergy-orbit" />
          <circle cx={CENTER} cy={CENTER} r="168" className="synergy-orbit synergy-orbit--inner" />

          <g className="synergy-edges" aria-hidden="true">
            {networkEdges.map((edge) => {
              const from = positions.get(edge.a);
              const to = positions.get(edge.b);
              if (!from || !to) return null;
              const isConnected = activePlayerId === edge.a || activePlayerId === edge.b;
              const isStrongest = strongestEdgeKeys.has(edge.key);
              const state = !activePlayerId
                ? "default"
                : isStrongest
                  ? "strongest"
                  : isConnected
                    ? "connected"
                    : "muted";
              return (
                <line
                  key={edge.key}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  className={`synergy-edge synergy-edge--${state}`}
                  strokeWidth={1.1 + edge.weight * 5.2}
                />
              );
            })}
          </g>

          <g className="synergy-core" aria-hidden="true">
            <polygon points="320,237 392,278 392,362 320,403 248,362 248,278" />
            <polygon className="synergy-core__facet" points="320,237 392,278 320,320 248,278" />
            <text x={CENTER} y={CENTER - 20}>{activePlayer ? playerFirstName(activePlayer.name) : "Roster"}</text>
            <text className="synergy-core__caption" x={CENTER} y={CENTER + 3}>
              {activePlayer ? `${activePlayer.role} · ${formatArchetype(activePlayer.archetype)}` : "select a node"}
            </text>
            <text className="synergy-core__score" x={CENTER} y={CENTER + 31}>
              {activeEdges[0] ? `${Math.round(activeEdges[0].weight * 100)} strongest` : "partnership map"}
            </text>
          </g>

          <g className="synergy-nodes">
            {players.map((player) => {
              const position = positions.get(player.id);
              if (!position) return null;
              const isSelected = player.id === selectedPlayerId;
              const isActive = player.id === activePlayerId;
              const isPartner = strongestPartnerIds.has(player.id);
              const nodeState = isActive ? "active" : isPartner ? "partner" : activePlayerId ? "muted" : "default";
              const strongestWithPlayer = networkEdges
                .filter((edge) => edge.a === player.id || edge.b === player.id)
                .sort((left, right) => right.weight - left.weight)[0];
              const partner = strongestWithPlayer
                ? playersById.get(strongestWithPlayer.a === player.id ? strongestWithPlayer.b : strongestWithPlayer.a)
                : undefined;
              const description = partner && strongestWithPlayer
                ? `${player.name}, ${player.role}, ${formatArchetype(player.archetype)}. Strongest partnership: ${partner.name} at ${Math.round(strongestWithPlayer.weight * 100)} percent.`
                : `${player.name}, ${player.role}, ${formatArchetype(player.archetype)}. No authored partnership.`;

              return (
                <g
                  key={player.id}
                  transform={`translate(${position.x} ${position.y})`}
                  className={`synergy-node synergy-node--${nodeState}${isSelected ? " synergy-node--selected" : ""}`}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={description}
                  onClick={() => onSelectPlayer(player.id)}
                  onKeyDown={(event) => selectFromKeyboard(event, player.id)}
                  onMouseEnter={() => setHoveredPlayerId(player.id)}
                  onMouseLeave={() => setHoveredPlayerId(null)}
                  onFocus={() => setHoveredPlayerId(player.id)}
                  onBlur={() => setHoveredPlayerId(null)}
                >
                  <title>{description}</title>
                  <circle r="34" className="synergy-node__target" />
                  {isSelected && <circle r="29" className="synergy-node__selection" />}
                  <polygon points="0,-25 22,-12 22,12 0,25 -22,12 -22,-12" className="synergy-node__gem" />
                  <polygon points="0,-25 22,-12 0,0 -22,-12" className="synergy-node__facet synergy-node__facet--top" />
                  <polygon points="22,-12 22,12 0,25 0,0" className="synergy-node__facet synergy-node__facet--side" />
                  <text className="synergy-node__role" x="0" y="4">{player.role}</text>
                  <text className="synergy-node__name" x="0" y="42">{playerFirstName(player.name)}</text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <div className="synergy-graph__legend">
        <span><i className="synergy-legend-line synergy-legend-line--strong" aria-hidden="true" />Top-three links</span>
        <span><i className="synergy-legend-line" aria-hidden="true" />Width = combined weight</span>
        <span className="synergy-graph__hint">Hover, focus, or select a faceted player node</span>
      </div>
    </section>
  );
}
