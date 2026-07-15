import { useEffect, useState } from "react";
import { DeviceChip } from "../components/DeviceChip";
import type { Device, DeviceCatalog, DeviceGroup, Prescription } from "../contract/types";
import { dataSource, type DataSource } from "../data/source";
import "../styles/analysis.css";

interface PrescriptionScreenProps {
  source?: DataSource;
}

interface PrescriptionData {
  prescription: Prescription;
  catalog: DeviceCatalog;
}

interface CatalogMatch {
  device: Device;
  group: DeviceGroup;
}

type ConstraintKind = keyof Prescription["constraints"];

const CONSTRAINT_META: { key: ConstraintKind; index: string; eyebrow: string; title: string }[] = [
  { key: "task", index: "01", eyebrow: "Task", title: "Shape the action" },
  { key: "environment", index: "02", eyebrow: "Environment", title: "Preserve the pressure" },
  { key: "individual", index: "03", eyebrow: "Individual", title: "Tune the feedback" },
];

const humanize = (value: string) => value.replaceAll("_", " ");

function findCatalogMatch(catalog: DeviceCatalog, deviceId: string): CatalogMatch | null {
  for (const group of catalog.groups) {
    const device = group.devices.find((candidate) => candidate.id === deviceId);
    if (device) return { device, group };
  }
  return null;
}

export function PrescriptionScreen({ source = dataSource }: PrescriptionScreenProps) {
  const [data, setData] = useState<PrescriptionData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([source.loadPrescription(), source.loadCatalog()])
      .then(([prescription, catalog]) => {
        if (active) setData({ prescription, catalog });
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => { active = false; };
  }, [source]);

  if (error) {
    return <div className="analysis-state analysis-state--error" role="alert"><strong>Prescription atlas unavailable.</strong><span>{error}</span></div>;
  }

  if (!data) {
    return <div className="analysis-state" role="status"><span className="analysis-state__facet" aria-hidden="true" /><span>Composing the constraint-led block…</span></div>;
  }

  const { prescription, catalog } = data;

  return (
    <article className="analysis-screen prescription-screen">
      <header className="analysis-hero analysis-hero--prescription">
        <div>
          <span className="analysis-eyebrow">Constraint-led prescription · {prescription.player_id}</span>
          <h2>From diagnosis to designed emergence</h2>
          <p>Keep the information-action coupling intact while turning the limiting capacity.</p>
        </div>
        <span className="prescription-id">{prescription.id}</span>
      </header>

      <section className="hypothesis-card" aria-labelledby="hypothesis-title">
        <div className="hypothesis-card__mark" aria-hidden="true">H₁</div>
        <div>
          <span className="analysis-kicker">Working hypothesis</span>
          <h3 id="hypothesis-title">{humanize(prescription.hypothesis)}</h3>
          <p>{humanize(prescription.bottleneck_label)}</p>
        </div>
      </section>

      <section className="constraint-section" aria-labelledby="constraints-title">
        <div className="analysis-section-heading">
          <div>
            <span className="analysis-kicker">CLA architecture</span>
            <h3 id="constraints-title">Three levers, one representative problem</h3>
          </div>
          <span className="section-note">Designed as a coupled system</span>
        </div>
        <div className="constraint-columns">
          {CONSTRAINT_META.map(({ key, index, eyebrow, title }) => (
            <article className={`constraint-card constraint-card--${key}`} key={key}>
              <header>
                <span>{index}</span>
                <div><small>{eyebrow} constraint</small><h4>{title}</h4></div>
              </header>
              <ul>
                {prescription.constraints[key].map((constraint) => (
                  <li key={constraint}><span aria-hidden="true">◇</span>{constraint}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="prescription-workbench">
        <article className="analysis-panel device-panel" aria-labelledby="devices-title">
          <div className="analysis-section-heading analysis-section-heading--compact">
            <div>
              <span className="analysis-kicker">Lab instrumentation</span>
              <h3 id="devices-title">Measure the adaptation, not just the drill</h3>
            </div>
          </div>
          <div className="device-stack">
            {prescription.devices.map((selection) => {
              const match = findCatalogMatch(catalog, selection.device_id);
              return match ? (
                <DeviceChip key={selection.device_id} device={match.device} group={match.group} use={selection.use} />
              ) : (
                <div className="device-chip device-chip--missing" key={selection.device_id} role="alert">
                  Catalog reference missing: {selection.device_id}
                </div>
              );
            })}
          </div>
        </article>

        <article className="analysis-panel tests-panel" aria-labelledby="tests-title">
          <div className="analysis-section-heading analysis-section-heading--compact">
            <div>
              <span className="analysis-kicker">Evidence gates</span>
              <h3 id="tests-title">Tests tracked across the block</h3>
            </div>
          </div>
          <ol className="test-list">
            {prescription.tests.map((test, index) => (
              <li key={test}><span>{String(index + 1).padStart(2, "0")}</span><strong>{humanize(test)}</strong></li>
            ))}
          </ol>
        </article>
      </section>

      <section className="adaptation-band" aria-labelledby="adaptation-title">
        <div className="adaptation-band__title">
          <span className="analysis-kicker">Expected adaptation</span>
          <h3 id="adaptation-title">{humanize(prescription.expected_adaptation.capacity)}</h3>
        </div>
        <div className="adaptation-stat adaptation-stat--delta">
          <strong>+{prescription.expected_adaptation.delta_mu.toFixed(0)}</strong>
          <span>capacity μ points</span>
        </div>
        <div className="adaptation-stat">
          <strong>{prescription.expected_adaptation.weeks}</strong>
          <span>week block</span>
        </div>
        <div className="adaptation-stat">
          <strong>{prescription.expected_adaptation.responder_rate !== undefined ? `${Math.round(prescription.expected_adaptation.responder_rate * 100)}%` : "—"}</strong>
          <span>expected responders</span>
        </div>
      </section>

      <section className="transfer-check" aria-labelledby="transfer-title">
        <div className="transfer-check__symbol" aria-hidden="true">↗</div>
        <div>
          <span className="analysis-kicker">Transfer check · non-negotiable</span>
          <h3 id="transfer-title">Return the gain to the game</h3>
          <p>{prescription.transfer_check}</p>
        </div>
        <span className="transfer-check__badge">Re-sim + field verify</span>
      </section>
    </article>
  );
}
