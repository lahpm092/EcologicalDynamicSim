// Data-source seam. Screens depend ONLY on this interface, never on the engine.
// FixtureSource (default) reads the frozen golden fixtures from /fixtures (public/).
// HttpSource is a later drop-in that hits the engine's FastAPI — screens don't change.
import type {
  Roster, Scenario, AffordanceEval, MonteCarloConfig, MonteCarloResult,
  Bottleneck, Prescription, ClosedLoopResult, DeviceCatalog,
} from "../contract/types";

export interface DataSource {
  loadCatalog(): Promise<DeviceCatalog>;
  loadRoster(): Promise<Roster>;
  loadScenario(): Promise<Scenario>;
  loadAffordanceEval(): Promise<AffordanceEval>;
  loadMonteCarloConfig(): Promise<MonteCarloConfig>;
  loadMonteCarlo(): Promise<MonteCarloResult>;
  loadBottleneck(): Promise<Bottleneck>;
  loadPrescription(): Promise<Prescription>;
  loadClosedLoop(): Promise<ClosedLoopResult>;
}

async function getJSON<T>(name: string): Promise<T> {
  const res = await fetch(`/fixtures/${name}.json`);
  if (!res.ok) throw new Error(`fixture ${name} failed: ${res.status}`);
  return (await res.json()) as T;
}

export class FixtureSource implements DataSource {
  loadCatalog() { return getJSON<DeviceCatalog>("device_catalog"); }
  loadRoster() { return getJSON<Roster>("roster"); }
  loadScenario() { return getJSON<Scenario>("scenario"); }
  loadAffordanceEval() { return getJSON<AffordanceEval>("affordance_eval"); }
  loadMonteCarloConfig() { return getJSON<MonteCarloConfig>("montecarlo_config"); }
  loadMonteCarlo() { return getJSON<MonteCarloResult>("montecarlo_result"); }
  loadBottleneck() { return getJSON<Bottleneck>("bottleneck"); }
  loadPrescription() { return getJSON<Prescription>("prescription"); }
  loadClosedLoop() { return getJSON<ClosedLoopResult>("closed_loop_result"); }
}

export const dataSource: DataSource = new FixtureSource();
export const DATA_SOURCE_LABEL = "fixtures (contract v1.0.0)";
