import * as THREE from "three";
import {
  PITCH_LENGTH,
  PITCH_WIDTH,
  SIM_DT,
  clamp,
  type Beat,
  type BoardRendererOptions,
  type GhostPiece,
  type IBoardRenderer,
  type LaneColor,
  type LaneEval,
  type PaletteVar,
  type PlayRecord,
  type PlaybackOptions,
  type RenderPiece,
  type Vec2,
} from "../types";
import { readThreePalette, type ThreePalette } from "./palette";
import { buildPitch } from "./pitch";
import { ballGeometry, pieceGeometry } from "./pieces";

/* ------------------------------------------------------------------ */
/* Shared constants & math helpers                                     */
/* ------------------------------------------------------------------ */

const LANE_VAR: Record<LaneColor, PaletteVar> = {
  green: "--lane-green",
  yellow: "--lane-yellow",
  red: "--lane-red",
};

const BALL_R = 0.45;
const DRIFT_PERIOD = 14_000; // ms
const DRIFT_AMP = THREE.MathUtils.degToRad(1.5);
const ORBIT_AZ_MAX = THREE.MathUtils.degToRad(25);
const ORBIT_EL_MIN = THREE.MathUtils.degToRad(18);
const ORBIT_EL_MAX = THREE.MathUtils.degToRad(38);
const IDLE_RESUME_MS = 3000;

const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

const TAU = Math.PI * 2;
function lerpAngle(a: number, b: number, t: number): number {
  const d = ((((b - a) % TAU) + TAU + Math.PI) % TAU) - Math.PI;
  return a + d * t;
}

function setWorld(out: THREE.Vector3, x: number, y: number, h: number): THREE.Vector3 {
  return out.set(x - PITCH_LENGTH / 2, h, y - PITCH_WIDTH / 2);
}

interface CameraView {
  target: THREE.Vector3;
  radius: number;
  azimuth: number;
  elevation: number;
}

// Stage preset derives from pos world(−16, 17, 21) looking at world(3, 0, 0).
const VIEWS: Record<BoardRendererOptions["mode"], CameraView> = {
  stage: { target: new THREE.Vector3(2, 0, 0), radius: 30, azimuth: 2.306, elevation: 0.62 },
  // fov 34 needs ~68 m of distance before the full 40×30 pitch fits a 16:10 frame
  // Mini/summary read TV-style: camera on the south touchline, attack left → right,
  // pitch axis-aligned so the 40×30 field fills a 16:10 frame without exposing
  // the ground-plane edge.
  mini: { target: new THREE.Vector3(0, 0, 0), radius: 62, azimuth: Math.PI / 2, elevation: 1.02 },
  replay: { target: new THREE.Vector3(5, 0, 0), radius: 25, azimuth: 2.306, elevation: 0.4 },
  summary: { target: new THREE.Vector3(0, 0, 0), radius: 56, azimuth: Math.PI / 2, elevation: 1.15 },
};

/* ------------------------------------------------------------------ */
/* Internal record types                                               */
/* ------------------------------------------------------------------ */

interface Tween {
  start: number;
  dur: number;
  ease: (t: number) => number;
  update: (k: number) => void;
  done?: () => void;
}

interface PieceEntry {
  data: RenderPiece;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  pitch: { x: number; y: number };
  facing: number;
  lift: number;
  hover: boolean;
  dragging: boolean;
}

interface LaneVis {
  lane: LaneEval;
  mat: THREE.MeshBasicMaterial;
  geo: THREE.BufferGeometry;
  chosen: boolean;
  baseOpacity: number;
  center: THREE.Vector3[];
  marker: THREE.Mesh | null;
  markerMat: THREE.MeshBasicMaterial | null;
  flow: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[];
  disposables: { geo: THREE.BufferGeometry; mat: THREE.Material }[];
}

interface Flourish {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshBasicMaterial;
  start: number;
  dur: number;
  update: (k: number) => void;
}

interface Playback {
  record: PlayRecord;
  opts: PlaybackOptions;
  simT: number;
  duration: number;
  nextBeat: number;
  holdUntil: number | null;
  laneFadeAtSim: number | null;
  cancelled: boolean;
}

/* ------------------------------------------------------------------ */
/* Lane geometry builders                                              */
/* ------------------------------------------------------------------ */

const LANE_SAMPLES = 18;

function laneCenterline(lane: LaneEval): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const isPass = lane.to !== null;
  for (let i = 0; i <= LANE_SAMPLES; i++) {
    const t = i / LANE_SAMPLES;
    const x = lane.origin.x + (lane.target.x - lane.origin.x) * t;
    const y = lane.origin.y + (lane.target.y - lane.origin.y) * t;
    const h = 0.04 + (isPass ? Math.sin(Math.PI * t) : 0);
    pts.push(setWorld(new THREE.Vector3(), x, y, h));
  }
  return pts;
}

/** Tapered ribbon (passes, arced) or chevron corridor (solo, flat). */
function laneGeometry(lane: LaneEval, center: THREE.Vector3[]): THREE.BufferGeometry {
  const dx = lane.target.x - lane.origin.x;
  const dy = lane.target.y - lane.origin.y;
  const len = Math.hypot(dx, dy) || 1;
  // Perpendicular in world XZ (pitch y maps to world z).
  const px = -dy / len;
  const pz = dx / len;
  const width = (t: number): number => (0.9 + (0.25 - 0.9) * t) / 2;
  const verts: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): void => {
    verts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    verts.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  };
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const vd = new THREE.Vector3();

  if (lane.to !== null) {
    for (let i = 0; i < LANE_SAMPLES; i++) {
      const t0 = i / LANE_SAMPLES;
      const t1 = (i + 1) / LANE_SAMPLES;
      const c0 = center[i];
      const c1 = center[i + 1];
      const w0 = width(t0);
      const w1 = width(t1);
      va.set(c0.x + px * w0, c0.y, c0.z + pz * w0);
      vb.set(c1.x + px * w1, c1.y, c1.z + pz * w1);
      vc.set(c1.x - px * w1, c1.y, c1.z - pz * w1);
      vd.set(c0.x - px * w0, c0.y, c0.z - pz * w0);
      quad(va, vb, vc, vd);
    }
  } else {
    // Corridor chevrons: forward-pointing V marks spaced along the lane.
    const count = Math.max(2, Math.floor(len / 1.5));
    const fx = dx / len;
    const fz = dy / len;
    const y = 0.04;
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const w = width(t);
      const cx = lane.origin.x + dx * t;
      const cz = lane.origin.y + dy * t;
      // Two slim wing triangles meeting at a forward tip.
      va.set(cx + fx * 0.45 - PITCH_LENGTH / 2, y, cz + fz * 0.45 - PITCH_WIDTH / 2); // tip
      vb.set(cx + fx * 0.1 - PITCH_LENGTH / 2, y, cz + fz * 0.1 - PITCH_WIDTH / 2); // inner notch
      vc.set(cx - fx * 0.25 + px * w - PITCH_LENGTH / 2, y, cz - fz * 0.25 + pz * w - PITCH_WIDTH / 2);
      vd.set(cx - fx * 0.25 - px * w - PITCH_LENGTH / 2, y, cz - fz * 0.25 - pz * w - PITCH_WIDTH / 2);
      verts.push(va.x, va.y, va.z, vb.x, vb.y, vb.z, vc.x, vc.y, vc.z);
      verts.push(va.x, va.y, va.z, vd.x, vd.y, vd.z, vb.x, vb.y, vb.z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  return geo;
}

/* ------------------------------------------------------------------ */
/* Renderer factory                                                    */
/* ------------------------------------------------------------------ */

export function createBoardRenderer(
  canvas: HTMLCanvasElement,
  options: BoardRendererOptions,
): IBoardRenderer {
  let pal: ThreePalette = readThreePalette();
  let disposed = false;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = null; // CSS parchment shows through

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 300);
  const preset = VIEWS[options.mode];
  // Fog band scales with the mode's camera distance: the pitch stays crisp,
  // the ground-plane rim melts into the page parchment.
  const fog = new THREE.Fog(pal.colors["--bg"].clone(), preset.radius * 1.15, preset.radius * 2.4);
  scene.fog = fog;
  const view: CameraView = {
    target: preset.target.clone(),
    radius: preset.radius,
    azimuth: preset.azimuth,
    elevation: preset.elevation,
  };

  // Lights: warm hemisphere sky + one low evening sun for long soft shadows.
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.position.set(-30, 16, -20);
  sun.castShadow = true;
  const shadowSize = options.mode === "mini" ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -45;
  sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 40;
  sun.shadow.camera.bottom = -40;
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 120;
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  scene.add(sun.target);

  const pitch = buildPitch(pal);
  scene.add(pitch.group);

  /* ----- pieces ----------------------------------------------------- */

  const pieces = new Map<string, PieceEntry>();
  const pieceGroup = new THREE.Group();
  scene.add(pieceGroup);

  const haloGeo = new THREE.TorusGeometry(1.08, 0.055, 8, 40);
  haloGeo.rotateX(Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    color: pal.colors["--gold"].clone(),
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.visible = false;
  scene.add(halo);

  const ballMat = new THREE.MeshStandardMaterial({
    color: pal.colors["--ink"].clone(),
    roughness: 0.6,
    metalness: 0.05,
    flatShading: true,
  });
  const ballMesh = new THREE.Mesh(ballGeometry(), ballMat);
  ballMesh.castShadow = true;
  ballMesh.visible = false;
  scene.add(ballMesh);

  const blobGeo = new THREE.CircleGeometry(0.65, 20);
  blobGeo.rotateX(-Math.PI / 2);
  const blobMat = new THREE.MeshBasicMaterial({
    color: pal.colors["--ink"].clone(),
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const dragBlob = new THREE.Mesh(blobGeo, blobMat);
  dragBlob.visible = false;
  scene.add(dragBlob);

  const teamColor = (team: RenderPiece["team"]): THREE.Color =>
    pal.colors[team === "attack" ? "--terracotta" : "--petrol"];

  /* ----- lanes & ghosts --------------------------------------------- */

  const laneGroup = new THREE.Group();
  scene.add(laneGroup);
  let lanes: LaneVis[] = [];

  const ghostGroup = new THREE.Group();
  scene.add(ghostGroup);
  let ghostMats: { mat: THREE.MeshBasicMaterial; base: number }[] = [];
  let ghostDisposables: { geo?: THREE.BufferGeometry; mat?: THREE.Material }[] = [];

  const flourishes: Flourish[] = [];

  /* ----- animation plumbing ----------------------------------------- */

  const tweens: Tween[] = [];
  let playback: Playback | null = null;
  let raf: number | null = null;
  let lastTick = 0;
  let driftPhase = 0;
  let lastInteraction = -Infinity;

  const addTween = (dur: number, ease: Tween["ease"], update: Tween["update"], done?: () => void): void => {
    tweens.push({ start: performance.now(), dur, ease, update, done });
    ensureLoop();
  };

  /* ----- interaction state ------------------------------------------ */

  const interactive = options.mode === "stage" && options.interactive === true;
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const orbit = { azOffset: 0, elOffset: 0, dolly: 1, velA: 0, velE: 0 };
  let orbiting: { pointerId: number; lastX: number; lastY: number; moved: boolean } | null = null;
  let drag: { id: string; pointerId: number; startX: number; startY: number; moved: boolean } | null = null;
  let hoverId: string | null = null;

  /* ----- temps (zero per-frame allocation) --------------------------- */

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();

  /* ----- loop management --------------------------------------------- */

  const reducedMotion =
    typeof window !== "undefined" &&
    (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

  const driftEnabled = (): boolean =>
    !reducedMotion && (options.mode === "mini" ? playback !== null : true);

  const liftsSettling = (): boolean => {
    for (const e of pieces.values()) {
      const target = liftTarget(e);
      if (Math.abs(e.lift - target) > 0.002) return true;
    }
    return false;
  };

  // Ambient pulses (halo, ghost breathe, lane dash) keep the loop alive — under
  // reduced motion they render one static frame instead.
  const ambientActive = (): boolean =>
    !reducedMotion && (halo.visible || ghostMats.length > 0 || lanes.some((l) => l.chosen));

  const loopNeeded = (): boolean =>
    !disposed &&
    (playback !== null ||
      tweens.length > 0 ||
      flourishes.length > 0 ||
      orbiting !== null ||
      drag !== null ||
      Math.abs(orbit.velA) + Math.abs(orbit.velE) > 1e-4 ||
      liftsSettling() ||
      driftEnabled() ||
      ambientActive());

  function ensureLoop(): void {
    if (disposed || raf !== null) return;
    lastTick = performance.now();
    raf = requestAnimationFrame(tick);
  }

  const scheduleFrame = ensureLoop; // one-shot renders ride the same rAF

  function tick(now: number): void {
    raf = null;
    if (disposed) return;
    // rAF timestamps can precede the performance.now() that scheduled the loop —
    // dt must never go negative or playback rewinds past frame 0.
    const dt = clamp((now - lastTick) / 1000, 0, 0.05);
    lastTick = now;
    step(now, dt);
    renderer.render(scene, camera);
    // step() may have re-entered ensureLoop() (setLanes/flourishes/tweens fired
    // from playback) and already scheduled the next frame — never double-book,
    // or each beat would spawn a permanent extra render chain.
    if (raf === null && loopNeeded()) raf = requestAnimationFrame(tick);
  }

  /* ----- pieces ------------------------------------------------------ */

  const liftTarget = (e: PieceEntry): number =>
    (e.data.selected ? 0.15 : 0) + (e.hover ? 0.06 : 0) + (e.dragging ? 0.3 : 0);

  function applyPieceTransform(e: PieceEntry): void {
    setWorld(e.mesh.position, e.pitch.x, e.pitch.y, e.lift);
    e.mesh.rotation.y = -e.facing;
  }

  function makePiece(data: RenderPiece): PieceEntry {
    const mat = new THREE.MeshStandardMaterial({
      color: teamColor(data.team).clone(),
      roughness: 0.85,
      metalness: 0.05,
      flatShading: true,
      emissive: pal.colors["--gold"].clone(),
      emissiveIntensity: data.selected ? 0.26 : 0,
    });
    const mesh = new THREE.Mesh(pieceGeometry(data.piece), mat);
    mesh.castShadow = true;
    mesh.userData.pieceId = data.id;
    const entry: PieceEntry = {
      data,
      mesh,
      mat,
      pitch: { x: data.pos.x, y: data.pos.y },
      facing: 0,
      lift: 0,
      hover: false,
      dragging: false,
    };
    applyPieceTransform(entry);
    mesh.scale.setScalar(0);
    addTween(260, easeOutCubic, (k) => mesh.scale.setScalar(k));
    pieceGroup.add(mesh);
    return entry;
  }

  function setPieces(next: RenderPiece[]): void {
    const seen = new Set<string>();
    for (const data of next) {
      seen.add(data.id);
      const existing = pieces.get(data.id);
      if (!existing) {
        pieces.set(data.id, makePiece(data));
        continue;
      }
      if (existing.data.piece !== data.piece) existing.mesh.geometry = pieceGeometry(data.piece);
      if (existing.data.team !== data.team) existing.mat.color.copy(teamColor(data.team));
      existing.mat.emissiveIntensity = data.selected ? 0.26 : 0;
      const moved =
        Math.abs(existing.pitch.x - data.pos.x) > 1e-4 || Math.abs(existing.pitch.y - data.pos.y) > 1e-4;
      if (moved && !existing.dragging) {
        if (playback !== null) {
          existing.pitch.x = data.pos.x;
          existing.pitch.y = data.pos.y;
        } else {
          const from = { ...existing.pitch };
          addTween(240, easeInOutCubic, (k) => {
            existing.pitch.x = from.x + (data.pos.x - from.x) * k;
            existing.pitch.y = from.y + (data.pos.y - from.y) * k;
            applyPieceTransform(existing);
          });
        }
      }
      existing.data = data;
      applyPieceTransform(existing);
    }
    for (const [id, entry] of pieces) {
      if (seen.has(id)) continue;
      pieces.delete(id);
      addTween(
        180,
        easeInOutCubic,
        (k) => entry.mesh.scale.setScalar(1 - k),
        () => {
          pieceGroup.remove(entry.mesh);
          entry.mat.dispose(); // geometry is shared, never disposed
        },
      );
    }
    scheduleFrame();
  }

  /* ----- lanes -------------------------------------------------------- */

  function disposeLanes(): void {
    for (const l of lanes) {
      l.geo.dispose();
      l.mat.dispose();
      for (const d of l.disposables) {
        d.geo.dispose();
        d.mat.dispose();
      }
    }
    lanes = [];
    laneGroup.clear();
  }

  function setLanes(next: LaneEval[], laneOpts?: { chosenLaneId?: string | null; dim?: boolean }): void {
    disposeLanes();
    const chosenId = laneOpts?.chosenLaneId ?? null;
    const dim = laneOpts?.dim === true;
    for (const lane of next) {
      if (!lane.exists) continue;
      const chosen = lane.id === chosenId;
      const baseOpacity = chosen ? (dim ? 0.45 : 0.95) : dim ? 0.22 : 0.5;
      const center = laneCenterline(lane);
      const geo = laneGeometry(lane, center);
      const mat = new THREE.MeshBasicMaterial({
        color: pal.colors[LANE_VAR[lane.color]].clone(),
        transparent: true,
        opacity: baseOpacity,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      laneGroup.add(mesh);
      const vis: LaneVis = {
        lane,
        mat,
        geo,
        chosen,
        baseOpacity,
        center,
        marker: null,
        markerMat: null,
        flow: [],
        disposables: [],
      };

      if (chosen) {
        // Rotating gold diamond marker at the lane target.
        const markerGeo = new THREE.OctahedronGeometry(0.3);
        const markerMat = new THREE.MeshBasicMaterial({
          color: pal.colors["--gold"].clone(),
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
        });
        const marker = new THREE.Mesh(markerGeo, markerMat);
        setWorld(marker.position, lane.target.x, lane.target.y, 0.62);
        laneGroup.add(marker);
        vis.marker = marker;
        vis.markerMat = markerMat;
        vis.disposables.push({ geo: markerGeo, mat: markerMat });
        // Forward dash-flow quads.
        for (let i = 0; i < 3; i++) {
          const dashGeo = new THREE.PlaneGeometry(0.7, 0.26);
          dashGeo.rotateX(-Math.PI / 2);
          const dashMat = new THREE.MeshBasicMaterial({
            color: pal.colors["--gold-soft"].clone(),
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          const dash = new THREE.Mesh(dashGeo, dashMat);
          dash.rotation.y = -Math.atan2(lane.target.y - lane.origin.y, lane.target.x - lane.origin.x);
          laneGroup.add(dash);
          vis.flow.push({ mesh: dash, mat: dashMat });
          vis.disposables.push({ geo: dashGeo, mat: dashMat });
        }
      }
      lanes.push(vis);
    }
    scheduleFrame();
  }

  function fadeLanesToDim(): void {
    const targets = lanes.map((l) => ({ mat: l.mat, from: l.mat.opacity, to: l.chosen ? 0.45 : 0.22 }));
    if (targets.length === 0) return;
    addTween(450, easeInOutCubic, (k) => {
      for (const t of targets) t.mat.opacity = t.from + (t.to - t.from) * k;
    });
  }

  /* ----- ghosts -------------------------------------------------------- */

  function disposeGhosts(): void {
    for (const d of ghostDisposables) {
      d.geo?.dispose();
      d.mat?.dispose();
    }
    ghostDisposables = [];
    ghostMats = [];
    ghostGroup.clear();
  }

  function setGhosts(ghosts: GhostPiece[]): void {
    disposeGhosts();
    for (const g of ghosts) {
      const pieceMat = new THREE.MeshBasicMaterial({
        color: pal.colors["--gold"].clone(),
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(pieceGeometry(g.piece), pieceMat);
      setWorld(mesh.position, g.pos.x, g.pos.y, 0);
      ghostGroup.add(mesh);
      ghostMats.push({ mat: pieceMat, base: 0.32 });
      ghostDisposables.push({ mat: pieceMat }); // geometry shared

      const ringGeo = new THREE.RingGeometry(Math.max(0.1, g.spread - 0.08), g.spread, 44);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: pal.colors["--gold"].clone(),
        transparent: true,
        opacity: 0.15,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      setWorld(ring.position, g.pos.x, g.pos.y, 0.03);
      ghostGroup.add(ring);
      ghostMats.push({ mat: ringMat, base: 0.15 });
      ghostDisposables.push({ geo: ringGeo, mat: ringMat });

      const dotGeo = new THREE.CircleGeometry(0.2, 16);
      dotGeo.rotateX(-Math.PI / 2);
      const dotMat = new THREE.MeshBasicMaterial({
        color: pal.colors["--gold"].clone(),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const dot = new THREE.Mesh(dotGeo, dotMat);
      setWorld(dot.position, g.pos.x, g.pos.y, 0.04);
      ghostGroup.add(dot);
      ghostDisposables.push({ geo: dotGeo, mat: dotMat });
    }
    scheduleFrame();
  }

  /* ----- beat flourishes ------------------------------------------------ */

  function addFlourish(
    geo: THREE.BufferGeometry,
    color: THREE.Color,
    at: Vec2,
    dur: number,
    update: (k: number, mesh: THREE.Mesh, mat: THREE.MeshBasicMaterial) => void,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: color.clone(),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    setWorld(mesh.position, at.x, at.y, 0.07);
    scene.add(mesh);
    flourishes.push({
      mesh,
      geo,
      mat,
      start: performance.now(),
      dur,
      update: (k) => update(k, mesh, mat),
    });
    update(0, mesh, mat); // set initial scale/opacity before the next render
    ensureLoop();
  }

  function beatFlourish(beat: Beat): void {
    const chosen = beat.lanes.find((l) => l.id === beat.chosenLaneId) ?? null;
    if (beat.realized && chosen) {
      const geo = new THREE.RingGeometry(0.8, 1.0, 36);
      geo.rotateX(-Math.PI / 2);
      addFlourish(geo, pal.colors["--gold"], chosen.target, 420, (k, mesh, mat) => {
        mesh.scale.setScalar(0.6 + easeOutCubic(k) * 2.1);
        mat.opacity = 0.85 * (1 - k);
      });
    } else if (beat.failedStage === "realize" && chosen) {
      const geo = new THREE.CircleGeometry(1.1, 26);
      geo.rotateX(-Math.PI / 2);
      addFlourish(geo, pal.colors["--terracotta"], chosen.target, 380, (k, mesh, mat) => {
        mesh.scale.setScalar(0.8 + k * 0.5);
        mat.opacity = 0.7 * (1 - k);
      });
    } else if (beat.failedStage === "perceive") {
      const missed = beat.lanes.find((l) => l.exists);
      if (missed) {
        const geo = new THREE.RingGeometry(0.86, 1.0, 36);
        geo.rotateX(-Math.PI / 2);
        addFlourish(geo, pal.colors["--ink-soft"], missed.target, 520, (k, mesh, mat) => {
          mesh.scale.setScalar(1.8 - easeOutCubic(k) * 1.3);
          mat.opacity = 0.55 * (1 - k);
        });
      }
    }
  }

  /* ----- playback -------------------------------------------------------- */

  function stopPlayback(): void {
    if (playback) playback.cancelled = true;
    playback = null;
  }

  function fireBeat(pb: Playback, beat: Beat): void {
    pb.opts.onBeat?.(beat);
    if (pb.opts.onlyBeatIndex == null) {
      setLanes(beat.lanes, { chosenLaneId: beat.chosenLaneId });
      pb.laneFadeAtSim = beat.t + 1.2;
    }
    beatFlourish(beat);
  }

  function applyFrame(pb: Playback): void {
    const frames = pb.record.frames;
    const fIdx = pb.simT / SIM_DT;
    const i0 = clamp(Math.floor(fIdx), 0, frames.length - 1);
    const i1 = Math.min(frames.length - 1, i0 + 1);
    const f = clamp(fIdx - i0, 0, 1);
    const a = frames[i0];
    const b = frames[i1];
    for (const [id, pa] of Object.entries(a.pieces)) {
      const entry = pieces.get(id);
      if (!entry) continue;
      const pb2 = b.pieces[id] ?? pa;
      entry.pitch.x = pa.x + (pb2.x - pa.x) * f;
      entry.pitch.y = pa.y + (pb2.y - pa.y) * f;
      entry.facing = lerpAngle(pa.facing, pb2.facing, f);
      applyPieceTransform(entry);
    }
    ballMesh.visible = true;
    setWorld(
      ballMesh.position,
      a.ball.x + (b.ball.x - a.ball.x) * f,
      a.ball.y + (b.ball.y - a.ball.y) * f,
      BALL_R + a.ball.h + (b.ball.h - a.ball.h) * f,
    );
    const carrierId = a.carrierId;
    if (carrierId && pieces.has(carrierId)) {
      const c = pieces.get(carrierId)!;
      halo.visible = true;
      setWorld(halo.position, c.pitch.x, c.pitch.y, 0.06);
    } else {
      halo.visible = false;
    }
  }

  function focusPointFor(pb: Playback): THREE.Vector3 | null {
    const { record, opts: pbOpts } = pb;
    if (pbOpts.onlyBeatIndex != null) {
      const beat = record.beats[pbOpts.onlyBeatIndex];
      if (beat) {
        const lane = beat.lanes.find((l) => l.id === beat.chosenLaneId) ?? beat.lanes[0];
        if (lane) {
          return setWorld(
            new THREE.Vector3(),
            (lane.origin.x + lane.target.x) / 2,
            (lane.origin.y + lane.target.y) / 2,
            0,
          );
        }
      }
    }
    if (pbOpts.focusPlayerId) {
      const att = record.setup.attackers.find((p) => p.playerId === pbOpts.focusPlayerId);
      if (att) return setWorld(new THREE.Vector3(), att.pos.x, att.pos.y, 0);
    }
    return null;
  }

  function playRecord(record: PlayRecord, pbOpts: PlaybackOptions): () => void {
    stopPlayback();
    const pb: Playback = {
      record,
      opts: pbOpts,
      simT: 0,
      duration: Math.max(SIM_DT, (record.frames.length - 1) * SIM_DT),
      nextBeat: 0,
      holdUntil: null,
      laneFadeAtSim: null,
      cancelled: false,
    };
    playback = pb;
    // Cinematic focus bias for clips (replay mode only).
    view.target.copy(preset.target);
    if (options.mode === "replay") {
      const focus = focusPointFor(pb);
      if (focus) view.target.lerp(focus, 0.6);
    }
    if (pbOpts.onlyBeatIndex != null) {
      const beat = record.beats[pbOpts.onlyBeatIndex];
      if (beat) setLanes(beat.lanes, { chosenLaneId: beat.chosenLaneId });
    }
    applyFrame(pb);
    ensureLoop();
    return () => {
      pb.cancelled = true;
      if (playback === pb) playback = null;
    };
  }

  function stepPlayback(now: number, dt: number): void {
    const pb = playback;
    if (!pb || pb.cancelled) return;
    if (pb.holdUntil !== null) {
      if (now < pb.holdUntil) return;
      pb.holdUntil = null;
      pb.simT = 0;
      pb.nextBeat = 0;
      pb.laneFadeAtSim = null;
      if (pb.opts.onlyBeatIndex == null) setLanes([]);
      else {
        const beat = pb.record.beats[pb.opts.onlyBeatIndex];
        if (beat) setLanes(beat.lanes, { chosenLaneId: beat.chosenLaneId });
      }
    }
    pb.simT = clamp(pb.simT + dt * pb.opts.speed, 0, pb.duration);
    const fIdx = pb.simT / SIM_DT;
    const beats = pb.record.beats;
    while (pb.nextBeat < beats.length && fIdx >= beats[pb.nextBeat].frameIndex) {
      fireBeat(pb, beats[pb.nextBeat]);
      pb.nextBeat += 1;
    }
    if (pb.laneFadeAtSim !== null && pb.simT >= pb.laneFadeAtSim) {
      pb.laneFadeAtSim = null;
      fadeLanesToDim();
    }
    applyFrame(pb);
    pb.opts.onProgress?.(pb.simT, pb.duration);
    if (pb.simT >= pb.duration) {
      if (pb.opts.loop) {
        pb.holdUntil = now + 600;
      } else {
        playback = null;
        pb.opts.onDone?.();
      }
    }
  }

  /* ----- camera ----------------------------------------------------------- */

  const followTmp = new THREE.Vector3();

  function updateCamera(dt: number): void {
    const now = performance.now();
    const interactingNow = orbiting !== null || drag !== null || now - lastInteraction < IDLE_RESUME_MS;
    if (driftEnabled() && !interactingNow) driftPhase += dt;
    // Stage playback: the camera target breathes toward the ball so the framing
    // follows the play, then eases home once the whistle goes.
    if (options.mode === "stage" && !interactingNow) {
      followTmp.copy(preset.target);
      if (playback && ballMesh.visible) followTmp.lerp(ballMesh.position, 0.42);
      followTmp.y = 0;
      view.target.lerp(followTmp, Math.min(1, dt * 2.0));
    }
    const driftAz = Math.sin((driftPhase * 1000 * TAU) / DRIFT_PERIOD) * DRIFT_AMP;
    const breathe = Math.sin((driftPhase * 1000 * TAU) / (DRIFT_PERIOD * 0.62)) * 0.3;
    const az = view.azimuth + orbit.azOffset + driftAz;
    // Only stage orbits, so only stage needs the tight elevation band.
    const elMax = options.mode === "stage" ? ORBIT_EL_MAX : 1.45;
    const el = clamp(view.elevation + orbit.elOffset, ORBIT_EL_MIN, elMax);
    const r = view.radius * orbit.dolly;
    camera.position.set(
      view.target.x + r * Math.cos(el) * Math.cos(az),
      view.target.y + r * Math.sin(el) + breathe,
      view.target.z + r * Math.cos(el) * Math.sin(az),
    );
    camera.lookAt(view.target);
  }

  /* ----- per-frame step ----------------------------------------------------- */

  function step(now: number, dt: number): void {
    // Tweens.
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      const k = clamp((now - tw.start) / tw.dur, 0, 1);
      tw.update(tw.ease(k));
      if (k >= 1) {
        tweens.splice(i, 1);
        tw.done?.();
      }
    }
    // Flourishes.
    for (let i = flourishes.length - 1; i >= 0; i--) {
      const fl = flourishes[i];
      const k = (now - fl.start) / fl.dur;
      if (k >= 1) {
        scene.remove(fl.mesh);
        fl.geo.dispose();
        fl.mat.dispose();
        flourishes.splice(i, 1);
      } else {
        fl.update(k);
      }
    }

    stepPlayback(now, dt);

    // Orbit inertia.
    if (orbiting === null && (Math.abs(orbit.velA) > 1e-4 || Math.abs(orbit.velE) > 1e-4)) {
      orbit.azOffset = clamp(orbit.azOffset + orbit.velA, -ORBIT_AZ_MAX, ORBIT_AZ_MAX);
      orbit.elOffset = clamp(
        orbit.elOffset + orbit.velE,
        ORBIT_EL_MIN - view.elevation,
        ORBIT_EL_MAX - view.elevation,
      );
      orbit.velA *= 0.9;
      orbit.velE *= 0.9;
    }

    // Lift settling (hover / selection / drag).
    for (const e of pieces.values()) {
      const target = liftTarget(e);
      if (Math.abs(e.lift - target) > 0.0005) {
        e.lift += (target - e.lift) * Math.min(1, dt * 12);
        applyPieceTransform(e);
      }
    }

    // Idle ball + halo track the carrier.
    if (playback === null) {
      let carrier: PieceEntry | null = null;
      for (const e of pieces.values()) if (e.data.carrier) carrier = e;
      if (carrier) {
        halo.visible = true;
        setWorld(halo.position, carrier.pitch.x, carrier.pitch.y, 0.06);
        ballMesh.visible = true;
        setWorld(ballMesh.position, Math.min(PITCH_LENGTH, carrier.pitch.x + 0.7), carrier.pitch.y, BALL_R);
      } else {
        halo.visible = false;
        ballMesh.visible = false;
      }
    }

    // Halo pulse.
    if (halo.visible)
      haloMat.opacity = reducedMotion ? 0.75 : 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(now * 0.0033));

    // Ghost breathe (6 s).
    if (ghostMats.length > 0 && !reducedMotion) {
      const breathe = Math.sin((now * TAU) / 6000);
      for (const g of ghostMats) g.mat.opacity = g.base * (1 + 0.18 * breathe);
    }

    // Chosen-lane dash flow + marker spin.
    for (const l of lanes) {
      if (!l.chosen) continue;
      if (l.marker) l.marker.rotation.y = now * 0.0016;
      for (let i = 0; i < l.flow.length; i++) {
        const phase = ((now * 0.00012 + i / l.flow.length) % 1 + 1) % 1;
        const seg = phase * (l.center.length - 1);
        const s0 = Math.floor(seg);
        const s1 = Math.min(l.center.length - 1, s0 + 1);
        tmpA.copy(l.center[s0]).lerp(l.center[s1], seg - s0);
        l.flow[i].mesh.position.set(tmpA.x, tmpA.y + 0.05, tmpA.z);
        l.flow[i].mat.opacity = 0.85 * Math.sin(Math.PI * phase);
      }
    }

    // Drag shadow blob follows the floated piece.
    if (drag !== null) {
      const e = pieces.get(drag.id);
      if (e) {
        dragBlob.visible = true;
        setWorld(dragBlob.position, e.pitch.x, e.pitch.y, 0.015);
      }
    } else {
      dragBlob.visible = false;
    }

    updateCamera(dt);
  }

  /* ----- pointer interaction ------------------------------------------------ */

  function toNdc(ev: PointerEvent): void {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.set(
      ((ev.clientX - rect.left) / rect.width) * 2 - 1,
      -(((ev.clientY - rect.top) / rect.height) * 2 - 1),
    );
  }

  function pickPiece(ev: PointerEvent): string | null {
    toNdc(ev);
    raycaster.setFromCamera(pointerNdc, camera);
    const meshes: THREE.Object3D[] = [];
    for (const e of pieces.values()) meshes.push(e.mesh);
    const hits = raycaster.intersectObjects(meshes, false);
    return hits.length > 0 ? (hits[0].object.userData.pieceId as string) : null;
  }

  function pickGround(ev: PointerEvent): Vec2 | null {
    toNdc(ev);
    raycaster.setFromCamera(pointerNdc, camera);
    if (!raycaster.ray.intersectPlane(groundPlane, tmpB)) return null;
    return {
      x: clamp(tmpB.x + PITCH_LENGTH / 2, 1, PITCH_LENGTH - 1),
      y: clamp(tmpB.z + PITCH_WIDTH / 2, 1, PITCH_WIDTH - 1),
    };
  }

  function setHover(id: string | null): void {
    if (hoverId === id) return;
    const prev = hoverId ? pieces.get(hoverId) : undefined;
    if (prev) prev.hover = false;
    hoverId = id;
    const next = id ? pieces.get(id) : undefined;
    if (next) next.hover = true;
    canvas.style.cursor = id ? "pointer" : "";
    ensureLoop();
  }

  function onPointerDown(ev: PointerEvent): void {
    if (!interactive) return;
    lastInteraction = performance.now();
    const id = pickPiece(ev);
    if (id) {
      drag = { id, pointerId: ev.pointerId, startX: ev.clientX, startY: ev.clientY, moved: false };
      canvas.setPointerCapture(ev.pointerId);
      const e = pieces.get(id);
      if (e) e.dragging = true;
    } else {
      orbiting = { pointerId: ev.pointerId, lastX: ev.clientX, lastY: ev.clientY, moved: false };
      canvas.setPointerCapture(ev.pointerId);
    }
    ensureLoop();
  }

  function onPointerMove(ev: PointerEvent): void {
    if (!interactive) return;
    if (drag && ev.pointerId === drag.pointerId) {
      lastInteraction = performance.now();
      if (Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY) > 3) drag.moved = true;
      if (drag.moved) {
        const pos = pickGround(ev);
        const e = pieces.get(drag.id);
        if (pos && e) {
          e.pitch.x = pos.x;
          e.pitch.y = pos.y;
          applyPieceTransform(e);
          options.onPieceDrag?.(drag.id, pos, false);
        }
      }
      return;
    }
    if (orbiting && ev.pointerId === orbiting.pointerId) {
      lastInteraction = performance.now();
      const dx = ev.clientX - orbiting.lastX;
      const dy = ev.clientY - orbiting.lastY;
      orbiting.lastX = ev.clientX;
      orbiting.lastY = ev.clientY;
      if (Math.abs(dx) + Math.abs(dy) > 1) orbiting.moved = true;
      const dA = dx * 0.005;
      const dE = dy * 0.004;
      orbit.azOffset = clamp(orbit.azOffset + dA, -ORBIT_AZ_MAX, ORBIT_AZ_MAX);
      orbit.elOffset = clamp(orbit.elOffset + dE, ORBIT_EL_MIN - view.elevation, ORBIT_EL_MAX - view.elevation);
      orbit.velA = dA;
      orbit.velE = dE;
      return;
    }
    setHover(playback === null ? pickPiece(ev) : null);
  }

  function onPointerUp(ev: PointerEvent): void {
    if (!interactive) return;
    lastInteraction = performance.now();
    if (drag && ev.pointerId === drag.pointerId) {
      const e = pieces.get(drag.id);
      if (e) e.dragging = false;
      if (drag.moved) {
        const pos = pickGround(ev);
        if (pos && e) {
          e.pitch.x = pos.x;
          e.pitch.y = pos.y;
          options.onPieceDrag?.(drag.id, pos, true);
        } else {
          options.onPieceDrag?.(drag.id, { x: e?.pitch.x ?? 0, y: e?.pitch.y ?? 0 }, true);
        }
      } else {
        options.onPiecePick?.(drag.id);
      }
      drag = null;
      ensureLoop();
      return;
    }
    if (orbiting && ev.pointerId === orbiting.pointerId) {
      if (!orbiting.moved) options.onPiecePick?.(null);
      orbiting = null;
      ensureLoop();
    }
  }

  function onWheel(ev: WheelEvent): void {
    if (!interactive) return;
    ev.preventDefault();
    lastInteraction = performance.now();
    orbit.dolly = clamp(orbit.dolly * (ev.deltaY > 0 ? 1.06 : 0.94), 0.85, 1.5);
    ensureLoop();
  }

  if (interactive) {
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
  }

  /* ----- theme ----------------------------------------------------------------- */

  function applyLights(): void {
    const skyColor = pal.colors["--bg"].clone().lerp(new THREE.Color(0xffffff), pal.isDark ? 0.1 : 0.35);
    hemi.color.copy(skyColor);
    hemi.groundColor.copy(pal.colors["--ink-soft"].clone().multiplyScalar(pal.isDark ? 0.5 : 0.65));
    hemi.intensity = pal.isDark ? 0.72 : 0.95;
    sun.color.set(pal.isDark ? 0xff9e63 : 0xffdfae);
    sun.intensity = pal.isDark ? 1.2 : 1.65;
  }
  applyLights();

  function refreshTheme(): void {
    pal = readThreePalette();
    fog.color.copy(pal.colors["--bg"]);
    pitch.refresh(pal);
    applyLights();
    for (const e of pieces.values()) {
      e.mat.color.copy(teamColor(e.data.team));
      e.mat.emissive.copy(pal.colors["--gold"]);
    }
    haloMat.color.copy(pal.colors["--gold"]);
    ballMat.color.copy(pal.colors["--ink"]);
    blobMat.color.copy(pal.colors["--ink"]);
    for (const l of lanes) {
      l.mat.color.copy(pal.colors[LANE_VAR[l.lane.color]]);
      l.markerMat?.color.copy(pal.colors["--gold"]);
      for (const f of l.flow) f.mat.color.copy(pal.colors["--gold-soft"]);
    }
    for (const g of ghostMats) g.mat.color.copy(pal.colors["--gold"]);
    scheduleFrame();
  }

  const themeObserver = new MutationObserver(refreshTheme);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  /* ----- sizing ----------------------------------------------------------------- */

  function resize(): void {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    camera.updateProjectionMatrix();
    scheduleFrame();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();
  updateCamera(0);
  scheduleFrame();

  /* ----- projection --------------------------------------------------------------- */

  function projectToScreen(p: Vec2): { x: number; y: number } | null {
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    setWorld(tmpA, p.x, p.y, 0);
    tmpB.copy(tmpA).applyMatrix4(camera.matrixWorldInverse);
    if (tmpB.z > -0.01) return null; // behind (or on) the camera plane
    tmpA.project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((tmpA.x + 1) / 2) * rect.width,
      y: ((1 - tmpA.y) / 2) * rect.height,
    };
  }

  /* ----- dispose ------------------------------------------------------------------ */

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    stopPlayback();
    if (raf !== null) cancelAnimationFrame(raf);
    raf = null;
    // Flush pending done-callbacks (piece-removal tweens dispose materials there).
    for (const tw of tweens) tw.done?.();
    tweens.length = 0;
    resizeObserver.disconnect();
    themeObserver.disconnect();
    if (interactive) {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.style.cursor = "";
    }
    disposeLanes();
    disposeGhosts();
    for (const fl of flourishes) {
      scene.remove(fl.mesh);
      fl.geo.dispose();
      fl.mat.dispose();
    }
    flourishes.length = 0;
    for (const e of pieces.values()) e.mat.dispose(); // shared geometry stays cached
    pieces.clear();
    haloGeo.dispose();
    haloMat.dispose();
    ballMat.dispose(); // ball geometry is shared
    blobGeo.dispose();
    blobMat.dispose();
    // Pitch owns its own geometries; materials are shared across its meshes.
    const pitchMats = new Set<THREE.Material>();
    pitch.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        (obj.geometry as THREE.BufferGeometry).dispose();
        const m = obj.material as THREE.Material | THREE.Material[];
        if (Array.isArray(m)) m.forEach((mm) => pitchMats.add(mm));
        else pitchMats.add(m);
      }
    });
    for (const m of pitchMats) m.dispose();
    sun.shadow.map?.dispose(); // lazily-allocated render target survives renderer.dispose()
    renderer.dispose();
    // NOTE: never forceContextLoss() here — React StrictMode remounts reuse the
    // same canvas, and a force-lost context on it can never be re-acquired.
  }

  return {
    setPieces,
    setLanes,
    setGhosts,
    playRecord,
    stopPlayback,
    refreshTheme,
    resize,
    projectToScreen,
    dispose,
  };
}
