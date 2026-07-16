import * as THREE from "three";
import { PITCH_LENGTH, PITCH_WIDTH, PROGRESS_X, type Vec2 } from "../types";
import type { ThreePalette } from "./palette";

// The parchment diorama ground: a gently faceted plane, ink field markings,
// a gold dashed progression line and whisper-quiet mowing bands.

const GROUND_W = 74;
const GROUND_D = 56;
const SEG_X = 26;
const SEG_Z = 20;
const FLAT_HALF_X = 22; // 44 m flat rect around the 40 m pitch
const FLAT_HALF_Z = 17; // 34 m
const LINE_W = 0.12;
const LINE_H = 0.02;

/** pitch coords (x along attack axis, y across) → world (y up). */
export function pitchToWorld(p: Vec2, h = 0): THREE.Vector3 {
  return new THREE.Vector3(p.x - PITCH_LENGTH / 2, h, p.y - PITCH_WIDTH / 2);
}

/** Deterministic hash → [0,1). Same faceting on every load. */
function hash01(i: number): number {
  let x = (i + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function groundColor(pal: ThreePalette): THREE.Color {
  return pal.colors["--bg-2"].clone().lerp(pal.colors["--panel-2"], 0.5);
}

function buildGroundGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(GROUND_W, GROUND_D, SEG_X, SEG_Z);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    if (Math.abs(x) <= FLAT_HALF_X && Math.abs(z) <= FLAT_HALF_Z) continue;
    // Fade the displacement in from the flat rect toward the rim.
    const spill = Math.max(Math.abs(x) - FLAT_HALF_X, Math.abs(z) - FLAT_HALF_Z);
    const amp = 0.18 * Math.min(1, spill / 6);
    pos.setY(i, (hash01(i) * 2 - 1) * amp);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Thin ink line as a flat box, from pitch point a to pitch point b. */
function lineBetween(a: Vec2, b: Vec2, mat: THREE.Material, width = LINE_W): THREE.Mesh {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const geo = new THREE.BoxGeometry(len + width, LINE_H, width);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(pitchToWorld({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, LINE_H / 2));
  mesh.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
  return mesh;
}

export interface PitchHandle {
  group: THREE.Group;
  refresh(pal: ThreePalette): void;
}

export function buildPitch(pal: ThreePalette): PitchHandle {
  const group = new THREE.Group();

  const groundMat = new THREE.MeshStandardMaterial({
    color: groundColor(pal),
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
  });
  const ground = new THREE.Mesh(buildGroundGeometry(), groundMat);
  ground.receiveShadow = true;
  group.add(ground);

  // Mowing bands: alternating 4 m strips, ~4% luminance apart, shadow-lit.
  const bandMat = new THREE.MeshStandardMaterial({
    color: groundColor(pal).multiplyScalar(pal.isDark ? 1.06 : 0.96),
    roughness: 0.95,
    metalness: 0,
    transparent: true,
    opacity: 0.55,
  });
  for (let x = 4; x < PITCH_LENGTH; x += 8) {
    const geo = new THREE.PlaneGeometry(4, PITCH_WIDTH);
    geo.rotateX(-Math.PI / 2);
    const band = new THREE.Mesh(geo, bandMat);
    band.position.copy(pitchToWorld({ x: x + 2, y: PITCH_WIDTH / 2 }, 0.005));
    band.receiveShadow = true;
    group.add(band);
  }

  const inkMat = new THREE.MeshBasicMaterial({
    color: pal.colors["--ink-soft"],
    transparent: true,
    opacity: 0.62,
  });
  const goldMat = new THREE.MeshBasicMaterial({
    color: pal.colors["--gold"],
    transparent: true,
    opacity: 0.92,
  });

  // Outer boundary of the 40×30 pitch.
  group.add(lineBetween({ x: 0, y: 0 }, { x: PITCH_LENGTH, y: 0 }, inkMat));
  group.add(lineBetween({ x: 0, y: PITCH_WIDTH }, { x: PITCH_LENGTH, y: PITCH_WIDTH }, inkMat));
  group.add(lineBetween({ x: 0, y: 0 }, { x: 0, y: PITCH_WIDTH }, inkMat));
  group.add(lineBetween({ x: PITCH_LENGTH, y: 0 }, { x: PITCH_LENGTH, y: PITCH_WIDTH }, inkMat));

  // Attacking penalty box: 13 m wide × 9 m deep, centered on the goal.
  const boxY0 = PITCH_WIDTH / 2 - 6.5;
  const boxY1 = PITCH_WIDTH / 2 + 6.5;
  const boxX = PITCH_LENGTH - 9;
  group.add(lineBetween({ x: boxX, y: boxY0 }, { x: boxX, y: boxY1 }, inkMat));
  group.add(lineBetween({ x: boxX, y: boxY0 }, { x: PITCH_LENGTH, y: boxY0 }, inkMat));
  group.add(lineBetween({ x: boxX, y: boxY1 }, { x: PITCH_LENGTH, y: boxY1 }, inkMat));

  // Goal frame at x = 40: two posts + crossbar, slim ink cylinders.
  const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.44, 6);
  const barGeo = new THREE.CylinderGeometry(0.07, 0.07, 7.3, 6);
  const postA = new THREE.Mesh(postGeo, inkMat);
  postA.position.copy(pitchToWorld({ x: PITCH_LENGTH, y: PITCH_WIDTH / 2 - 3.65 }, 1.22));
  const postB = new THREE.Mesh(postGeo, inkMat);
  postB.position.copy(pitchToWorld({ x: PITCH_LENGTH, y: PITCH_WIDTH / 2 + 3.65 }, 1.22));
  const bar = new THREE.Mesh(barGeo, inkMat);
  bar.position.copy(pitchToWorld({ x: PITCH_LENGTH, y: PITCH_WIDTH / 2 }, 2.44));
  bar.rotation.x = Math.PI / 2;
  group.add(postA, postB, bar);

  // Quarter-arc flavor line at the defensive edge.
  const arcGeo = new THREE.RingGeometry(5.4, 5.4 + LINE_W, 24, 1, -Math.PI / 4, Math.PI / 2);
  arcGeo.rotateX(-Math.PI / 2);
  const arc = new THREE.Mesh(arcGeo, inkMat);
  arc.position.copy(pitchToWorld({ x: 0, y: PITCH_WIDTH / 2 }, LINE_H));
  group.add(arc);

  // Progression line at x = 32: gold, dashed, slightly wider — the finish line.
  const DASH = 1.1;
  const GAP = 0.75;
  for (let y = 0.2; y + DASH <= PITCH_WIDTH; y += DASH + GAP) {
    group.add(lineBetween({ x: PROGRESS_X, y }, { x: PROGRESS_X, y: y + DASH }, goldMat, 0.2));
  }

  const refresh = (next: ThreePalette): void => {
    groundMat.color.copy(groundColor(next));
    bandMat.color.copy(groundColor(next).multiplyScalar(next.isDark ? 1.06 : 0.96));
    inkMat.color.copy(next.colors["--ink-soft"]);
    goldMat.color.copy(next.colors["--gold"]);
  };

  return { group, refresh };
}
