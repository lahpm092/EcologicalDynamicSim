import type { LaneColor } from "../contract/types";

const LEGEND_ITEMS: ReadonlyArray<{
  color: LaneColor;
  icon: string;
  label: string;
  range: string;
}> = [
  { color: "green", icon: "◆", label: "Live", range: "S ≥ 0.60" },
  { color: "yellow", icon: "◈", label: "Contested", range: "0.30–0.59" },
  { color: "red", icon: "◇", label: "Shut", range: "S < 0.30" },
] as const;

interface ColorLegendProps {
  counts?: Partial<Record<LaneColor, number>>;
  compact?: boolean;
}

export function ColorLegend({ counts, compact = false }: ColorLegendProps) {
  return (
    <section
      className={`scenario-legend${compact ? " scenario-legend--compact" : ""}`}
      aria-label="Affordance lane states"
    >
      {!compact && (
        <div className="scenario-legend__heading">
          <span>Lane state</span>
          <span className="scenario-legend__formula">S = exists × perceive × realize</span>
        </div>
      )}
      <ul className="scenario-legend__list">
        {LEGEND_ITEMS.map((item) => (
          <li className="scenario-legend__item" data-color={item.color} key={item.color}>
            <span className="scenario-legend__icon" aria-hidden="true">{item.icon}</span>
            <span className="scenario-legend__copy">
              <strong>{item.label}</strong>
              <span>{item.range}</span>
            </span>
            {counts?.[item.color] !== undefined && (
              <span className="scenario-legend__count" aria-label={`${counts[item.color]} lanes`}>
                {counts[item.color]}
              </span>
            )}
          </li>
        ))}
      </ul>
      {!compact && <p className="scenario-legend__note">Dashed lanes are geometrically unavailable.</p>}
    </section>
  );
}
