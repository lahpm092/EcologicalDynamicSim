// Looping cinematic clip player for a single captured beat. One renderer per
// mounted viewer — WebGL contexts are budgeted, so dispose is non-negotiable
// and the player atlas mounts at most two of these at once.
import { useEffect, useRef, useState } from "react";
import { useTheatre } from "../state";
import { createBoardRenderer } from "../three/board";
import { piecesForSetup } from "./renderPieces";
import type { ClipRef, IBoardRenderer, PlayRecord } from "../types";

interface ReplayViewerProps {
  clip: ClipRef;
  records: PlayRecord[];
}

export function ReplayViewer({ clip, records }: ReplayViewerProps) {
  const profilesById = useTheatre((s) => s.profilesById);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<IBoardRenderer | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  const progressRef = useRef<HTMLElement | null>(null);
  const [paused, setPaused] = useState(false);

  const record: PlayRecord | undefined = records[clip.recordIndex];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !record) return;
    const renderer = createBoardRenderer(canvas, { mode: "replay" });
    rendererRef.current = renderer;
    renderer.setPieces(piecesForSetup(record, profilesById));
    const ro = new ResizeObserver(() => renderer.resize());
    ro.observe(canvas.parentElement ?? canvas);
    const mo = new MutationObserver(() => renderer.refreshTheme());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      mo.disconnect();
      ro.disconnect();
      cancelRef.current?.();
      cancelRef.current = null;
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [record, profilesById]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || !record || paused) return;
    cancelRef.current = renderer.playRecord(record, {
      speed: 1.6,
      loop: true,
      onlyBeatIndex: clip.beatIndex,
      focusPlayerId: clip.playerId,
      onProgress: (t, duration) => {
        const bar = progressRef.current;
        if (bar && duration > 0) {
          bar.style.width = `${Math.min(100, (t / duration) * 100).toFixed(1)}%`;
        }
      },
    });
    return () => {
      cancelRef.current?.();
      cancelRef.current = null;
    };
  }, [record, clip, paused]);

  if (!record) {
    return (
      <div className="aff-replay aff-replay--missing">
        <p>Clip source missing — run strategy identification again.</p>
      </div>
    );
  }

  return (
    <div className="aff-replay">
      <canvas ref={canvasRef} aria-label={clip.title} />
      <button
        type="button"
        className="aff-replay__control"
        aria-label={paused ? "Resume clip" : "Pause clip"}
        onClick={() => setPaused((p) => !p)}
      >
        {paused ? "►" : "❚❚"}
      </button>
      <i
        className="aff-replay__progress"
        ref={(el) => {
          progressRef.current = el;
        }}
        aria-hidden="true"
      />
    </div>
  );
}
