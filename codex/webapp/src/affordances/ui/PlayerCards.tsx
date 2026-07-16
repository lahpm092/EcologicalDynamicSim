// Mode III — Player atlas. Twelve crested cards; each opens a dossier with
// campaign signatures, weaknesses, prescribed constraints, and captured clips.
import { useEffect, useMemo, useRef } from "react";
import { DeviceChip } from "../../components/DeviceChip";
import type { Device, DeviceGroup } from "../../contract/types";
import { humanize, LANE_WORDS, useTheatre, type PlayerPlan } from "../state";
import {
  AFFORDANCES,
  ATTRIBUTE_LABELS,
  laneColor,
  type AttributeKey,
  type ClipRef,
  type PlayerCampaignSummary,
  type PlayerProfile,
  type PlayRecord,
} from "../types";
import { pieceGlyph, PlayerCrest } from "./PlayerCrest";
import { ReplayViewer } from "./ReplayViewer";

const ATTR_ORDER: { key: AttributeKey; abbr: string }[] = [
  { key: "perception", abbr: "PER" },
  { key: "decision", abbr: "DEC" },
  { key: "locomotor", abbr: "LOC" },
  { key: "neuromuscular", abbr: "NEU" },
  { key: "technical", abbr: "TEC" },
  { key: "physiology", abbr: "PHY" },
  { key: "resilience", abbr: "RES" },
];

interface DeviceEntry {
  device: Device;
  group: DeviceGroup;
}

export function PlayerCards() {
  const profiles = useTheatre((s) => s.profiles);
  const profilesById = useTheatre((s) => s.profilesById);
  const plans = useTheatre((s) => s.plans);
  const catalog = useTheatre((s) => s.catalog);
  const report = useTheatre((s) => s.report);
  const selectedCardId = useTheatre((s) => s.selectedCardId);
  const selectCard = useTheatre((s) => s.selectCard);
  const setMode = useTheatre((s) => s.setMode);

  const deviceIndex = useMemo(() => {
    const index = new Map<string, DeviceEntry>();
    catalog?.groups.forEach((group) =>
      group.devices.forEach((device) => index.set(device.id, { device, group })),
    );
    return index;
  }, [catalog]);

  if (!profiles || !profilesById) return null;

  const selected = selectedCardId ? profilesById.get(selectedCardId) : undefined;
  if (selected) {
    return (
      <PlayerDetail
        profile={selected}
        summary={report?.players[selected.id]}
        plan={plans?.find((p) => p.player_id === selected.id)}
        deviceIndex={deviceIndex}
        surname={(id) => (id === null ? "space" : profilesById.get(id)?.surname ?? id)}
        onBack={() => selectCard(null)}
        onOpenLab={() => setMode("lab")}
      />
    );
  }

  return (
    <div className="aff-cards-grid">
      {profiles.map((profile, i) => {
        const summary = report?.players[profile.id];
        return (
          <button
            key={profile.id}
            type="button"
            className="panel aff-card aff-rise"
            style={{ animationDelay: `${Math.min(i * 45, 500)}ms` }}
            onClick={() => selectCard(profile.id)}
          >
            <span className="aff-card__watermark" aria-hidden="true">
              {pieceGlyph(profile.piece)}
            </span>
            <span className="aff-card__head">
              <PlayerCrest profile={profile} size={64} />
              <span>
                <strong>{profile.name}</strong>
                <em>{profile.epithet}</em>
              </span>
            </span>
            <span className="aff-chips">
              <span className="aff-chip aff-chip--role">{profile.role}</span>
              <span className="aff-chip">{humanize(profile.archetype)}</span>
            </span>
            <span className="aff-attrs">
              {ATTR_ORDER.map(({ key, abbr }) => {
                const value = profile.attributes[key];
                return (
                  <span key={key} className="aff-attr" title={ATTRIBUTE_LABELS[key]}>
                    <small>{abbr}</small>
                    <span className="aff-microbar aff-microbar--gold">
                      <i style={{ width: `${Math.round(value)}%` }} />
                    </span>
                    <b>{Math.round(value)}</b>
                  </span>
                );
              })}
            </span>
            {summary && (
              <span className="aff-card__form">
                plays {summary.plays} · form {summary.meanScore.toFixed(2)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- */

interface PlayerDetailProps {
  profile: PlayerProfile;
  summary: PlayerCampaignSummary | undefined;
  plan: PlayerPlan | undefined;
  deviceIndex: Map<string, DeviceEntry>;
  surname: (id: string | null) => string;
  onBack: () => void;
  onOpenLab: () => void;
}

function PlayerDetail({
  profile,
  summary,
  plan,
  deviceIndex,
  surname,
  onBack,
  onOpenLab,
}: PlayerDetailProps) {
  const records = useTheatre((s) => s.records);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const signatureClip = summary?.clips.find((c) => c.kind === "signature");
  const weaknessClip = summary?.clips.find((c) => c.kind === "weakness");
  const prescriptions = plan?.prescriptions.slice(0, 2) ?? [];

  // The grid may be scrolled deep when a card opens — start the dossier at its top.
  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
  }, [profile.id]);

  return (
    <div className="aff-detail" ref={rootRef}>
      <button type="button" className="aff-button aff-button--text aff-detail__back" onClick={onBack}>
        ← All players
      </button>

      <header className="panel aff-detail__header aff-rise">
        <div className="aff-detail__identity">
          <PlayerCrest profile={profile} size={96} />
          <div>
            <h2>{profile.name}</h2>
            <p className="aff-detail__epithet">{profile.epithet}</p>
            <div className="aff-chips">
              <span className="aff-chip aff-chip--role">{profile.role}</span>
              <span className="aff-chip">{humanize(profile.archetype)}</span>
              <span className="aff-chip">
                <i aria-hidden="true">{pieceGlyph(profile.piece)}</i> {profile.piece}
              </span>
            </div>
          </div>
        </div>
        <dl className="aff-detail__stats">
          {summary ? (
            <>
              <div>
                <dt>Plays</dt>
                <dd>{summary.plays}</dd>
              </div>
              <div>
                <dt>Form</dt>
                <dd>{summary.meanScore.toFixed(2)}</dd>
              </div>
              <div>
                <dt>Ideal post</dt>
                <dd>
                  x {summary.ideal.mean.x.toFixed(1)} · y {summary.ideal.mean.y.toFixed(1)} m
                  <small>spread ±{summary.ideal.spread.toFixed(1)} m</small>
                </dd>
              </div>
            </>
          ) : (
            <div className="aff-detail__nostats">
              <dt>Campaign</dt>
              <dd>
                not yet surveyed
                <small>run strategy identification</small>
              </dd>
            </div>
          )}
        </dl>
      </header>

      <div className="aff-detail__columns">
        <section className="panel aff-detail__panel aff-rise" style={{ animationDelay: "60ms" }}>
          <p className="eyebrow">Signature affordances</p>
          <h3>What this player offers</h3>
          {summary && summary.signature.length > 0 ? (
            <ol className="aff-sig-list">
              {summary.signature.map((pair, i) => {
                const color = laneColor(pair.meanS);
                return (
                  <li key={`${pair.type}-${pair.to ?? "solo"}`} className="aff-sig">
                    <span className="aff-sig__rank">{String(i + 1).padStart(2, "0")}</span>
                    <span className="aff-sig__copy">
                      <strong>{AFFORDANCES[pair.type].label}</strong>
                      {pair.to && <span>⟶ {surname(pair.to)}</span>}
                    </span>
                    <b className="aff-sig__count">
                      {pair.realized}/{pair.attempts}
                    </b>
                    <span className="aff-sig__bar">
                      <span className="aff-lane-chip" data-color={color}>
                        <i aria-hidden="true" />
                        {LANE_WORDS[color]}
                      </span>
                      <span className="aff-sbar" data-color={color}>
                        <i style={{ width: `${Math.round(pair.meanS * 100)}%` }} />
                      </span>
                      <b>{pair.meanS.toFixed(2)}</b>
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="aff-empty-line">
              The campaign hasn't measured this player yet — the field will name their signature
              after forty plays.
            </p>
          )}
        </section>

        <section className="panel aff-detail__panel aff-rise" style={{ animationDelay: "120ms" }}>
          <p className="eyebrow">Where it breaks</p>
          <h3>Weaknesses under press</h3>
          {summary && summary.weaknesses.length > 0 ? (
            <ul className="aff-weak-list">
              {summary.weaknesses.map((weak) => (
                <li key={`${weak.type}-${weak.stage}`} className="aff-weak">
                  <span className="aff-weak__head">
                    <span className="aff-chip aff-chip--stage" data-stage={weak.stage}>
                      {weak.stage}
                    </span>
                    <strong>{AFFORDANCES[weak.type].label}</strong>
                    <b>
                      {weak.failures} {weak.failures === 1 ? "failure" : "failures"}
                    </b>
                  </span>
                  <span className="aff-weak__caps">
                    {weak.capacities.map((cap) => (
                      <span key={cap} className="aff-chip aff-chip--cap">
                        {humanize(cap)}
                      </span>
                    ))}
                  </span>
                  <em>{weak.note}</em>
                </li>
              ))}
            </ul>
          ) : (
            <p className="aff-empty-line">No recorded break points — yet. The press will find them.</p>
          )}
        </section>
      </div>

      {prescriptions.length > 0 && (
        <section className="panel aff-detail__panel aff-rise" style={{ animationDelay: "180ms" }}>
          <p className="eyebrow">Constraint-led prescription</p>
          <h3>How the lab answers</h3>
          <div className="aff-rx-grid">
            {prescriptions.map((rx) => (
              <article key={rx.id} className="aff-rx">
                <h4>{rx.bottleneck_label}</h4>
                <p className="aff-rx__hypothesis">{rx.hypothesis}</p>
                <div className="aff-rx__constraints">
                  {(
                    [
                      ["Task", rx.constraints.task],
                      ["Environment", rx.constraints.environment],
                      ["Individual", rx.constraints.individual],
                    ] as const
                  ).map(([label, items]) => (
                    <div key={label} className="aff-rx__group">
                      <small>{label}</small>
                      <span>
                        {items.map((item) => (
                          <span key={item} className="aff-chip aff-chip--cap">
                            {item}
                          </span>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="aff-rx__devices">
                  {rx.devices.map((ref) => {
                    const entry = deviceIndex.get(ref.device_id);
                    return entry ? (
                      <DeviceChip
                        key={ref.device_id}
                        device={entry.device}
                        group={entry.group}
                        use={ref.use}
                      />
                    ) : (
                      <span key={ref.device_id} className="aff-chip aff-chip--cap">
                        {humanize(ref.device_id)} · {humanize(ref.use)}
                      </span>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="aff-clips aff-rise" style={{ animationDelay: "240ms" }}>
        <ClipSlot
          kind="signature"
          clip={signatureClip}
          records={records}
          onOpenLab={onOpenLab}
        />
        <ClipSlot kind="weakness" clip={weaknessClip} records={records} onOpenLab={onOpenLab} />
      </section>
    </div>
  );
}

interface ClipSlotProps {
  kind: ClipRef["kind"];
  clip: ClipRef | undefined;
  records: PlayRecord[];
  onOpenLab: () => void;
}

function ClipSlot({ kind, clip, records, onOpenLab }: ClipSlotProps) {
  return (
    <article className="panel aff-clip">
      <header className="aff-clip__head">
        <span className={`aff-clip__kind aff-clip__kind--${kind}`}>{kind}</span>
        <strong>{clip?.title ?? "Not yet captured"}</strong>
      </header>
      {clip && records.length > 0 ? (
        <>
          <ReplayViewer clip={clip} records={records} />
          <p className="aff-clip__caption">{clip.caption}</p>
        </>
      ) : (
        <div className="aff-clip-empty">
          <p>Run strategy identification to capture this player's live clips.</p>
          <button type="button" className="aff-button aff-button--ghost" onClick={onOpenLab}>
            Open strategy lab
          </button>
        </div>
      )}
    </article>
  );
}
