import {
  CAPACITY_GROUPS,
  type CapacityGroup,
  type CapacityKey,
  type PlayerVector,
} from "../contract/types";

interface RadarChartProps {
  player: PlayerVector;
}

interface RadarDatum {
  key: CapacityKey;
  group: CapacityGroup;
  mu: number;
  sigma: number;
}

interface Point {
  x: number;
  y: number;
}

const GROUP_ORDER: readonly CapacityGroup[] = [
  "perception",
  "decision",
  "locomotor",
  "neuromuscular",
  "technical",
  "physiology",
  "resilience",
] as const;

const GROUP_LABELS: Record<CapacityGroup, string> = {
  perception: "Perception",
  decision: "Decision",
  locomotor: "Locomotor",
  neuromuscular: "Neuromuscular",
  technical: "Technical",
  physiology: "Physiology",
  resilience: "Resilience",
};

const CAPACITY_LABELS: Record<CapacityKey, string> = {
  visual_reaction: "Visual reaction",
  mot_tracking: "MOT tracking",
  anticipation: "Anticipation",
  quiet_eye: "Quiet eye",
  scan_frequency: "Scan frequency",
  decision_speed: "Decision speed",
  decision_quality: "Decision quality",
  option_generation: "Option generation",
  acceleration: "Acceleration",
  max_speed: "Max speed",
  cod_agility: "COD agility",
  repeated_sprint: "Repeated sprint",
  power_rsi: "Power / RSI",
  max_force: "Max force",
  eccentric_strength: "Eccentric strength",
  fv_balance: "F–V balance",
  execution_fidelity: "Execution fidelity",
  coordination_var: "Coordination control",
  bilateral_symmetry: "Bilateral symmetry",
  first_touch: "First touch",
  vo2max: "VO₂ max",
  lactate_threshold: "Lactate threshold",
  running_economy: "Running economy",
  fatigue_resistance: "Fatigue resistance",
  hrv_readiness: "HRV readiness",
  tissue_integrity: "Tissue integrity",
  load_tolerance: "Load tolerance",
};

const SHORT_LABELS: Record<CapacityKey, string> = {
  visual_reaction: "Visual rxn",
  mot_tracking: "MOT",
  anticipation: "Anticip.",
  quiet_eye: "Quiet eye",
  scan_frequency: "Scanning",
  decision_speed: "Dec. speed",
  decision_quality: "Dec. quality",
  option_generation: "Options",
  acceleration: "Accel.",
  max_speed: "Max speed",
  cod_agility: "COD",
  repeated_sprint: "Repeat sprint",
  power_rsi: "Power / RSI",
  max_force: "Max force",
  eccentric_strength: "Eccentric",
  fv_balance: "F–V balance",
  execution_fidelity: "Execution",
  coordination_var: "Coordination",
  bilateral_symmetry: "Symmetry",
  first_touch: "First touch",
  vo2max: "VO₂ max",
  lactate_threshold: "Lactate",
  running_economy: "Run economy",
  fatigue_resistance: "Fatigue res.",
  hrv_readiness: "HRV",
  tissue_integrity: "Tissue",
  load_tolerance: "Load tol.",
};

const VIEW_SIZE = 720;
const CENTER = VIEW_SIZE / 2;
const PLOT_RADIUS = 222;
const LABEL_RADIUS = 258;
const GROUP_ARC_RADIUS = 240;

function clampScore(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function polarPoint(index: number, count: number, score: number, radius = PLOT_RADIUS): Point {
  const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
  const scaledRadius = radius * (clampScore(score) / 100);
  return {
    x: CENTER + Math.cos(angle) * scaledRadius,
    y: CENTER + Math.sin(angle) * scaledRadius,
  };
}

function radialPoint(index: number, count: number, radius: number): Point {
  const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
  return {
    x: CENTER + Math.cos(angle) * radius,
    y: CENTER + Math.sin(angle) * radius,
  };
}

function pointList(points: readonly Point[]): string {
  return points.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
}

function bandPath(outer: readonly Point[], inner: readonly Point[]): string {
  const draw = (points: readonly Point[]) => points.map(({ x, y }, index) =>
    `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
  return `${draw(outer)} Z ${draw([...inner].reverse())} Z`;
}

function groupArcPath(startIndex: number, itemCount: number, total: number): string {
  const inset = 0.18;
  const start = radialPoint(startIndex - 0.5 + inset, total, GROUP_ARC_RADIUS);
  const end = radialPoint(startIndex + itemCount - 0.5 - inset, total, GROUP_ARC_RADIUS);
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${GROUP_ARC_RADIUS} ${GROUP_ARC_RADIUS} 0 0 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function buildData(player: PlayerVector): RadarDatum[] {
  return GROUP_ORDER.flatMap((group) => CAPACITY_GROUPS[group].map((key) => ({
    key,
    group,
    mu: player.capacities[key].mu,
    sigma: player.capacities[key].sigma,
  })));
}

export function RadarChart({ player }: RadarChartProps) {
  const data = buildData(player);
  const meanPoints = data.map((datum, index) => polarPoint(index, data.length, datum.mu));
  const outerPoints = data.map((datum, index) => polarPoint(index, data.length, datum.mu + datum.sigma));
  const innerPoints = data.map((datum, index) => polarPoint(index, data.length, datum.mu - datum.sigma));

  let groupStart = 0;
  const groups = GROUP_ORDER.map((group) => {
    const start = groupStart;
    const count = CAPACITY_GROUPS[group].length;
    groupStart += count;
    const values = CAPACITY_GROUPS[group].map((key) => player.capacities[key].mu);
    return {
      group,
      start,
      count,
      mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    };
  });

  return (
    <section className="radar-chart" aria-labelledby={`radar-title-${player.id}`}>
      <div className="chart-panel__heading">
        <div>
          <p className="roster-kicker">Capacity atlas · 0–100</p>
          <h3 id={`radar-title-${player.id}`}>Twenty-seven dimensions, one profile</h3>
        </div>
        <div className="radar-key" aria-label="Radar mark legend">
          <span><i className="radar-key__line" aria-hidden="true" />Measured mean</span>
          <span><i className="radar-key__band" aria-hidden="true" />± one sigma</span>
          <span><i className="radar-key__reference" aria-hidden="true" />Population mean</span>
        </div>
      </div>

      <div className="radar-chart__frame">
        <svg
          className="radar-chart__svg"
          viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
          role="img"
          aria-labelledby={`radar-svg-title-${player.id} radar-svg-desc-${player.id}`}
        >
          <title id={`radar-svg-title-${player.id}`}>{player.name} capacity radar</title>
          <desc id={`radar-svg-desc-${player.id}`}>
            Twenty-seven capacity means on a zero to one hundred scale. The translucent outer ring shows plus or minus one standard deviation. Heavy radial rules mark the seven capacity groups.
          </desc>

          <g className="radar-grid" aria-hidden="true">
            {[25, 50, 75, 100].map((level) => (
              <polygon
                key={level}
                points={pointList(data.map((_, index) => polarPoint(index, data.length, level)))}
                className={`radar-grid__ring${level === 50 ? " radar-grid__ring--reference" : ""}`}
              />
            ))}
            {data.map((_, index) => (
              <line
                key={data[index].key}
                x1={CENTER}
                y1={CENTER}
                x2={radialPoint(index, data.length, PLOT_RADIUS).x}
                y2={radialPoint(index, data.length, PLOT_RADIUS).y}
                className="radar-grid__spoke"
              />
            ))}
            {groups.map(({ group, start }) => {
              const end = radialPoint(start - 0.5, data.length, PLOT_RADIUS + 10);
              return (
                <line
                  key={group}
                  x1={CENTER}
                  y1={CENTER}
                  x2={end.x}
                  y2={end.y}
                  className={`radar-grid__boundary radar-group--${group}`}
                />
              );
            })}
          </g>

          <g className="radar-group-arcs" aria-hidden="true">
            {groups.map(({ group, start, count }) => (
              <path
                key={group}
                d={groupArcPath(start, count, data.length)}
                className={`radar-group-arc radar-group--${group}`}
              />
            ))}
          </g>

          <path
            className="radar-uncertainty"
            d={bandPath(outerPoints, innerPoints)}
            fillRule="evenodd"
          />

          <g className="radar-facets" aria-hidden="true">
            {meanPoints.map((point, index) => {
              const next = meanPoints[(index + 1) % meanPoints.length];
              return (
                <polygon
                  key={data[index].key}
                  points={`${CENTER},${CENTER} ${point.x},${point.y} ${next.x},${next.y}`}
                  className={`radar-facet radar-facet--${index % 2 === 0 ? "light" : "dark"} radar-group--${data[index].group}`}
                />
              );
            })}
          </g>

          <polygon className="radar-mean-outline" points={pointList(meanPoints)} />
          {meanPoints.map((point, index) => (
            <circle
              key={data[index].key}
              cx={point.x}
              cy={point.y}
              r="2.45"
              className={`radar-value-dot radar-group--${data[index].group}`}
            />
          ))}

          <g className="radar-labels">
            {data.map((datum, index) => {
              const point = radialPoint(index, data.length, LABEL_RADIUS);
              const anchor = point.x < CENTER - 12 ? "end" : point.x > CENTER + 12 ? "start" : "middle";
              return (
                <g key={datum.key} className="radar-label" tabIndex={0} role="img" aria-label={`${CAPACITY_LABELS[datum.key]}, ${datum.mu.toFixed(1)}, plus or minus ${datum.sigma.toFixed(1)}`}>
                  <title>{CAPACITY_LABELS[datum.key]} · μ {datum.mu.toFixed(1)} · σ {datum.sigma.toFixed(1)}</title>
                  <circle cx={point.x} cy={point.y} r="3" className={`radar-label__dot radar-group--${datum.group}`} />
                  <text x={point.x} y={point.y + (point.y < CENTER ? -7 : 13)} textAnchor={anchor}>
                    {SHORT_LABELS[datum.key]}
                  </text>
                </g>
              );
            })}
          </g>

          <g className="radar-center-mark" aria-hidden="true">
            <circle cx={CENTER} cy={CENTER} r="29" />
            <text x={CENTER} y={CENTER - 2}>μ</text>
            <text x={CENTER} y={CENTER + 13}>profile</text>
          </g>
        </svg>
      </div>

      <div className="radar-group-legend" aria-label="Capacity group averages">
        {groups.map(({ group, mean }) => (
          <div key={group} className="radar-group-legend__item">
            <i className={`radar-group-legend__swatch radar-group--${group}`} aria-hidden="true" />
            <span>{GROUP_LABELS[group]}</span>
            <strong>{mean.toFixed(1)}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
