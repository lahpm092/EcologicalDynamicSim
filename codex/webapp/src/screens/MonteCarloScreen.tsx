import { useEffect, useState } from "react";
import { DistBar } from "../components/DistBar";
import { Tornado } from "../components/Tornado";
import type { Bottleneck, ConditionResult, MonteCarloConfig, MonteCarloResult, Stage } from "../contract/types";
import { dataSource, type DataSource } from "../data/source";
import "../styles/analysis.css";

interface MonteCarloScreenProps {
  source?: DataSource;
}

interface MonteCarloData {
  config: MonteCarloConfig;
  result: MonteCarloResult;
  bottleneck: Bottleneck;
}

const STAGES: { key: Stage; label: string }[] = [
  { key: "perceive", label: "Perceive" },
  { key: "select", label: "Select" },
  { key: "realize", label: "Realize" },
];

const humanize = (value: string) => value.replaceAll("_", " ");

function FatigueLine({ condition, maximum }: { condition: ConditionResult; maximum: number }) {
  const width = 228;
  const height = 58;
  const points = condition.fatigue.trajectory.map((value, index, values) => {
    const x = values.length === 1 ? 0 : (index / (values.length - 1)) * width;
    const y = height - (value / Math.max(maximum, 0.01)) * (height - 8) - 4;
    return `${x},${y}`;
  }).join(" ");

  return (
    <div className="fatigue-line">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${condition.label} fatigue trajectory, ending at ${condition.fatigue.trajectory[condition.fatigue.trajectory.length - 1]?.toFixed(2) ?? "0"}`}>
        <defs>
          <linearGradient id={`fatigue-${condition.label.replaceAll(/[^a-zA-Z0-9]/g, "-")}`} x1="0" x2="1">
            <stop offset="0" stopColor="var(--gold)" />
            <stop offset="1" stopColor="var(--terracotta)" />
          </linearGradient>
        </defs>
        <path className="fatigue-line__grid" d={`M0 ${height - 5}H${width} M0 ${height / 2}H${width}`} />
        <polygon className="fatigue-line__area" points={`0,${height} ${points} ${width},${height}`} />
        <polyline className="fatigue-line__stroke" style={{ stroke: `url(#fatigue-${condition.label.replaceAll(/[^a-zA-Z0-9]/g, "-")})` }} points={points} />
        {condition.fatigue.trajectory.map((value, index, values) => {
          const x = values.length === 1 ? 0 : (index / (values.length - 1)) * width;
          const y = height - (value / Math.max(maximum, 0.01)) * (height - 8) - 4;
          return <circle key={`${condition.label}-${index}`} className="fatigue-line__point" cx={x} cy={y} r="2.3" />;
        })}
      </svg>
      <span><b>{condition.fatigue.mean_end_load.toFixed(2)}</b> end load</span>
    </div>
  );
}

export function MonteCarloScreen({ source = dataSource }: MonteCarloScreenProps) {
  const [data, setData] = useState<MonteCarloData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([source.loadMonteCarloConfig(), source.loadMonteCarlo(), source.loadBottleneck()])
      .then(([config, result, bottleneck]) => {
        if (active) setData({ config, result, bottleneck });
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => { active = false; };
  }, [source]);

  if (error) {
    return <div className="analysis-state analysis-state--error" role="alert"><strong>Monte Carlo atlas unavailable.</strong><span>{error}</span></div>;
  }

  if (!data) {
    return <div className="analysis-state" role="status"><span className="analysis-state__facet" aria-hidden="true" /><span>Assembling trial distributions…</span></div>;
  }

  const { config, result, bottleneck } = data;
  const fatigueMaximum = Math.max(...result.per_condition.flatMap((condition) => condition.fatigue.trajectory), 1);
  const severity = bottleneck.severity ?? bottleneck.stage_attribution[bottleneck.primary_stage];

  return (
    <article className="analysis-screen mc-screen">
      <header className="analysis-hero">
        <div>
          <span className="analysis-eyebrow">Probability atlas · {result.scenario_id}</span>
          <h2>Monte Carlo field study</h2>
          <p>Read the constraint landscape, isolate the dominant gate, then design the intervention.</p>
        </div>
        <div className="analysis-hero__seal" aria-label={`${result.n_trials.toLocaleString()} trials`}>
          <strong>{(result.n_trials / 1000).toFixed(0)}k</strong>
          <span>simulated<br />trials</span>
        </div>
      </header>

      <section className="run-ribbon" aria-label="Run configuration">
        <div><span>Trials</span><strong>{config.n_trials.toLocaleString()}</strong></div>
        <div><span>Seed</span><strong>{config.seed}</strong></div>
        <div><span>Sampling</span><strong>{config.sample_capacities ? "Capacity μ ± σ" : "Fixed capacity μ"}</strong></div>
        <div><span>Conditions</span><strong>{config.constraint_grid.length}</strong></div>
        <span className="run-ribbon__verified">◇ fixture matched</span>
      </section>

      <section className="analysis-panel condition-panel" aria-labelledby="condition-title">
        <div className="analysis-section-heading">
          <div>
            <span className="analysis-kicker">Constraint comparison</span>
            <h3 id="condition-title">Where progression survives</h3>
          </div>
          <div className="chart-key" aria-label="Chart legend">
            <span><i className="chart-key__rate" /> realized</span>
            <span><i className="chart-key__whisker" /> 95% CI</span>
          </div>
        </div>

        <div className="condition-grid">
          {result.per_condition.map((condition, index) => (
            <article className="condition-card" key={condition.label} style={{ animationDelay: `${index * 60}ms` }}>
              <header>
                <span className="condition-card__index">0{index + 1}</span>
                <div>
                  <h4>{condition.label}</h4>
                  <p>{condition.constraints.numeric_relation ?? "variable"} · {Math.round((condition.constraints.press_intensity ?? 0) * 100)}% press · {condition.constraints.pitch_length ?? "—"}m</p>
                </div>
              </header>
              <div className="condition-card__metrics">
                <DistBar
                  label="Realized rate"
                  value={condition.realized_rate}
                  ci={{ low: condition.ci95.realized_rate_lo, high: condition.ci95.realized_rate_hi }}
                  detail={`95% CI ${(condition.ci95.realized_rate_lo * 100).toFixed(1)}–${(condition.ci95.realized_rate_hi * 100).toFixed(1)}%`}
                />
                <DistBar label="Progression odds" value={condition.progression_odds} tone="petrol" />
                <DistBar label="Turnover risk" value={condition.turnover_risk} tone="risk" />
                <DistBar label="Tissue flags" value={condition.tissue_flag_rate} tone="gold" detail={condition.tissue_flag_rate > 0 ? "monitor load exposure" : "no flags detected"} />
              </div>
              <div className="condition-card__fatigue">
                <span>Fatigue trajectory</span>
                <FatigueLine condition={condition} maximum={fatigueMaximum} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="bottleneck-layout" aria-labelledby="bottleneck-title">
        <article className="analysis-panel bottleneck-diagnosis">
          <span className="analysis-kicker">Bottleneck diagnosis · {bottleneck.condition_label}</span>
          <h3 id="bottleneck-title">{humanize(bottleneck.label)}</h3>
          <p className="bottleneck-diagnosis__lede">
            The <strong>{bottleneck.primary_stage}</strong> gate carries the failure load. A +1σ shift in <strong>{humanize(bottleneck.primary_capacity)}</strong> creates the largest modeled release.
          </p>

          <div className="bottleneck-signals">
            <div>
              <span>Primary stage</span>
              <strong>{bottleneck.primary_stage}</strong>
            </div>
            <div>
              <span>Primary capacity</span>
              <strong>{humanize(bottleneck.primary_capacity)}</strong>
            </div>
            <div>
              <span>Severity</span>
              <strong>{Math.round(severity * 100)}%</strong>
            </div>
          </div>

          <div className="stage-attribution">
            <div className="stage-attribution__heading">
              <span>Failure-stage attribution</span>
              <span>share of failed trials</span>
            </div>
            <div className="stage-attribution__bar" aria-label="Failure-stage attribution">
              {STAGES.map(({ key, label }) => (
                <span
                  key={key}
                  className={`stage-attribution__segment stage-attribution__segment--${key}`}
                  style={{ width: `${bottleneck.stage_attribution[key] * 100}%` }}
                  title={`${label}: ${(bottleneck.stage_attribution[key] * 100).toFixed(1)}%`}
                />
              ))}
            </div>
            <div className="stage-attribution__legend">
              {STAGES.map(({ key, label }) => (
                <span key={key}><i className={`stage-dot stage-dot--${key}`} />{label}<b>{(bottleneck.stage_attribution[key] * 100).toFixed(1)}%</b></span>
              ))}
            </div>
          </div>
        </article>

        <article className="analysis-panel sensitivity-panel">
          <div className="analysis-section-heading analysis-section-heading--compact">
            <div>
              <span className="analysis-kicker">Sensitivity scan</span>
              <h3>Which capacity moves the outcome?</h3>
            </div>
          </div>
          <Tornado items={bottleneck.capacity_sensitivity} primaryCapacity={bottleneck.primary_capacity} />
        </article>
      </section>
    </article>
  );
}
