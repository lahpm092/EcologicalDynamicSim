import "../styles/analysis.css";

type DistBarTone = "terracotta" | "petrol" | "gold" | "indigo" | "risk";

interface DistBarProps {
  label: string;
  value: number;
  max?: number;
  ci?: { low: number; high: number };
  tone?: DistBarTone;
  detail?: string;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export function DistBar({
  label,
  value,
  max = 1,
  ci,
  tone = "terracotta",
  detail,
}: DistBarProps) {
  const safeMax = max > 0 ? max : 1;
  const width = clamp((value / safeMax) * 100, 0, 100);
  const ciLow = ci ? clamp((ci.low / safeMax) * 100, 0, 100) : 0;
  const ciHigh = ci ? clamp((ci.high / safeMax) * 100, 0, 100) : 0;
  const valueLabel = `${(value * 100).toFixed(1)}%`;

  return (
    <div className="dist-bar">
      <div className="dist-bar__heading">
        <span>{label}</span>
        <strong>{valueLabel}</strong>
      </div>
      <div
        className="dist-bar__track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={value}
        aria-valuetext={`${valueLabel}${detail ? `, ${detail}` : ""}`}
      >
        <span className={`dist-bar__fill dist-bar__fill--${tone}`} style={{ width: `${width}%` }} />
        {ci ? (
          <span
            className="dist-bar__ci"
            style={{ left: `${ciLow}%`, width: `${Math.max(ciHigh - ciLow, 0.6)}%` }}
            aria-hidden="true"
          >
            <span className="dist-bar__cap dist-bar__cap--low" />
            <span className="dist-bar__cap dist-bar__cap--high" />
          </span>
        ) : null}
      </div>
      {detail ? <span className="dist-bar__detail">{detail}</span> : null}
    </div>
  );
}
