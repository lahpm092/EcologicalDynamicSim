import { useEffect, useState } from "react";
import { RadarChart } from "../components/RadarChart";
import { SynergyGraph } from "../components/SynergyGraph";
import { CAPACITY_GROUPS, type CapacityGroup, type CapacityKey, type PlayerVector, type Roster } from "../contract/types";
import { dataSource } from "../data/source";
import { useStore } from "../state/store";
import "../styles/roster.css";

const GROUP_ORDER: readonly CapacityGroup[] = [
  "perception",
  "decision",
  "locomotor",
  "neuromuscular",
  "technical",
  "physiology",
  "resilience",
] as const;

function formatLabel(value: string): string {
  return value.replaceAll("_", " ");
}

function averageCapacity(player: PlayerVector): number {
  const values = GROUP_ORDER.flatMap((group) => CAPACITY_GROUPS[group].map((key) => player.capacities[key].mu));
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function strongestCapacity(player: PlayerVector): { key: CapacityKey; mu: number } {
  return GROUP_ORDER
    .flatMap((group) => CAPACITY_GROUPS[group])
    .map((key) => ({ key, mu: player.capacities[key].mu }))
    .sort((left, right) => right.mu - left.mu)[0];
}

function leadingGroup(player: PlayerVector): { group: CapacityGroup; mean: number } {
  return GROUP_ORDER.map((group) => {
    const values = CAPACITY_GROUPS[group].map((key) => player.capacities[key].mu);
    return { group, mean: values.reduce((sum, value) => sum + value, 0) / values.length };
  }).sort((left, right) => right.mean - left.mean)[0];
}

function uncertaintyPeak(player: PlayerVector): { key: CapacityKey; sigma: number } {
  return GROUP_ORDER
    .flatMap((group) => CAPACITY_GROUPS[group])
    .map((key) => ({ key, sigma: player.capacities[key].sigma }))
    .sort((left, right) => right.sigma - left.sigma)[0];
}

export function RosterScreen() {
  const [roster, setRoster] = useState<Roster | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const selectedPlayerId = useStore((state) => state.selectedPlayerId);
  const selectPlayer = useStore((state) => state.selectPlayer);

  useEffect(() => {
    let isCurrent = true;
    setLoadError(null);
    dataSource.loadRoster()
      .then((loadedRoster) => {
        if (isCurrent) setRoster(loadedRoster);
      })
      .catch((reason: unknown) => {
        if (!isCurrent) return;
        setLoadError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      isCurrent = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (!roster || roster.players.length === 0) return;
    const selectionExists = roster.players.some((player) => player.id === selectedPlayerId);
    if (!selectionExists) selectPlayer(roster.players[0].id);
  }, [roster, selectPlayer, selectedPlayerId]);

  if (loadError) {
    return (
      <section className="roster-screen roster-screen--state" aria-labelledby="roster-error-title">
        <div className="roster-state-card" role="alert">
          <span className="roster-state-card__mark" aria-hidden="true">!</span>
          <p className="roster-kicker">Atlas source unavailable</p>
          <h2 id="roster-error-title">The roster fixture could not be opened.</h2>
          <p>{loadError}</p>
          <button type="button" onClick={() => setReloadKey((value) => value + 1)}>Try loading again</button>
        </div>
      </section>
    );
  }

  if (!roster) {
    return (
      <section className="roster-screen roster-screen--state" aria-label="Loading roster">
        <div className="roster-loading" aria-live="polite">
          <span className="roster-loading__gem" aria-hidden="true" />
          <div>
            <p className="roster-kicker">Opening the player atlas</p>
            <p>Plotting capacity vectors and cooperative links…</p>
          </div>
        </div>
      </section>
    );
  }

  const selectedPlayer = roster.players.find((player) => player.id === selectedPlayerId) ?? roster.players[0];
  const topCapacity = strongestCapacity(selectedPlayer);
  const topGroup = leadingGroup(selectedPlayer);
  const uncertainty = uncertaintyPeak(selectedPlayer);

  return (
    <section className="roster-screen" aria-labelledby="roster-title">
      <header className="roster-header">
        <div>
          <p className="roster-kicker">Sepia Atlas · Player intelligence</p>
          <h2 id="roster-title">The squad, drawn as capability.</h2>
          <p className="roster-header__intro">
            Read each player as a 27-axis performance landscape—then trace the partnerships that turn individual capacity into a live affordance.
          </p>
        </div>
        <div className="roster-edition" aria-label={`Roster contract version ${roster.version}`}>
          <span>Atlas edition</span>
          <strong>v{roster.version}</strong>
          <small>{roster.players.length} players · seed {roster.seed}</small>
        </div>
      </header>

      <section className="roster-picker" aria-labelledby="roster-picker-title">
        <div className="roster-picker__heading">
          <div>
            <p className="roster-kicker">Squad index</p>
            <h3 id="roster-picker-title">Choose a profile</h3>
          </div>
          <p>Each gem is selectable. Role and archetype travel with every analysis.</p>
        </div>
        <div className="roster-player-grid">
          {roster.players.map((player, index) => {
            const isSelected = player.id === selectedPlayer.id;
            return (
              <button
                key={player.id}
                type="button"
                className={`roster-player-card${isSelected ? " roster-player-card--selected" : ""}`}
                onClick={() => selectPlayer(player.id)}
                aria-pressed={isSelected}
                aria-label={`View ${player.name}, ${player.role}, ${formatLabel(player.archetype)} profile`}
                title={`${player.name} · ${player.role} · ${formatLabel(player.archetype)}`}
              >
                <span className="roster-player-card__index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <span className="roster-player-card__gem" aria-hidden="true"><i /></span>
                <span className="roster-player-card__copy">
                  <strong>{player.name}</strong>
                  <span>{formatLabel(player.archetype)}</span>
                </span>
                <span className="roster-player-card__role">{player.role}</span>
                <span className="roster-player-card__score" aria-label={`Vector average ${averageCapacity(player).toFixed(0)}`}>
                  {averageCapacity(player).toFixed(0)}<small> μ</small>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <article className="player-profile" aria-labelledby={`player-profile-${selectedPlayer.id}`}>
        <div className="player-profile__identity">
          <span className="player-profile__monogram" aria-hidden="true">
            {selectedPlayer.name.split(" ").map((part) => part[0]).join("").slice(0, 2)}
          </span>
          <div>
            <p className="roster-kicker">Selected vector · {selectedPlayer.id}</p>
            <h3 id={`player-profile-${selectedPlayer.id}`}>{selectedPlayer.name}</h3>
            <div className="player-profile__badges">
              <span>{selectedPlayer.role}</span>
              <span>{formatLabel(selectedPlayer.archetype)}</span>
            </div>
          </div>
        </div>
        <dl className="player-profile__signals">
          <div>
            <dt>Vector mean</dt>
            <dd>{averageCapacity(selectedPlayer).toFixed(1)}</dd>
          </div>
          <div>
            <dt>Leading group</dt>
            <dd>{formatLabel(topGroup.group)} <small>{topGroup.mean.toFixed(1)}</small></dd>
          </div>
          <div>
            <dt>Peak capacity</dt>
            <dd>{formatLabel(topCapacity.key)} <small>{topCapacity.mu.toFixed(1)}</small></dd>
          </div>
          <div>
            <dt>Widest σ</dt>
            <dd>{formatLabel(uncertainty.key)} <small>±{uncertainty.sigma.toFixed(1)}</small></dd>
          </div>
        </dl>
      </article>

      <div className="roster-analysis-grid">
        <div className="roster-analysis-panel roster-analysis-panel--radar">
          <RadarChart player={selectedPlayer} />
        </div>
        <div className="roster-analysis-panel roster-analysis-panel--synergy">
          <SynergyGraph
            players={roster.players}
            edges={roster.synergy_graph.edges}
            selectedPlayerId={selectedPlayer.id}
            onSelectPlayer={selectPlayer}
          />
        </div>
      </div>
    </section>
  );
}
