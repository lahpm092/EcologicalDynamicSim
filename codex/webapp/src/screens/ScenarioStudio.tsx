import { useEffect, useMemo, useState } from "react";
import { ColorLegend } from "../components/ColorLegend";
import { FunnelBar } from "../components/FunnelBar";
import { PitchCanvas } from "../components/PitchCanvas";
import type { AffordanceEval, Constraints, LaneColor, Scenario, ScenarioPlayer } from "../contract/types";
import { dataSource } from "../data/source";
import { useStore } from "../state/store";
import "../styles/scenario.css";

const NUMERIC_RELATIONS: Constraints["numeric_relation"][] = ["4v3", "4v4", "3v3", "3v2"];
const TARGET_RULES: Constraints["target_rule"][] = [
  "progress_line",
  "central_lane_only",
  "two_touch",
  "switch_required",
];

function formatLabel(value: string) {
  return value.replaceAll("_", " ");
}

function formatPercent(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

export function ScenarioStudio() {
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [evaluation, setEvaluation] = useState<AffordanceEval | null>(null);
  const [players, setPlayers] = useState<ScenarioPlayer[]>([]);
  const [selectedLaneId, setSelectedLaneId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const constraintOverrides = useStore((state) => state.constraints);
  const setConstraint = useStore((state) => state.setConstraint);

  useEffect(() => {
    let cancelled = false;
    Promise.all([dataSource.loadScenario(), dataSource.loadAffordanceEval()])
      .then(([nextScenario, nextEvaluation]) => {
        if (cancelled) return;
        setScenario(nextScenario);
        setPlayers(nextScenario.players);
        setEvaluation(nextEvaluation);
        setSelectedLaneId(
          nextEvaluation.kpis.best_lane_id
          ?? nextEvaluation.lanes.find((lane) => lane.exists)?.id
          ?? nextEvaluation.lanes[0]?.id
          ?? null,
        );
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "The scenario fixtures could not be loaded.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const selectedLane = evaluation?.lanes.find((lane) => lane.id === selectedLaneId) ?? null;
  const laneCounts = useMemo(() => {
    const counts: Record<LaneColor, number> = { green: 0, yellow: 0, red: 0 };
    evaluation?.lanes.forEach((lane) => {
      counts[lane.color] += 1;
    });
    return counts;
  }, [evaluation]);

  if (error) {
    return (
      <section className="scenario-error" role="alert">
        <span className="scenario-error__mark" aria-hidden="true">!</span>
        <div>
          <h2>Scenario frame unavailable</h2>
          <p>{error}</p>
          <small>Expected: /fixtures/scenario.json and /fixtures/affordance_eval.json</small>
        </div>
      </section>
    );
  }

  if (!scenario || !evaluation) {
    return (
      <section className="scenario-loading" aria-label="Loading Scenario Studio" aria-live="polite">
        <div className="scenario-loading__pitch" />
        <div className="scenario-loading__rail" />
        <span>Plotting the fixture frame…</span>
      </section>
    );
  }

  const constraints: Constraints = { ...scenario.constraints, ...constraintOverrides };
  const workingScenario: Scenario = {
    ...scenario,
    pitch: { length: constraints.pitch_length, width: constraints.pitch_width },
    players,
  };

  const movePlayer = (playerId: string, x: number, y: number) => {
    setPlayers((current) => current.map((player) => (
      player.id === playerId ? { ...player, x, y } : player
    )));
  };

  const resetFrame = () => {
    setPlayers(scenario.players);
    setSelectedLaneId(evaluation.kpis.best_lane_id ?? evaluation.lanes[0]?.id ?? null);
  };

  return (
    <section className="scenario-studio">
      <header className="scenario-hero">
        <div className="scenario-hero__copy">
          <p className="scenario-eyebrow"><span>Field atlas</span> / live 4v3 micro-scenario</p>
          <h2>Scenario <em>Studio</em></h2>
          <p>
            Read the environment before the outcome. Every route is mapped through objective space,
            perception, selection and execution.
          </p>
        </div>
        <div className="scenario-hero__folio" aria-label="Scenario details">
          <span>Frame 01</span>
          <strong>{scenario.name}</strong>
          <small>{scenario.id} · {scenario.pitch.length.toFixed(0)} × {scenario.pitch.width.toFixed(0)} m source</small>
        </div>
      </header>

      <div className="scenario-kpis" aria-label="Frame key performance indicators">
        <article className="scenario-kpi scenario-kpi--hero">
          <span className="scenario-kpi__index">01</span>
          <div>
            <p>Realized affordance rate</p>
            <strong>{formatPercent(evaluation.kpis.realized_affordance_rate)}</strong>
            <small>progressive lane, end to end</small>
          </div>
          <svg viewBox="0 0 92 32" aria-hidden="true"><path d="M2 26 18 21 32 24 47 13 62 17 76 6 90 9" /></svg>
        </article>
        <article className="scenario-kpi">
          <span className="scenario-kpi__index">02</span>
          <div>
            <p>Progression probability</p>
            <strong>{formatPercent(evaluation.kpis.progression_prob)}</strong>
            <small>crosses the {scenario.progression_line.toFixed(0)} m line</small>
          </div>
        </article>
        <article className="scenario-kpi scenario-kpi--risk">
          <span className="scenario-kpi__index">03</span>
          <div>
            <p>Turnover exposure</p>
            <strong>{formatPercent(evaluation.kpis.turnover_risk)}</strong>
            <small>fixture-conditioned risk</small>
          </div>
        </article>
      </div>

      <div className="scenario-workbench">
        <article className="scenario-pitch-panel">
          <div className="scenario-section-head">
            <div>
              <p className="scenario-eyebrow">Spatial frame / meters</p>
              <h3>Affordance field</h3>
            </div>
            <div className="scenario-section-head__actions">
              <span className="scenario-live-badge"><i aria-hidden="true" /> source frame</span>
              <button type="button" className="scenario-quiet-button" onClick={resetFrame}>Reset layout</button>
            </div>
          </div>
          <PitchCanvas
            scenario={workingScenario}
            lanes={evaluation.lanes}
            selectedLaneId={selectedLaneId}
            onSelectLane={setSelectedLaneId}
            onPlayerMove={movePlayer}
          />
          <ColorLegend counts={laneCounts} />
        </article>

        <aside className="scenario-inspector" aria-label="Lane inspector">
          <div className="scenario-section-head scenario-section-head--rail">
            <div>
              <p className="scenario-eyebrow">Option ledger</p>
              <h3>Lane inspector</h3>
            </div>
            <span className="scenario-count">{evaluation.lanes.length.toString().padStart(2, "0")}</span>
          </div>

          <ul className="scenario-lane-list" aria-label="Select an affordance lane">
            {evaluation.lanes.map((lane) => (
              <li key={lane.id}>
                <button
                  className={`scenario-lane-row${lane.id === selectedLaneId ? " scenario-lane-row--selected" : ""}${lane.exists ? "" : " scenario-lane-row--missing"}`}
                  data-color={lane.color}
                  type="button"
                  aria-pressed={lane.id === selectedLaneId}
                  onClick={() => setSelectedLaneId(lane.id)}
                >
                  <span className="scenario-lane-row__state" aria-hidden="true">{lane.exists ? "◆" : "◇"}</span>
                  <span className="scenario-lane-row__id">{lane.id.toUpperCase()}</span>
                  <span className="scenario-lane-row__name">{formatLabel(lane.type)}</span>
                  <strong>{Math.round(lane.S * 100)}</strong>
                </button>
              </li>
            ))}
          </ul>

          {selectedLane && (
            <div className="scenario-lane-detail" aria-live="polite">
              <div className="scenario-lane-detail__title">
                <div>
                  <span>{selectedLane.id.toUpperCase()} / {selectedLane.color}</span>
                  <h4>{formatLabel(selectedLane.type)}</h4>
                </div>
                <span className="scenario-lane-detail__score" data-color={selectedLane.color}>
                  S {selectedLane.S.toFixed(3)}
                </span>
              </div>
              <dl className="scenario-lane-meta">
                <div><dt>Route</dt><dd>{selectedLane.from.toUpperCase()} → {selectedLane.to?.toUpperCase() ?? "space"}</dd></div>
                <div><dt>Difficulty</dt><dd>{formatPercent(selectedLane.difficulty)}</dd></div>
                <div><dt>Relation</dt><dd>{selectedLane.cooperative ? "cooperative" : "individual"}</dd></div>
                <div><dt>Geometry</dt><dd>{selectedLane.exists ? "open" : "closed"}</dd></div>
              </dl>
              <FunnelBar lane={selectedLane} />
            </div>
          )}
        </aside>
      </div>

      <article className="scenario-constraints">
        <div className="scenario-section-head scenario-section-head--constraints">
          <div>
            <p className="scenario-eyebrow">Constraint-led adaptation</p>
            <h3>Shape the problem, not the solution</h3>
          </div>
          <p>Controls update the local design frame. Fixture evaluation stays provenance-locked until the engine source is connected.</p>
        </div>

        <div className="scenario-controls">
          <label className="scenario-control">
            <span><b>Press intensity</b><output>{Math.round(constraints.press_intensity * 100)}%</output></span>
            <input
              id="press-intensity"
              name="press_intensity"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={constraints.press_intensity}
              onChange={(event) => setConstraint("press_intensity", event.currentTarget.valueAsNumber)}
            />
            <small>defender closing speed</small>
          </label>

          <fieldset className="scenario-control scenario-control--pitch">
            <legend>Pitch frame</legend>
            <label>
              <span>Length <output>{constraints.pitch_length.toFixed(0)} m</output></span>
              <input
                id="pitch-length"
                name="pitch_length"
                type="range"
                min="20"
                max="60"
                step="1"
                value={constraints.pitch_length}
                onChange={(event) => setConstraint("pitch_length", event.currentTarget.valueAsNumber)}
              />
            </label>
            <label>
              <span>Width <output>{constraints.pitch_width.toFixed(0)} m</output></span>
              <input
                id="pitch-width"
                name="pitch_width"
                type="range"
                min="20"
                max="68"
                step="1"
                value={constraints.pitch_width}
                onChange={(event) => setConstraint("pitch_width", event.currentTarget.valueAsNumber)}
              />
            </label>
          </fieldset>

          <label className="scenario-control">
            <span><b>Numeric relation</b><output>{constraints.numeric_relation}</output></span>
            <select
              id="numeric-relation"
              name="numeric_relation"
              value={constraints.numeric_relation}
              onChange={(event) => setConstraint("numeric_relation", event.currentTarget.value as Constraints["numeric_relation"])}
            >
              {NUMERIC_RELATIONS.map((relation) => <option key={relation}>{relation}</option>)}
            </select>
            <small>attacker / defender density</small>
          </label>

          <label className="scenario-control">
            <span><b>Target rule</b></span>
            <select
              id="target-rule"
              name="target_rule"
              value={constraints.target_rule}
              onChange={(event) => setConstraint("target_rule", event.currentTarget.value as Constraints["target_rule"])}
            >
              {TARGET_RULES.map((rule) => <option value={rule} key={rule}>{formatLabel(rule)}</option>)}
            </select>
            <small>success condition</small>
          </label>

          <label className="scenario-control">
            <span><b>Pre-load fatigue</b><output>{Math.round(constraints.fatigue_precondition * 100)}%</output></span>
            <input
              id="fatigue-precondition"
              name="fatigue_precondition"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={constraints.fatigue_precondition}
              onChange={(event) => setConstraint("fatigue_precondition", event.currentTarget.valueAsNumber)}
            />
            <small>accumulated load at kickoff</small>
          </label>

          <label className="scenario-control">
            <span><b>Ball speed</b><output>{constraints.ball_speed.toFixed(0)} m/s</output></span>
            <input
              id="ball-speed"
              name="ball_speed"
              type="range"
              min="8"
              max="28"
              step="1"
              value={constraints.ball_speed}
              onChange={(event) => setConstraint("ball_speed", event.currentTarget.valueAsNumber)}
            />
            <small>service velocity</small>
          </label>
        </div>
      </article>
    </section>
  );
}
