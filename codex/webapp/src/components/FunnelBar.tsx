import type { Lane } from "../contract/types";

interface FunnelBarProps {
  lane: Lane;
}

function asPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

export function FunnelBar({ lane }: FunnelBarProps) {
  const stages = [
    { id: "exists", eyebrow: "01 · gate", label: "Exists", value: lane.exists ? 1 : 0 },
    { id: "perceive", eyebrow: "02 · sense", label: "Perceived", value: lane.p_perc },
    { id: "select", eyebrow: "03 · choose", label: "Selected", value: lane.p_sel },
    { id: "realize", eyebrow: "04 · act", label: "Realized", value: lane.p_real },
    { id: "score", eyebrow: "05 · option", label: "Lane score", value: lane.S },
  ] as const;

  return (
    <section className="funnel" aria-label={`Affordance funnel for ${lane.type.replaceAll("_", " ")}`}>
      <ol className="funnel__stages">
        {stages.map((stage) => (
          <li
            className={`funnel__stage${stage.id === "score" ? " funnel__stage--score" : ""}`}
            data-color={stage.id === "score" ? lane.color : undefined}
            key={stage.id}
          >
            <span className="funnel__eyebrow">{stage.eyebrow}</span>
            <span className="funnel__value">{asPercent(stage.value)}</span>
            <span className="funnel__label">{stage.label}</span>
            <progress value={stage.value} max={1} aria-label={`${stage.label}: ${asPercent(stage.value)}`} />
          </li>
        ))}
      </ol>
      <p className="funnel__footnote">
        Selection competes across all perceived options; the lane state uses realizability <strong>S</strong>, not selection share.
      </p>
    </section>
  );
}
