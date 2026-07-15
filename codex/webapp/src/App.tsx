import { useEffect, useState } from "react";
import { useStore, type ScreenId } from "./state/store";
import { dataSource, DATA_SOURCE_LABEL } from "./data/source";
import type { Roster } from "./contract/types";

const SCREENS: { id: ScreenId; label: string }[] = [
  { id: "roster", label: "Roster / Vectors" },
  { id: "scenario", label: "Scenario Studio" },
  { id: "montecarlo", label: "Monte Carlo" },
  { id: "prescription", label: "Prescription" },
  { id: "closedloop", label: "Closed Loop" },
];

// Placeholder screen — proves the data layer + contract types work end to end.
// Codex replaces each screen per codex/PLAN_CODEX.md (W1..W5).
function Placeholder({ screen }: { screen: ScreenId }) {
  const [roster, setRoster] = useState<Roster | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { dataSource.loadRoster().then(setRoster).catch((e) => setErr(String(e))); }, []);

  return (
    <div>
      <h2 style={{ marginTop: 0 }}>{SCREENS.find((s) => s.id === screen)?.label}</h2>
      <p style={{ color: "var(--muted)" }}>
        Scaffold ready. Build this screen per <code>codex/PLAN_CODEX.md</code>. Data comes from the
        frozen contract fixtures via <code>dataSource</code>.
      </p>
      {err && <div className="panel" style={{ color: "var(--defense)" }}>Failed to load fixtures: {err}</div>}
      {roster && (
        <div className="panel">
          <div style={{ color: "var(--muted)", fontSize: 12, marginBottom: 8 }}>
            roster.json · v{roster.version} · {roster.players.length} players · {roster.synergy_graph.edges.length} synergy edges
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 8 }}>
            {roster.players.map((p) => (
              <div key={p.id} className="tile" style={{ padding: 12 }}>
                <div style={{ fontWeight: 600 }}>{p.name}</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>{p.role} · {p.archetype}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const { screen, setScreen, theme, toggleTheme } = useStore();
  useEffect(() => { document.documentElement.setAttribute("data-theme", theme); }, [theme]);

  return (
    <div className="app">
      <nav className="nav">
        <h1>HPX · EcoDyn Sim</h1>
        {SCREENS.map((s) => (
          <button key={s.id} className={screen === s.id ? "active" : ""} onClick={() => setScreen(s.id)}>
            {s.label}
          </button>
        ))}
        <div className="spacer" />
        <button onClick={toggleTheme}>{theme === "dark" ? "☀ Light" : "☾ Dark"}</button>
        <div className="badge">source: {DATA_SOURCE_LABEL}</div>
      </nav>
      <main className="content">
        <Placeholder screen={screen} />
      </main>
    </div>
  );
}
