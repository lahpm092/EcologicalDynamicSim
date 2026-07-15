import type { Bottleneck, CapacityKey } from "../contract/types";
import "../styles/analysis.css";

interface TornadoProps {
  items: Bottleneck["capacity_sensitivity"];
  primaryCapacity?: CapacityKey;
  limit?: number;
}

const humanize = (value: string) => value.replaceAll("_", " ");

export function Tornado({ items, primaryCapacity, limit = 8 }: TornadoProps) {
  const visible = items.slice(0, limit);
  const maximum = Math.max(...visible.map((item) => Math.abs(item.delta_rate)), 0.01);
  const rowHeight = 34;
  const chartHeight = Math.max(visible.length * rowHeight + 26, 80);
  const originX = 278;
  const availableWidth = 382;
  const description = visible
    .map((item) => `${humanize(item.capacity)} plus ${(item.delta_rate * 100).toFixed(1)} percentage points`)
    .join(", ");

  return (
    <figure className="tornado">
      <figcaption className="tornado__caption">
        <span>+1σ capacity counterfactual</span>
        <span>uplift in realized rate</span>
      </figcaption>
      <svg
        viewBox={`0 0 720 ${chartHeight}`}
        role="img"
        aria-label={`Capacity sensitivity. ${description}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <line className="tornado__axis" x1={originX} x2={originX} y1="8" y2={chartHeight - 18} />
        {visible.map((item, index) => {
          const y = index * rowHeight + 10;
          const width = Math.max((Math.abs(item.delta_rate) / maximum) * availableWidth, 2);
          const isPrimary = item.capacity === primaryCapacity;
          return (
            <g key={item.capacity} className={isPrimary ? "tornado__row tornado__row--primary" : "tornado__row"}>
              <text className="tornado__label" x={originX - 14} y={y + 16} textAnchor="end">
                {humanize(item.capacity)}
              </text>
              <polygon
                className="tornado__bar-shadow"
                points={`${originX},${y + 3} ${originX + width},${y + 3} ${originX + Math.max(width - 10, 0)},${y + 25} ${originX},${y + 25}`}
              />
              <polygon
                className="tornado__bar"
                points={`${originX},${y} ${originX + width},${y} ${originX + Math.max(width - 10, 0)},${y + 22} ${originX},${y + 22}`}
              />
              <text className="tornado__value" x={Math.min(originX + width + 10, 694)} y={y + 16}>
                +{(item.delta_rate * 100).toFixed(1)} pp
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
