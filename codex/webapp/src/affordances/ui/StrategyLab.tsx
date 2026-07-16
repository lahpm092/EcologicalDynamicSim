// Mode II — Strategy lab. Forty short plays across four boards run in
// parallel; the field votes on where everyone belongs. The component owns the
// per-board runner loop (it owns the renderers); results commit to the store.
import { useEffect, useRef, useState } from "react";
import {
  CAMPAIGN_BOARDS,
  CAMPAIGN_PLAYS_PER_BOARD,
  RESULT_GLYPHS,
  useTheatre,
} from "../state";
import { aggregateCampaign, buildCampaignPlan } from "../sim/campaign";
import { simulatePlay } from "../sim/play";
import { createBoardRenderer } from "../three/board";
import {
  AFFORDANCES,
  laneColor,
  type CampaignConfig,
  type GhostPiece,
  type IBoardRenderer,
  type PlayResult,
  type PlayRecord,
} from "../types";
import { pieceGlyph, PlayerCrest } from "./PlayerCrest";
import { piecesForSetup } from "./renderPieces";

const BOARD_NUMERALS = ["I", "II", "III", "IV"] as const;
const TOTAL_PLAYS = CAMPAIGN_BOARDS * CAMPAIGN_PLAYS_PER_BOARD;

const emptyResults = (): PlayResult[][] => Array.from({ length: CAMPAIGN_BOARDS }, () => []);
const emptyCaptions = (): string[] => Array.from({ length: CAMPAIGN_BOARDS }, () => "");

/** Rebuild per-board glyph strips from the store's board-major record buffer, so
 *  re-entering the lab after a finished campaign shows the real results. */
const resultsFromRecords = (records: PlayRecord[]): PlayResult[][] =>
  Array.from({ length: CAMPAIGN_BOARDS }, (_, board) =>
    records
      .slice(board * CAMPAIGN_PLAYS_PER_BOARD, (board + 1) * CAMPAIGN_PLAYS_PER_BOARD)
      .map((r) => r.outcome.result),
  );

export function StrategyLab() {
  const profiles = useTheatre((s) => s.profiles);
  const profilesById = useTheatre((s) => s.profilesById);
  const synergy = useTheatre((s) => s.synergy);
  const press = useTheatre((s) => s.press);
  const campaignStatus = useTheatre((s) => s.campaignStatus);
  const progress = useTheatre((s) => s.progress);
  const report = useTheatre((s) => s.report);
  const campaignSeed = useTheatre((s) => s.campaignSeed);
  const setCampaignSeed = useTheatre((s) => s.setCampaignSeed);
  const startCampaign = useTheatre((s) => s.startCampaign);
  const setBoardProgress = useTheatre((s) => s.setBoardProgress);
  const commitCampaign = useTheatre((s) => s.commitCampaign);
  const setMode = useTheatre((s) => s.setMode);

  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>(new Array(CAMPAIGN_BOARDS).fill(null));
  const renderersRef = useRef<(IBoardRenderer | null)[]>(new Array(CAMPAIGN_BOARDS).fill(null));
  const cancelsRef = useRef<((() => void) | null)[]>(new Array(CAMPAIGN_BOARDS).fill(null));
  const runTokenRef = useRef(0);
  const summaryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const summaryRef = useRef<IBoardRenderer | null>(null);

  const [boardResults, setBoardResults] = useState<PlayResult[][]>(() =>
    resultsFromRecords(useTheatre.getState().records),
  );
  const [boardCaptions, setBoardCaptions] = useState<string[]>(() =>
    useTheatre.getState().records.length
      ? Array.from({ length: CAMPAIGN_BOARDS }, (_, board) => {
          const last = useTheatre.getState().records[(board + 1) * CAMPAIGN_PLAYS_PER_BOARD - 1];
          return last?.outcome.headline ?? "";
        })
      : emptyCaptions(),
  );
  const [ghostIds, setGhostIds] = useState<ReadonlySet<string>>(() => new Set());

  const running = campaignStatus === "running";
  const done = progress.reduce((a, b) => a + b, 0);

  // Mini board renderers, one per board. Cleanup cancels any live playbacks
  // first (stale callbacks are ignored via the run token), then disposes.
  useEffect(() => {
    const renderers: IBoardRenderer[] = [];
    const observers: ResizeObserver[] = [];
    canvasRefs.current.forEach((canvas, i) => {
      if (!canvas) return;
      const renderer = createBoardRenderer(canvas, { mode: "mini" });
      renderersRef.current[i] = renderer;
      renderers.push(renderer);
      const ro = new ResizeObserver(() => renderer.resize());
      ro.observe(canvas.parentElement ?? canvas);
      observers.push(ro);
    });
    const mo = new MutationObserver(() => renderers.forEach((r) => r.refreshTheme()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    // Returning to a finished lab: repopulate each board with its final tableau
    // instead of leaving four empty pitches under "play 10/10" headers.
    const { records: existing, profilesById: pmap } = useTheatre.getState();
    if (existing.length === TOTAL_PLAYS) {
      renderersRef.current.forEach((renderer, board) => {
        const last = existing[(board + 1) * CAMPAIGN_PLAYS_PER_BOARD - 1];
        if (renderer && last) renderer.setPieces(piecesForSetup(last, pmap));
      });
    }
    return () => {
      runTokenRef.current += 1;
      cancelsRef.current.forEach((cancel) => cancel?.());
      cancelsRef.current = new Array(CAMPAIGN_BOARDS).fill(null);
      useTheatre.getState().abortCampaign();
      mo.disconnect();
      observers.forEach((o) => o.disconnect());
      renderers.forEach((r) => r.dispose());
      renderersRef.current = new Array(CAMPAIGN_BOARDS).fill(null);
    };
  }, []);

  // Summary board (ghosts of the ideal shape) exists only once a report lands.
  useEffect(() => {
    const canvas = summaryCanvasRef.current;
    if (!report || !canvas) return;
    const renderer = createBoardRenderer(canvas, { mode: "summary" });
    summaryRef.current = renderer;
    const ro = new ResizeObserver(() => renderer.resize());
    ro.observe(canvas.parentElement ?? canvas);
    const mo = new MutationObserver(() => renderer.refreshTheme());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      mo.disconnect();
      ro.disconnect();
      renderer.dispose();
      summaryRef.current = null;
    };
  }, [report]);

  // Default ghost selection: the seven players the campaign rated highest.
  useEffect(() => {
    if (!report) return;
    const eligible = Object.values(report.players)
      .filter((p) => p.plays > 0)
      .sort((a, b) => b.meanScore - a.meanScore);
    setGhostIds(new Set(eligible.slice(0, 7).map((p) => p.playerId)));
  }, [report]);

  useEffect(() => {
    const renderer = summaryRef.current;
    if (!renderer || !report || !profilesById) return;
    const ghosts: GhostPiece[] = report.ideal
      .filter((ideal) => ideal.plays > 0 && ghostIds.has(ideal.playerId))
      .map((ideal) => ({
        id: ideal.playerId,
        piece: profilesById.get(ideal.playerId)?.piece ?? "pawn",
        pos: ideal.mean,
        spread: ideal.spread,
      }));
    renderer.setGhosts(ghosts);
  }, [report, ghostIds, profilesById]);

  const runCampaign = () => {
    if (!profiles || !profilesById || !synergy || running) return;
    const token = ++runTokenRef.current;
    const config: CampaignConfig = {
      seed: campaignSeed,
      boards: CAMPAIGN_BOARDS,
      playsPerBoard: CAMPAIGN_PLAYS_PER_BOARD,
      press,
    };
    const plan = buildCampaignPlan(config, profiles.map((p) => p.id));
    startCampaign();
    setBoardResults(emptyResults());
    setBoardCaptions(emptyCaptions());
    const buffer: PlayRecord[] = new Array(TOTAL_PLAYS);

    const runBoard = (board: number) =>
      new Promise<void>((resolve) => {
        const boardPlan = plan[board] ?? [];
        const step = (playIdx: number) => {
          if (runTokenRef.current !== token || playIdx >= boardPlan.length) {
            resolve();
            return;
          }
          const record = simulatePlay(profilesById, synergy, boardPlan[playIdx]);
          // Board-major flat index — MUST match ClipRef.recordIndex.
          buffer[board * CAMPAIGN_PLAYS_PER_BOARD + playIdx] = record;
          const advance = () => {
            if (runTokenRef.current !== token) {
              resolve();
              return;
            }
            setBoardResults((prev) =>
              prev.map((r, i) => (i === board ? [...r, record.outcome.result] : r)),
            );
            setBoardProgress(board, playIdx + 1);
            step(playIdx + 1);
          };
          const renderer = renderersRef.current[board];
          if (!renderer) {
            advance();
            return;
          }
          renderer.setPieces(piecesForSetup(record, profilesById));
          cancelsRef.current[board] = renderer.playRecord(record, {
            speed: 5,
            onBeat: (beat) => {
              if (runTokenRef.current !== token) return;
              setBoardCaptions((prev) => prev.map((c, i) => (i === board ? beat.note : c)));
            },
            onDone: advance,
          });
        };
        step(0);
      });

    void Promise.all(
      Array.from({ length: CAMPAIGN_BOARDS }, (_, board) => runBoard(board)),
    ).then(() => {
      if (runTokenRef.current !== token) return;
      const finished = buffer.filter(Boolean);
      if (finished.length !== TOTAL_PLAYS) return; // aborted mid-run
      commitCampaign(finished, aggregateCampaign(config, finished, profilesById));
    });
  };

  if (!profiles || !profilesById) return null;

  const surname = (id: string | null) =>
    id === null ? "space" : profilesById.get(id)?.surname ?? id;
  const bestPair = report?.pairs[0] ?? null;
  const tiles: { label: string; value: string; sub: string; wide?: boolean }[] = report
    ? [
        {
          label: "Progressed",
          value: `${Math.round(report.progressedRate * 100)}%`,
          sub: "plays crossing the line",
        },
        { label: "Mean actions", value: report.meanBeats.toFixed(1), sub: "beats per play" },
        {
          label: "Plays",
          value: String(report.records.length),
          sub: `${report.config.boards} boards · seed ${report.config.seed}`,
        },
        {
          label: "Best axis",
          value: bestPair ? `${surname(bestPair.from)} ⟶ ${surname(bestPair.to)}` : "—",
          sub: bestPair ? AFFORDANCES[bestPair.type].label : "no realized pair",
          wide: true,
        },
      ]
    : [];
  const eligibleGhosts = report
    ? Object.values(report.players)
        .filter((p) => p.plays > 0)
        .sort((a, b) => b.meanScore - a.meanScore)
    : [];

  const toggleGhost = (id: string) => {
    setGhostIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="aff-lab">
      <div className="aff-lab-hero aff-rise">
        <div>
          <p className="eyebrow">Parallel search</p>
          <h2>Strategy identification</h2>
          <p className="aff-lab-hero__line">
            Forty short plays across four boards — the field votes on where everyone belongs.
          </p>
        </div>
        <div className="aff-lab-hero__controls">
          <label className="aff-seed">
            <span>Seed</span>
            <input
              type="number"
              value={campaignSeed}
              disabled={running}
              onChange={(event) => {
                const value = Math.floor(event.currentTarget.valueAsNumber);
                if (Number.isFinite(value)) setCampaignSeed(value);
              }}
            />
            <button
              type="button"
              className="aff-button aff-button--ghost aff-seed__dice"
              aria-label="Draw a random seed"
              disabled={running}
              onClick={() => setCampaignSeed(10000 + Math.floor(Math.random() * 89999))}
            >
              ⟳
            </button>
          </label>
          <span className="aff-lab-press" title="Shared with the stage">
            press <b>{press.toFixed(2)}</b>
          </span>
          <button
            type="button"
            className="aff-button aff-button--primary aff-lab-run"
            disabled={running}
            onClick={runCampaign}
          >
            {running
              ? `Searching… ${done}/${TOTAL_PLAYS}`
              : report
                ? "Search again"
                : "Identify strategy"}
          </button>
        </div>
      </div>

      <div className="aff-lab-grid">
        {BOARD_NUMERALS.map((numeral, board) => {
          const played = progress[board] ?? 0;
          const counter = running
            ? Math.min(played + 1, CAMPAIGN_PLAYS_PER_BOARD)
            : played;
          return (
            <article
              key={numeral}
              className="panel aff-mini aff-rise"
              style={{ animationDelay: `${board * 70}ms` }}
            >
              <header className="aff-mini__head">
                <strong>Board {numeral}</strong>
                <span>
                  play {counter}/{CAMPAIGN_PLAYS_PER_BOARD}
                </span>
              </header>
              <div className="aff-canvas aff-canvas--mini">
                <canvas
                  ref={(el) => {
                    canvasRefs.current[board] = el;
                  }}
                  aria-label={`Board ${numeral} playback`}
                />
              </div>
              <div className="aff-glyphs" aria-label={`Board ${numeral} results — triangle progressed, dot stalled, cross turnover`}>
                {Array.from({ length: CAMPAIGN_PLAYS_PER_BOARD }, (_, i) => {
                  const result = boardResults[board]?.[i];
                  return (
                    <span key={i} data-result={result ?? "pending"}>
                      {result ? RESULT_GLYPHS[result] : "·"}
                    </span>
                  );
                })}
              </div>
              <p className="aff-mini__caption">{boardCaptions[board] || "—"}</p>
            </article>
          );
        })}
      </div>

      {report && (
        <div className="aff-results">
          <p className="aff-results__headline aff-rise">{report.headline}</p>

          <div className="aff-tiles">
            {tiles.map((tile, i) => (
              <article
                key={tile.label}
                className={`panel aff-tile aff-rise${tile.wide ? " aff-tile--axis" : ""}`}
                style={{ animationDelay: `${i * 70}ms` }}
              >
                <p>{tile.label}</p>
                <strong>{tile.value}</strong>
                <small>{tile.sub}</small>
              </article>
            ))}
          </div>

          <article className="panel aff-summary aff-rise" style={{ animationDelay: "140ms" }}>
            <header className="aff-summary__head">
              <div>
                <p className="eyebrow">Outcome-weighted positions</p>
                <h3>The ideal shape</h3>
              </div>
              <div className="aff-ghost-chips" role="group" aria-label="Toggle players on the summary board">
                {eligibleGhosts.map((p) => {
                  const profile = profilesById.get(p.playerId);
                  if (!profile) return null;
                  const on = ghostIds.has(p.playerId);
                  return (
                    <button
                      key={p.playerId}
                      type="button"
                      className={`aff-ghost-chip${on ? " is-on" : ""}`}
                      aria-pressed={on}
                      onClick={() => toggleGhost(p.playerId)}
                    >
                      <PlayerCrest profile={profile} size={18} />
                      {profile.surname}
                    </button>
                  );
                })}
              </div>
            </header>
            <div className="aff-canvas aff-canvas--summary">
              <canvas ref={summaryCanvasRef} aria-label="Ideal positioning summary board" />
            </div>
            <p className="aff-summary__caption">
              Each ghost stands where its player's plays went best — start positions weighted by
              outcome. The ring is the spread: tight ring, settled role; wide ring, a player still
              searching for home.
            </p>
          </article>

          <article className="panel aff-pairs aff-rise" style={{ animationDelay: "200ms" }}>
            <p className="eyebrow">Relations</p>
            <h3>Who affords whom</h3>
            <ol className="aff-pairs__list">
              {report.pairs.slice(0, 10).map((pair, i) => {
                const color = laneColor(pair.meanS);
                const fromProfile = pair.from ? profilesById.get(pair.from) : undefined;
                const toProfile = pair.to ? profilesById.get(pair.to) : undefined;
                return (
                  <li key={`${pair.from}-${pair.to ?? "solo"}-${pair.type}`} className="aff-pair">
                    <span className="aff-pair__rank">{String(i + 1).padStart(2, "0")}</span>
                    <span className="aff-pair__names">
                      {fromProfile && (
                        <i aria-hidden="true">{pieceGlyph(fromProfile.piece)}</i>
                      )}
                      <strong>{surname(pair.from)}</strong>
                      <span aria-hidden="true"> ⟶ </span>
                      {toProfile && <i aria-hidden="true">{pieceGlyph(toProfile.piece)}</i>}
                      <strong>{surname(pair.to)}</strong>
                    </span>
                    <span className="aff-chip">{AFFORDANCES[pair.type].short}</span>
                    <b className="aff-pair__count">
                      {pair.realized}/{pair.attempts}
                    </b>
                    <span className="aff-pair__bar">
                      <span className="aff-sbar" data-color={color}>
                        <i style={{ width: `${Math.round(pair.meanS * 100)}%` }} />
                      </span>
                      <b>{pair.meanS.toFixed(2)}</b>
                    </span>
                  </li>
                );
              })}
            </ol>
            <footer className="aff-pairs__foot">
              <p>Signature and weakness clips were captured to each player's page.</p>
              <button type="button" className="aff-button aff-button--text" onClick={() => setMode("cards")}>
                Open player atlas ⟶
              </button>
            </footer>
          </article>
        </div>
      )}
    </div>
  );
}
