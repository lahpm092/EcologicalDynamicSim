import { useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Lane, Scenario, ScenarioPlayer } from "../contract/types";

const VIEWBOX_WIDTH = 960;
const VIEWBOX_HEIGHT = 720;
const MAX_FIELD_WIDTH = 840;
const MAX_FIELD_HEIGHT = 620;
const PLAYER_STEP_METERS = 0.5;

interface PitchCanvasProps {
  scenario: Scenario;
  lanes: Lane[];
  selectedLaneId: string | null;
  onSelectLane: (laneId: string) => void;
  onPlayerMove: (playerId: string, x: number, y: number) => void;
}

interface DragState {
  playerId: string;
  pointerId: number;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function displayName(value: string) {
  return value.replaceAll("_", " ");
}

export function PitchCanvas({
  scenario,
  lanes,
  selectedLaneId,
  onSelectLane,
  onPlayerMove,
}: PitchCanvasProps) {
  const [dragging, setDragging] = useState<DragState | null>(null);
  const pitchLength = Math.max(scenario.pitch.length, 1);
  const pitchWidth = Math.max(scenario.pitch.width, 1);
  const pitchAspect = pitchLength / pitchWidth;

  let fieldWidth = MAX_FIELD_WIDTH;
  let fieldHeight = fieldWidth / pitchAspect;
  if (fieldHeight > MAX_FIELD_HEIGHT) {
    fieldHeight = MAX_FIELD_HEIGHT;
    fieldWidth = fieldHeight * pitchAspect;
  }

  const fieldX = (VIEWBOX_WIDTH - fieldWidth) / 2;
  const fieldY = (VIEWBOX_HEIGHT - fieldHeight) / 2;
  const mapX = (meters: number) => fieldX + (clamp(meters, 0, pitchLength) / pitchLength) * fieldWidth;
  const mapY = (meters: number) => fieldY + fieldHeight - (clamp(meters, 0, pitchWidth) / pitchWidth) * fieldHeight;
  const playerById = new Map(scenario.players.map((player) => [player.id, player]));
  const carrier = scenario.players.find((player) => player.id === scenario.ball.carrier_id);
  const ballX = mapX(carrier?.x ?? scenario.ball.x);
  const ballY = mapY(carrier?.y ?? scenario.ball.y);
  const progressionX = mapX(scenario.progression_line);

  const lanePolygon = (lane: Lane) => {
    const origin = playerById.get(lane.from);
    const target = lane.to ? playerById.get(lane.to) : undefined;
    const x1 = mapX(lane.geometry?.x1 ?? origin?.x ?? 0);
    const y1 = mapY(lane.geometry?.y1 ?? origin?.y ?? 0);
    const x2 = mapX(lane.geometry?.x2 ?? target?.x ?? origin?.x ?? 0);
    const y2 = mapY(lane.geometry?.y2 ?? target?.y ?? origin?.y ?? 0);
    const distance = Math.hypot(x2 - x1, y2 - y1) || 1;
    const perpendicularX = -(y2 - y1) / distance;
    const perpendicularY = (x2 - x1) / distance;
    const originWidth = lane.exists ? 9 : 7;
    const targetWidth = lane.exists ? 3 : 2;
    const points = [
      `${x1 + perpendicularX * originWidth},${y1 + perpendicularY * originWidth}`,
      `${x2 + perpendicularX * targetWidth},${y2 + perpendicularY * targetWidth}`,
      `${x2 - perpendicularX * targetWidth},${y2 - perpendicularY * targetWidth}`,
      `${x1 - perpendicularX * originWidth},${y1 - perpendicularY * originWidth}`,
    ].join(" ");

    return { points, x1, y1, x2, y2 };
  };

  const updateFromPointer = (event: PointerEvent<SVGSVGElement>) => {
    if (!dragging || event.pointerId !== dragging.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const svgX = ((event.clientX - bounds.left) / bounds.width) * VIEWBOX_WIDTH;
    const svgY = ((event.clientY - bounds.top) / bounds.height) * VIEWBOX_HEIGHT;
    const x = clamp(((svgX - fieldX) / fieldWidth) * pitchLength, 0, pitchLength);
    const y = clamp(((fieldY + fieldHeight - svgY) / fieldHeight) * pitchWidth, 0, pitchWidth);
    onPlayerMove(dragging.playerId, Number(x.toFixed(2)), Number(y.toFixed(2)));
  };

  const startDrag = (event: PointerEvent<SVGGElement>, playerId: string) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging({ playerId, pointerId: event.pointerId });
  };

  const nudgePlayer = (event: KeyboardEvent<SVGGElement>, player: ScenarioPlayer) => {
    const delta = event.shiftKey ? PLAYER_STEP_METERS * 2 : PLAYER_STEP_METERS;
    const movement: Record<string, readonly [number, number]> = {
      ArrowLeft: [-delta, 0],
      ArrowRight: [delta, 0],
      ArrowUp: [0, delta],
      ArrowDown: [0, -delta],
    };
    const vector = movement[event.key];
    if (!vector) return;
    event.preventDefault();
    onPlayerMove(
      player.id,
      clamp(player.x + vector[0], 0, pitchLength),
      clamp(player.y + vector[1], 0, pitchWidth),
    );
  };

  return (
    <div className="pitch-shell">
      <svg
        className="pitch-canvas"
        viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
        role="group"
        aria-labelledby="scenario-pitch-title scenario-pitch-description"
        onPointerMove={updateFromPointer}
        onPointerUp={() => setDragging(null)}
        onPointerCancel={() => setDragging(null)}
      >
        <title id="scenario-pitch-title">Interactive four-versus-three scenario pitch</title>
        <desc id="scenario-pitch-description">
          Drag or use arrow keys on faceted player markers. Select a tapered lane for its affordance funnel.
        </desc>
        <defs>
          <pattern id="pitch-triangles" width="180" height="156" patternUnits="userSpaceOnUse">
            <polygon points="0,0 180,0 90,78" className="pitch-facet pitch-facet--a" />
            <polygon points="0,0 90,78 0,156" className="pitch-facet pitch-facet--b" />
            <polygon points="180,0 180,156 90,78" className="pitch-facet pitch-facet--c" />
            <polygon points="0,156 90,78 180,156" className="pitch-facet pitch-facet--d" />
          </pattern>
          <filter id="gem-shadow" x="-80%" y="-80%" width="260%" height="260%">
            <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#20170f" floodOpacity="0.3" />
          </filter>
        </defs>

        <rect
          className="pitch-canvas__ground"
          x={fieldX - 14}
          y={fieldY - 14}
          width={fieldWidth + 28}
          height={fieldHeight + 28}
          rx="3"
        />
        <rect className="pitch-canvas__field" x={fieldX} y={fieldY} width={fieldWidth} height={fieldHeight} />
        <rect x={fieldX} y={fieldY} width={fieldWidth} height={fieldHeight} fill="url(#pitch-triangles)" />
        <rect className="pitch-canvas__boundary" x={fieldX} y={fieldY} width={fieldWidth} height={fieldHeight} />
        <line
          className="pitch-canvas__half"
          x1={mapX(pitchLength / 2)}
          x2={mapX(pitchLength / 2)}
          y1={fieldY}
          y2={fieldY + fieldHeight}
        />
        <circle
          className="pitch-canvas__centre"
          cx={mapX(pitchLength / 2)}
          cy={mapY(pitchWidth / 2)}
          r={Math.min(fieldWidth, fieldHeight) * 0.085}
        />
        <line
          className="pitch-canvas__progression"
          x1={progressionX}
          x2={progressionX}
          y1={fieldY}
          y2={fieldY + fieldHeight}
        />
        <g className="pitch-canvas__progression-label" transform={`translate(${progressionX - 10} ${fieldY + 18}) rotate(-90)`}>
          <rect x="0" y="-13" width="112" height="21" rx="4" />
          <text x="8" y="2">PROGRESSION · {scenario.progression_line.toFixed(0)} M</text>
        </g>

        <g className="pitch-lanes" aria-label="Affordance lanes">
          {lanes.map((lane) => {
            const geometry = lanePolygon(lane);
            const selected = lane.id === selectedLaneId;
            return (
              <g
                className={`pitch-lane${selected ? " pitch-lane--selected" : ""}${lane.exists ? "" : " pitch-lane--missing"}`}
                data-color={lane.color}
                role="button"
                tabIndex={0}
                aria-label={`${lane.id}, ${displayName(lane.type)}, ${lane.exists ? "available" : "unavailable"}, score ${Math.round(lane.S * 100)} percent`}
                aria-pressed={selected}
                onClick={() => onSelectLane(lane.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelectLane(lane.id);
                  }
                }}
                key={lane.id}
              >
                <polygon className="pitch-lane__hit" points={geometry.points} />
                <polygon className="pitch-lane__shape" points={geometry.points} />
                <line
                  className="pitch-lane__spine"
                  x1={geometry.x1}
                  y1={geometry.y1}
                  x2={geometry.x2}
                  y2={geometry.y2}
                />
                {selected && (
                  <g className="pitch-lane__tag" transform={`translate(${(geometry.x1 + geometry.x2) / 2} ${(geometry.y1 + geometry.y2) / 2})`}>
                    <rect x="-25" y="-14" width="50" height="28" rx="5" />
                    <text x="0" y="4">{lane.id.toUpperCase()} · {Math.round(lane.S * 100)}</text>
                  </g>
                )}
              </g>
            );
          })}
        </g>

        <g className="pitch-ball" transform={`translate(${ballX + 14} ${ballY + 13})`} aria-hidden="true">
          <circle r="8" />
          <path d="M0 -5 4 -2 3 3 -2 5 -5 1 -3 -3Z" />
        </g>

        <g className="pitch-players" aria-label="Players">
          {scenario.players.map((player) => {
            const x = mapX(player.x);
            const y = mapY(player.y);
            const hasBall = player.has_ball || player.id === scenario.ball.carrier_id;
            return (
              <g
                className={`pitch-player pitch-player--${player.team}${dragging?.playerId === player.id ? " pitch-player--dragging" : ""}`}
                transform={`translate(${x} ${y})`}
                role="button"
                tabIndex={0}
                aria-label={`${player.id}, ${player.role}, ${player.team}${hasBall ? ", ball carrier" : ""}. Position ${player.x.toFixed(1)} by ${player.y.toFixed(1)} meters. Use arrow keys to move.`}
                onPointerDown={(event) => startDrag(event, player.id)}
                onKeyDown={(event) => nudgePlayer(event, player)}
                key={player.id}
              >
                {hasBall && <circle className="pitch-player__halo" r="26" />}
                <polygon className="pitch-player__gem" points="0,-19 16,-9 16,9 0,19 -16,9 -16,-9" />
                <polygon className="pitch-player__facet pitch-player__facet--light" points="0,-19 16,-9 0,0 -16,-9" />
                <polygon className="pitch-player__facet pitch-player__facet--mid" points="-16,-9 0,0 0,19 -16,9" />
                <polygon className="pitch-player__facet pitch-player__facet--dark" points="16,-9 16,9 0,19 0,0" />
                <text className="pitch-player__role" x="0" y="4">{player.role}</text>
                <g className="pitch-player__nameplate" transform="translate(0 29)">
                  <rect x="-23" y="-8" width="46" height="17" rx="3" />
                  <text x="0" y="4">{player.id.toUpperCase()}</text>
                </g>
              </g>
            );
          })}
        </g>

        <text className="pitch-canvas__axis" x={fieldX} y={fieldY + fieldHeight + 28}>0 M</text>
        <text className="pitch-canvas__axis" textAnchor="end" x={fieldX + fieldWidth} y={fieldY + fieldHeight + 28}>
          ATTACKING AXIS · {pitchLength.toFixed(0)} M →
        </text>
      </svg>
      <div className="pitch-shell__hint">
        <span><kbd>drag</kbd> players</span>
        <span><kbd>↕ ↔</kbd> precision move</span>
        <span><i className="pitch-shell__live-dot" aria-hidden="true" /> fixture scores locked</span>
      </div>
    </div>
  );
}
