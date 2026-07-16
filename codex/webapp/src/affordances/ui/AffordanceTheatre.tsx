// Affordance Theatre — screen shell. Editorial heading, three-act mode
// switcher, and the active view. Data loads once through the section store.
import { useEffect } from "react";
import { useTheatre, type TheatreMode } from "../state";
import { PlayerCards } from "./PlayerCards";
import { StageView } from "./StageView";
import { StrategyLab } from "./StrategyLab";
import "../../styles/affordances.css";

const MODES: { id: TheatreMode; numeral: string; label: string }[] = [
  { id: "stage", numeral: "I", label: "The stage" },
  { id: "lab", numeral: "II", label: "Strategy lab" },
  { id: "cards", numeral: "III", label: "Player atlas" },
];

export function AffordanceTheatre() {
  const status = useTheatre((s) => s.status);
  const error = useTheatre((s) => s.error);
  const mode = useTheatre((s) => s.mode);
  const setMode = useTheatre((s) => s.setMode);
  const init = useTheatre((s) => s.init);

  useEffect(() => {
    void init();
  }, [init]);

  return (
    <section className="aff-theatre" aria-labelledby="aff-title">
      <header className="screen-heading">
        <p className="eyebrow">Ecological stage</p>
        <h1 id="aff-title">Affordance theatre</h1>
        <p>
          Twelve players as chess pieces on a living pitch — place them, run the play, and watch
          what the field offers each of them.
        </p>
      </header>

      {status === "ready" && (
        <nav className="aff-modes aff-rise" aria-label="Theatre acts">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`aff-mode${mode === m.id ? " is-active" : ""}`}
              aria-current={mode === m.id ? "true" : undefined}
              onClick={() => setMode(m.id)}
            >
              <i aria-hidden="true">{m.numeral}</i>
              <span>{m.label}</span>
            </button>
          ))}
        </nav>
      )}

      {status === "error" ? (
        <div className="panel error-panel" role="alert">
          <div>
            <p className="eyebrow">Stage dark</p>
            <h2>The theatre fixtures could not be opened.</h2>
            <p>{error}</p>
            <button type="button" className="aff-button aff-button--ghost" onClick={() => void init()}>
              Raise the curtain again
            </button>
          </div>
        </div>
      ) : status !== "ready" ? (
        <div className="panel loading-panel" aria-live="polite">
          <div>
            <p className="eyebrow">Setting the stage</p>
            <p>Deriving twelve profiles and the field between them…</p>
          </div>
        </div>
      ) : mode === "stage" ? (
        <StageView />
      ) : mode === "lab" ? (
        <StrategyLab />
      ) : (
        <PlayerCards />
      )}
    </section>
  );
}
