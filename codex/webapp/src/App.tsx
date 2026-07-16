import { useEffect } from "react";
import { LowPolyBackdrop } from "./components/LowPolyBackdrop";
import { ClosedLoopScreen } from "./screens/ClosedLoopScreen";
import { MonteCarloScreen } from "./screens/MonteCarloScreen";
import { PrescriptionScreen } from "./screens/PrescriptionScreen";
import { RosterScreen } from "./screens/RosterScreen";
import { ScenarioStudio } from "./screens/ScenarioStudio";
import { AffordanceTheatre } from "./affordances/ui/AffordanceTheatre";
import { DATA_SOURCE_LABEL } from "./data/source";
import { useStore, type ScreenId } from "./state/store";
import "./styles/layout.css";

const SCREENS = [
  { id: "roster", index: "01", eyebrow: "Human system", label: "Player atlas" },
  { id: "scenario", index: "02", eyebrow: "Representative task", label: "Scenario studio" },
  { id: "montecarlo", index: "03", eyebrow: "Stress test", label: "Monte Carlo" },
  { id: "prescription", index: "04", eyebrow: "Constraint design", label: "CLA prescription" },
  { id: "closedloop", index: "05", eyebrow: "Adaptation proof", label: "Closed loop" },
  { id: "affordances", index: "06", eyebrow: "Ecological stage", label: "Affordance theatre" },
] as const satisfies ReadonlyArray<{
  id: ScreenId;
  index: string;
  eyebrow: string;
  label: string;
}>;

const SCREEN_COMPONENTS: Record<ScreenId, React.ReactNode> = {
  roster: <RosterScreen />,
  scenario: <ScenarioStudio />,
  montecarlo: <MonteCarloScreen />,
  prescription: <PrescriptionScreen />,
  closedloop: <ClosedLoopScreen />,
  affordances: <AffordanceTheatre />,
};

export default function App() {
  const { screen, setScreen, theme, toggleTheme } = useStore();
  const activeScreen = SCREENS.find((item) => item.id === screen) ?? SCREENS[0];

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <div className="app-shell">
      <LowPolyBackdrop />

      <aside className="side-rail">
        <div className="brand-lockup" aria-label="HPX Performance Lab">
          <svg className="brand-mark" viewBox="0 0 52 52" aria-hidden="true">
            <path d="M26 2 48 14v24L26 50 4 38V14Z" />
            <path d="m26 2 5 19 17-7-12 14 12 10-17-7-5 19-5-19-17 7 12-10L4 14l17 7Z" />
          </svg>
          <div>
            <span>HPX</span>
            <strong>Performance Lab</strong>
          </div>
        </div>

        <div className="rail-rule" />
        <p className="rail-kicker">Ecological dynamics</p>
        <p className="rail-intro">From player capacity to representative action—and back again.</p>

        <nav className="screen-nav" aria-label="Simulator views">
          {SCREENS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`screen-nav__item${screen === item.id ? " is-active" : ""}`}
              onClick={() => setScreen(item.id)}
              aria-current={screen === item.id ? "page" : undefined}
            >
              <span className="screen-nav__index">{item.index}</span>
              <span>
                <small>{item.eyebrow}</small>
                <strong>{item.label}</strong>
              </span>
              <span className="screen-nav__arrow" aria-hidden="true">↗</span>
            </button>
          ))}
        </nav>

        <div className="rail-footer">
          <button className="theme-toggle" type="button" onClick={toggleTheme}>
            <span className="theme-toggle__icon" aria-hidden="true">{theme === "dark" ? "☼" : "◐"}</span>
            <span>{theme === "dark" ? "Day parchment" : "Aged parchment"}</span>
            <span className="theme-toggle__state">{theme === "dark" ? "Light" : "Dark"}</span>
          </button>
          <div className="source-stamp">
            <span className="source-stamp__pulse" />
            <span>
              <small>Data provenance</small>
              <strong>{DATA_SOURCE_LABEL}</strong>
            </span>
          </div>
        </div>
      </aside>

      <main className="workspace" id="main-content">
        <header className="workspace-bar">
          <div className="workspace-bar__crumbs">
            <span>HPX atlas</span>
            <span aria-hidden="true">/</span>
            <strong>{activeScreen.label}</strong>
          </div>
          <div className="workspace-bar__meta">
            <span>Model 1.0</span>
            <span className="workspace-bar__live"><i /> Synthetic cohort · live</span>
          </div>
        </header>
        <section className="workspace-canvas" aria-live="polite">
          {SCREEN_COMPONENTS[screen]}
        </section>
      </main>
    </div>
  );
}
