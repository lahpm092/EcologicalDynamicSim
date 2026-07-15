import { useEffect, useState } from "react";
import type { ClosedLoopResult } from "../contract/types";
import { dataSource, type DataSource } from "../data/source";
import "../styles/analysis.css";

interface ClosedLoopScreenProps {
  source?: DataSource;
}

type CyclePhase = "baseline" | "running" | "post";

const humanize = (value: string) => value.replaceAll("_", " ");

export function ClosedLoopScreen({ source = dataSource }: ClosedLoopScreenProps) {
  const [result, setResult] = useState<ClosedLoopResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<CyclePhase>("post");

  useEffect(() => {
    let active = true;
    source.loadClosedLoop()
      .then((closedLoop) => { if (active) setResult(closedLoop); })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => { active = false; };
  }, [source]);

  useEffect(() => {
    if (phase !== "running") return undefined;
    const timer = window.setTimeout(() => setPhase("post"), 1500);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (error) {
    return <div className="analysis-state analysis-state--error" role="alert"><strong>Closed-loop result unavailable.</strong><span>{error}</span></div>;
  }

  if (!result) {
    return <div className="analysis-state" role="status"><span className="analysis-state__facet" aria-hidden="true" /><span>Closing the evidence loop…</span></div>;
  }

  const deltaPoints = result.delta_realized * 100;
  const capacityChanges = Object.entries(result.capacity_change ?? {});
  const isComplete = phase === "post";

  return (
    <article className={`analysis-screen closed-loop-screen closed-loop-screen--${phase}`}>
      <header className="analysis-hero analysis-hero--loop">
        <div>
          <span className="analysis-eyebrow">Learn → adapt → re-sim · {result.condition_label}</span>
          <h2>The loop is the product</h2>
          <p>A capacity shift only counts when the representative scenario releases.</p>
        </div>
        <button
          className="run-cycle-button"
          type="button"
          onClick={() => setPhase("running")}
          disabled={phase === "running"}
          aria-label={phase === "running" ? "Cycle running" : "Run closed-loop cycle again"}
        >
          <span className="run-cycle-button__facet" aria-hidden="true">▶</span>
          <span>{phase === "running" ? "Running cycle" : "Run cycle"}<small>{phase === "running" ? "Re-simulating post state" : "Replay baseline → post"}</small></span>
          <i aria-hidden="true" />
        </button>
      </header>

      <section className="cycle-map" aria-label="Closed-loop cycle">
        <div className="cycle-node cycle-node--active"><span>01</span><strong>Baseline</strong><small>{(result.baseline.realized_rate * 100).toFixed(1)}% realized</small></div>
        <span className="cycle-map__path"><i /></span>
        <div className="cycle-node"><span>02</span><strong>Prescribe</strong><small>{humanize(result.baseline.primary_capacity)}</small></div>
        <span className="cycle-map__path"><i /></span>
        <div className={`cycle-node ${isComplete ? "cycle-node--active" : ""}`}><span>03</span><strong>Re-sim</strong><small>{(result.post.realized_rate * 100).toFixed(1)}% realized</small></div>
      </section>

      <section className="delta-hero" aria-labelledby="delta-title">
        <div className="delta-hero__copy">
          <span className="analysis-kicker">Master metric · realized affordance rate</span>
          <h3 id="delta-title">The intervention released</h3>
          <p>Post-training uplift under the same {result.condition_label} constraint set.</p>
        </div>
        <div className="delta-hero__number" aria-label={`${deltaPoints.toFixed(1)} percentage point increase`}>
          <span>ΔR</span>
          <strong>+{deltaPoints.toFixed(1)}</strong>
          <small>percentage points</small>
        </div>
        <div className="delta-hero__range" aria-hidden="true">
          <span style={{ left: `${result.baseline.realized_rate * 100}%` }}><i />Baseline</span>
          <b style={{ left: `${result.baseline.realized_rate * 100}%`, width: `${Math.max(result.delta_realized * 100, 0.8)}%` }} />
          <span className="delta-hero__range-post" style={{ left: `${result.post.realized_rate * 100}%` }}><i />Post</span>
        </div>
      </section>

      <section className="before-after" aria-label="Baseline and post comparison">
        <article className="state-card state-card--baseline">
          <header><span>Before</span><strong>Baseline state</strong><b>{(result.baseline.realized_rate * 100).toFixed(1)}%</b></header>
          <div className="state-card__bottleneck">
            <small>Bottleneck</small>
            <h3>{humanize(result.baseline.bottleneck_label)}</h3>
          </div>
          <dl>
            <div><dt>Gate</dt><dd>{result.baseline.primary_stage}</dd></div>
            <div><dt>Capacity</dt><dd>{humanize(result.baseline.primary_capacity)}</dd></div>
          </dl>
        </article>

        <div className="before-after__arrow" aria-hidden="true"><span>→</span><small>{deltaPoints.toFixed(1)} pp</small></div>

        <article className="state-card state-card--post">
          <header><span>After</span><strong>Post-adaptation</strong><b>{(result.post.realized_rate * 100).toFixed(1)}%</b></header>
          <div className="state-card__bottleneck">
            <small>Bottleneck</small>
            <h3>{humanize(result.post.bottleneck_label)}</h3>
          </div>
          <dl>
            <div><dt>Gate</dt><dd>{result.post.primary_stage}</dd></div>
            <div><dt>Capacity</dt><dd>{humanize(result.post.primary_capacity)}</dd></div>
          </dl>
          <span className={`resolution-badge ${result.resolved ? "resolution-badge--resolved" : "resolution-badge--persistent"}`}>
            <i aria-hidden="true">{result.resolved ? "✓" : "↻"}</i>
            {result.resolved ? "Bottleneck resolved" : "Improved · bottleneck persists"}
          </span>
        </article>
      </section>

      <section className="analysis-panel capacity-change" aria-labelledby="capacity-change-title">
        <div className="analysis-section-heading analysis-section-heading--compact">
          <div>
            <span className="analysis-kicker">Synthetic post-data</span>
            <h3 id="capacity-change-title">Capacity vector change</h3>
          </div>
          <span className="section-note">μ on 0–100 population scale</span>
        </div>
        {capacityChanges.length > 0 ? (
          <div className="capacity-change__rows">
            {capacityChanges.map(([capacity, change]) => {
              const start = Math.min(change.before_mu, change.after_mu);
              const span = Math.abs(change.after_mu - change.before_mu);
              return (
                <div className="capacity-change__row" key={capacity}>
                  <strong>{humanize(capacity)}</strong>
                  <div className="capacity-change__track" aria-label={`${humanize(capacity)} changed from ${change.before_mu.toFixed(1)} to ${change.after_mu.toFixed(1)}`}>
                    <span className="capacity-change__ticks" aria-hidden="true" />
                    <i className="capacity-change__journey" style={{ left: `${start}%`, width: `${Math.max(span, 1)}%` }} />
                    <b className="capacity-change__point capacity-change__point--before" style={{ left: `${change.before_mu}%` }}><em>{change.before_mu.toFixed(1)}</em></b>
                    <b className="capacity-change__point capacity-change__point--after" style={{ left: `${change.after_mu}%` }}><em>{change.after_mu.toFixed(1)}</em></b>
                  </div>
                  <span>+{(change.after_mu - change.before_mu).toFixed(1)} μ</span>
                </div>
              );
            })}
          </div>
        ) : <p className="capacity-change__empty">No capacity shift was included in this result.</p>}
      </section>

      <p className="sr-only" aria-live="polite">{phase === "running" ? "Closed-loop cycle is running." : "Closed-loop post state is available."}</p>
    </article>
  );
}
