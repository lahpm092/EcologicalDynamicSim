// Mode I — The stage. A living 4v3 chessboard: drag pieces, watch the field's
// offers glide in real time, then run the play and let the captions narrate it.
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { LANE_WORDS, RESULT_GLYPHS, STAGE_SEED_BASE, useTheatre } from "../state";
import { createBoardRenderer } from "../three/board";
import {
  AFFORDANCES,
  type Beat,
  type IBoardRenderer,
  type PlayerProfile,
  type RenderPiece,
  type Vec2,
} from "../types";
import { pieceGlyph, PlayerCrest } from "./PlayerCrest";

function surnameOf(profiles: Map<string, PlayerProfile> | null, id: string | null): string {
  if (id === null) return "space";
  return profiles?.get(id)?.surname ?? id;
}

export function StageView() {
  const profiles = useTheatre((s) => s.profiles);
  const profilesById = useTheatre((s) => s.profilesById);
  const attackers = useTheatre((s) => s.attackers);
  const defenders = useTheatre((s) => s.defenders);
  const press = useTheatre((s) => s.press);
  const selectedPieceId = useTheatre((s) => s.selectedPieceId);
  const liveLanes = useTheatre((s) => s.liveLanes);
  const lastPlay = useTheatre((s) => s.lastPlay);
  const playing = useTheatre((s) => s.playing);
  const stageSeed = useTheatre((s) => s.stageSeed);
  const playbackNonce = useTheatre((s) => s.playbackNonce);
  const giveBall = useTheatre((s) => s.giveBall);
  const setPress = useTheatre((s) => s.setPress);
  const swapCastMember = useTheatre((s) => s.swapCastMember);
  const resetStage = useTheatre((s) => s.resetStage);
  const runPlay = useTheatre((s) => s.runPlay);
  const replayLast = useTheatre((s) => s.replayLast);
  const setPlaying = useTheatre((s) => s.setPlaying);
  const reseedStage = useTheatre((s) => s.reseedStage);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<IBoardRenderer | null>(null);
  const dragRef = useRef<{ id: string; pos: Vec2 } | null>(null);
  const rafRef = useRef(0);
  const lastPickRef = useRef<string | null>(null);

  const [beatNotes, setBeatNotes] = useState<Beat[]>([]);

  // Renderer lifecycle. Store actions are stable, so the closure below can call
  // them directly; live flags are read through getState() to avoid re-creation.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = createBoardRenderer(canvas, {
      mode: "stage",
      interactive: true,
      onPieceDrag: (id, pos, done) => {
        if (useTheatre.getState().playing) return;
        dragRef.current = { id, pos };
        if (done) {
          if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = 0;
          }
          dragRef.current = null;
          useTheatre.getState().movePiece(id, pos);
          return;
        }
        // rAF throttle: lanes recompute at most once per frame while dragging.
        if (!rafRef.current) {
          rafRef.current = requestAnimationFrame(() => {
            rafRef.current = 0;
            const drag = dragRef.current;
            if (drag) useTheatre.getState().movePiece(drag.id, drag.pos);
          });
        }
      },
      onPiecePick: (id) => {
        lastPickRef.current = id;
        useTheatre.getState().selectPiece(id);
      },
    });
    rendererRef.current = renderer;

    const host = canvas.parentElement ?? canvas;
    const ro = new ResizeObserver(() => renderer.resize());
    ro.observe(host);
    const mo = new MutationObserver(() => renderer.refreshTheme());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const onDblClick = () => {
      const id = lastPickRef.current;
      const state = useTheatre.getState();
      if (id && !state.playing && state.attackers.some((a) => a.playerId === id)) {
        state.giveBall(id);
      }
    };
    canvas.addEventListener("dblclick", onDblClick);

    return () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      canvas.removeEventListener("dblclick", onDblClick);
      mo.disconnect();
      ro.disconnect();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  // Pieces always mirror the store: carrier halo + selection travel with state.
  // While a play runs the playback drives positions; when `playing` flips back
  // this re-fires and glides every piece home so lanes and pieces stay coherent.
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || !profilesById || playing) return;
    const pieces: RenderPiece[] = [
      ...attackers.map((a) => ({
        id: a.playerId,
        piece: profilesById.get(a.playerId)?.piece ?? ("pawn" as const),
        team: "attack" as const,
        pos: a.pos,
        carrier: a.hasBall,
        selected: a.playerId === selectedPieceId,
        label: profilesById.get(a.playerId)?.surname,
      })),
      ...defenders.map((d) => ({
        id: d.id,
        piece: "pawn" as const,
        team: "defense" as const,
        pos: d.pos,
        selected: d.id === selectedPieceId,
      })),
    ];
    renderer.setPieces(pieces);
  }, [attackers, defenders, selectedPieceId, profilesById, playing]);

  // Live lanes glide while idle; playback owns the lanes while a play runs.
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || playing) return;
    renderer.setLanes(liveLanes, { dim: false });
  }, [liveLanes, playing]);

  // If the view unmounts mid-playback, release the flag so controls never lock.
  useEffect(() => () => useTheatre.getState().setPlaying(false), []);

  // Playback: triggered by the store's nonce so "Run" and "Replay" both restart it.
  useEffect(() => {
    if (playbackNonce === 0) return;
    const renderer = rendererRef.current;
    const { lastPlay: record, playing: live } = useTheatre.getState();
    // A remount re-fires this effect with a stale nonce; only play when armed.
    if (!renderer || !record || !live) return;
    setBeatNotes([]);
    renderer.setLanes([]);
    const cancel = renderer.playRecord(record, {
      speed: 1,
      onBeat: (beat) => setBeatNotes((prev) => [...prev, beat]),
      onDone: () => setPlaying(false),
    });
    // On unmount the renderer effect above disposes first — skip the cancel then.
    return () => {
      if (rendererRef.current === renderer) cancel();
    };
  }, [playbackNonce, setPlaying]);

  if (!profiles || !profilesById) return null;

  // Keyboard placement — pointer-free alternative to dragging: C cycles pieces,
  // arrows nudge (Shift = fine), Enter grants the ball, Escape clears.
  const onCanvasKeyDown = (e: ReactKeyboardEvent<HTMLCanvasElement>) => {
    const st = useTheatre.getState();
    if (st.playing) return;
    const ids = [...st.attackers.map((a) => a.playerId), ...st.defenders.map((d) => d.id)];
    const nudge = (dx: number, dy: number) => {
      const id = st.selectedPieceId ?? st.attackers.find((a) => a.hasBall)?.playerId;
      if (!id) return;
      const cur =
        st.attackers.find((a) => a.playerId === id)?.pos ?? st.defenders.find((d) => d.id === id)?.pos;
      if (!cur) return;
      if (!st.selectedPieceId) st.selectPiece(id);
      st.movePiece(id, { x: cur.x + dx, y: cur.y + dy });
    };
    const step = e.shiftKey ? 0.25 : 1;
    switch (e.key) {
      case "ArrowRight": nudge(step, 0); break;
      case "ArrowLeft": nudge(-step, 0); break;
      case "ArrowUp": nudge(0, step); break;
      case "ArrowDown": nudge(0, -step); break;
      case "c":
      case "C": {
        const idx = st.selectedPieceId ? ids.indexOf(st.selectedPieceId) : -1;
        st.selectPiece(ids[(idx + 1) % ids.length] ?? null);
        break;
      }
      case "Enter": {
        if (st.selectedPieceId && st.attackers.some((a) => a.playerId === st.selectedPieceId)) {
          st.giveBall(st.selectedPieceId);
        }
        break;
      }
      case "Escape": st.selectPiece(null); break;
      default: return;
    }
    e.preventDefault();
  };

  const castIds = new Set(attackers.map((a) => a.playerId));
  const bench = profiles.filter((p) => !castIds.has(p.id));
  const existingLanes = liveLanes.filter((lane) => lane.exists);
  const outcome = lastPlay && !playing ? lastPlay.outcome : null;

  return (
    <div className="aff-stage">
      <article className="panel aff-stage-panel aff-rise">
        <div className="aff-canvas aff-canvas--stage">
          <canvas
            ref={canvasRef}
            tabIndex={0}
            role="application"
            aria-label="Interactive 4v3 stage. Drag pieces with the pointer, or press C to cycle pieces, arrow keys to move (Shift for fine steps), Enter to grant the ball, Escape to deselect."
            onKeyDown={onCanvasKeyDown}
          />
          {playing && <div className="aff-stage-blocker" aria-hidden="true" />}

          <div className="aff-hud" aria-hidden="true">
            <span>press <b>{press.toFixed(2)}</b></span>
            <span>cast <b>{attackers.length}v{defenders.length}</b></span>
            <span>seed <b>{stageSeed}</b></span>
          </div>

          {outcome && (
            <div className="aff-outcome" data-result={outcome.result} role="status">
              <span className="aff-outcome__glyph" aria-hidden="true">
                {RESULT_GLYPHS[outcome.result]}
              </span>
              <span>
                <strong>{outcome.headline}</strong>
                <small>
                  score {outcome.score.toFixed(2)} · {outcome.beats}{" "}
                  {outcome.beats === 1 ? "action" : "actions"}
                </small>
              </span>
            </div>
          )}

          <div className="aff-caption" aria-live="polite">
            {beatNotes.length > 0 ? (
              beatNotes.slice(-3).map((beat) => (
                <p key={beat.index} className="aff-caption__note">
                  {beat.note}
                </p>
              ))
            ) : (
              <p className="aff-caption__hint">
                Drag a piece · double-click grants the ball · keys: C cycles, arrows nudge
              </p>
            )}
          </div>
        </div>
      </article>

      <div className="aff-rail">
        <section className="panel aff-rail-panel aff-rise" style={{ animationDelay: "60ms" }}>
          <p className="eyebrow">Cast</p>
          <h3>Four on stage</h3>
          <ul className="aff-cast" aria-label="Attacking cast">
            {attackers.map((a, slot) => {
              const profile = profilesById.get(a.playerId);
              if (!profile) return null;
              // Keyed by slot, not occupant: swapping a player must not remount
              // the row (the swap <select> would lose keyboard focus mid-browse).
              return (
                <li key={slot} className="aff-cast-row">
                  <PlayerCrest profile={profile} size={36} />
                  <span className="aff-cast-row__copy">
                    <strong>{profile.surname}</strong>
                    <span>
                      <i className="aff-chip aff-chip--role">{profile.role}</i>
                      <i className="aff-cast-row__glyph" aria-hidden="true">
                        {pieceGlyph(profile.piece)}
                      </i>
                    </span>
                  </span>
                  <span className="aff-cast-row__tools">
                    <button
                      type="button"
                      className={`aff-ball${a.hasBall ? " is-on" : ""}`}
                      aria-pressed={a.hasBall}
                      aria-label={`Give the ball to ${profile.surname}`}
                      disabled={playing}
                      onClick={() => giveBall(a.playerId)}
                    >
                      <i aria-hidden="true" />
                    </button>
                    <select
                      className="aff-swap"
                      value={a.playerId}
                      aria-label={`Swap ${profile.surname} for another player`}
                      disabled={playing}
                      onChange={(event) => swapCastMember(a.playerId, event.currentTarget.value)}
                    >
                      <option value={a.playerId}>{profile.surname} · on</option>
                      {bench.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.surname} · {b.role}
                        </option>
                      ))}
                    </select>
                  </span>
                </li>
              );
            })}
          </ul>
          <ul className="aff-defenders" aria-label="Opposition pawns">
            {defenders.map((d) => (
              <li key={d.id} className="aff-def-row">
                <i aria-hidden="true">{pieceGlyph("pawn")}</i>
                <span>{d.id.toUpperCase()} · press pawn</span>
                <b>
                  x {d.pos.x.toFixed(1)} · y {d.pos.y.toFixed(1)}
                </b>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel aff-rail-panel aff-rise" style={{ animationDelay: "120ms" }}>
          <p className="eyebrow">Live affordances</p>
          <h3>What the field offers</h3>
          {existingLanes.length === 0 ? (
            <p className="aff-empty-line">
              The field is shut — nothing on. Move a piece or ease the press.
            </p>
          ) : (
            <ul className="aff-offers" aria-label="Open affordance lanes, best first">
              {existingLanes.map((lane) => (
                <li key={lane.id} className="aff-offer">
                  <span className="aff-lane-chip" data-color={lane.color}>
                    <i aria-hidden="true" />
                    {LANE_WORDS[lane.color]}
                  </span>
                  <span className="aff-offer__body">
                    <span className="aff-offer__head">
                      <strong>{AFFORDANCES[lane.type].short}</strong>
                      <span className="aff-offer__route">
                        {surnameOf(profilesById, lane.from)} ⟶ {surnameOf(profilesById, lane.to)}
                      </span>
                      <b>{lane.S.toFixed(2)}</b>
                    </span>
                    <span className="aff-sbar" data-color={lane.color}>
                      <i style={{ width: `${Math.round(lane.S * 100)}%` }} />
                    </span>
                    <span className="aff-funnel-micro" aria-hidden="true">
                      {(
                        [
                          ["per", lane.pPerc],
                          ["sel", lane.pSel],
                          ["rea", lane.pReal],
                        ] as const
                      ).map(([label, value]) => (
                        <span key={label}>
                          <small>{label}</small>
                          <span className="aff-microbar">
                            <i style={{ width: `${Math.round(value * 100)}%` }} />
                          </span>
                        </span>
                      ))}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel aff-rail-panel aff-rise" style={{ animationDelay: "180ms" }}>
          <p className="eyebrow">Direction</p>
          <h3>Run the scene</h3>
          <label className="aff-press">
            <span>
              <b>Press intensity</b>
              <output>{press.toFixed(2)}</output>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              list="aff-press-ticks"
              value={press}
              disabled={playing}
              onChange={(event) => setPress(event.currentTarget.valueAsNumber)}
            />
            <datalist id="aff-press-ticks">
              <option value={0.5} label="baseline" />
            </datalist>
            <small>0.50 is the scenario baseline</small>
          </label>
          <div className="aff-actions">
            <button type="button" className="aff-button aff-button--primary" disabled={playing} onClick={runPlay}>
              {playing ? "Playing…" : "Run the play"}
            </button>
            <button
              type="button"
              className="aff-button aff-button--ghost"
              disabled={!lastPlay || playing}
              onClick={replayLast}
            >
              Replay last
            </button>
            <button type="button" className="aff-button aff-button--ghost" disabled={playing} onClick={resetStage}>
              Reset
            </button>
          </div>
          <button
            type="button"
            className="aff-button aff-button--text aff-reseed"
            disabled={playing || stageSeed === STAGE_SEED_BASE}
            onClick={reseedStage}
          >
            ⟲ Reseed to the opening draw
          </button>
        </section>
      </div>
    </div>
  );
}
