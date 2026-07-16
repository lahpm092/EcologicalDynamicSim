import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PieceKind } from "../types";

// Low-poly chess pieces built from 8-segment lathe profiles plus signature
// accents. Geometries are cached at module level and shared across renderer
// instances — never dispose them per-instance.

const RADIAL = 8;
const BASE_R = 0.9;

const cache = new Map<PieceKind, THREE.BufferGeometry>();
let ball: THREE.BufferGeometry | null = null;

/** Non-indexed, position+normal only — keeps mergeGeometries happy and lets
 *  flatShading facet crisply. */
function prep(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = geo.index ? geo.toNonIndexed() : geo;
  if (out !== geo) geo.dispose();
  for (const name of Object.keys(out.attributes)) {
    if (name !== "position" && name !== "normal") out.deleteAttribute(name);
  }
  return out;
}

function lathe(points: [number, number][]): THREE.BufferGeometry {
  const profile = points.map(([r, y]) => new THREE.Vector2(r, y));
  return prep(new THREE.LatheGeometry(profile, RADIAL));
}

function box(w: number, h: number, d: number): THREE.BufferGeometry {
  return prep(new THREE.BoxGeometry(w, h, d));
}

/** Shared plinth + tapering body up to `neck` height/radius. */
function bodyProfile(height: number, neckR: number): [number, number][] {
  return [
    [0, 0],
    [BASE_R, 0],
    [BASE_R, 0.16],
    [BASE_R * 0.78, 0.3],
    [BASE_R * 0.52, height * 0.42],
    [neckR, height * 0.78],
    [neckR * 1.12, height * 0.84],
  ];
}

function buildPawn(): THREE.BufferGeometry {
  const h = 2.0;
  const body = lathe([...bodyProfile(h, 0.3), [0.44, h * 0.9], [0.3, h], [0, h]]);
  return body;
}

function buildRook(): THREE.BufferGeometry {
  const h = 2.6;
  const body = lathe([
    ...bodyProfile(h, 0.42),
    [0.58, h * 0.86],
    [0.58, h - 0.3],
    [0.5, h - 0.3],
    [0.5, h - 0.34],
    [0, h - 0.34],
  ]);
  const parts = [body];
  // Four crenellation teeth around the rim.
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const tooth = box(0.34, 0.34, 0.24);
    tooth.rotateY(-angle);
    tooth.translate(Math.cos(angle) * 0.42, h - 0.17, Math.sin(angle) * 0.42);
    parts.push(tooth);
  }
  return mergeGeometries(parts, false);
}

function buildKnight(): THREE.BufferGeometry {
  const h = 2.8;
  const body = lathe([...bodyProfile(h * 0.8, 0.36), [0.4, h * 0.72], [0, h * 0.72]]);
  // Angular head prism — abstract horse suggestion, leaning ~30° toward +x.
  const head = prep(new THREE.CylinderGeometry(0.16, 0.42, 1.0, 4));
  head.rotateY(Math.PI / 4);
  head.rotateZ(-Math.PI / 6);
  head.translate(0.16, h * 0.72 + 0.24, 0);
  const muzzle = box(0.5, 0.24, 0.3);
  muzzle.rotateZ(-Math.PI / 6);
  muzzle.translate(0.5, h - 0.45, 0);
  return mergeGeometries([body, head, muzzle], false);
}

function buildBishop(): THREE.BufferGeometry {
  const h = 3.0;
  const body = lathe([...bodyProfile(h, 0.32), [0.42, h * 0.86], [0, h * 0.86]]);
  const mitre = prep(new THREE.ConeGeometry(0.4, 0.56, RADIAL));
  mitre.translate(0, h * 0.86 + 0.14, 0);
  const tip = prep(new THREE.SphereGeometry(0.11, 6, 4));
  tip.translate(0, h - 0.11, 0);
  return mergeGeometries([body, mitre, tip], false);
}

function buildQueen(): THREE.BufferGeometry {
  const h = 3.4;
  const body = lathe([
    ...bodyProfile(h, 0.34),
    [0.5, h * 0.88],
    [0.34, h * 0.94],
    [0, h * 0.94],
  ]);
  // Coronet: a closed diamond-profile lathe ring — 8 facets read as a low
  // zigzag crown without exposing backfaces from above.
  const coronet = lathe([
    [0.3, 0],
    [0.48, 0.12],
    [0.48, 0.22],
    [0.3, 0.34],
    [0.3, 0],
  ]);
  coronet.translate(0, h - 0.34, 0);
  const orb = prep(new THREE.SphereGeometry(0.12, 6, 4));
  orb.translate(0, h - 0.12, 0);
  return mergeGeometries([body, coronet, orb], false);
}

function buildKing(): THREE.BufferGeometry {
  const h = 3.6;
  const body = lathe([
    ...bodyProfile(h, 0.34),
    [0.5, h * 0.88],
    [0.3, h * 0.92],
    [0, h * 0.92],
  ]);
  // Cross finial from two slim boxes.
  const upright = box(0.12, 0.5, 0.12);
  upright.translate(0, h - 0.25, 0);
  const arm = box(0.34, 0.12, 0.12);
  arm.translate(0, h - 0.22, 0);
  return mergeGeometries([body, upright, arm], false);
}

const BUILDERS: Record<PieceKind, () => THREE.BufferGeometry> = {
  pawn: buildPawn,
  rook: buildRook,
  knight: buildKnight,
  bishop: buildBishop,
  queen: buildQueen,
  king: buildKing,
};

export function pieceGeometry(kind: PieceKind): THREE.BufferGeometry {
  let geo = cache.get(kind);
  if (!geo) {
    geo = BUILDERS[kind]();
    geo.computeBoundingSphere();
    cache.set(kind, geo);
  }
  return geo;
}

/** Low-poly ball: icosahedron r 0.45, detail 1. Shared, never disposed. */
export function ballGeometry(): THREE.BufferGeometry {
  if (!ball) ball = prep(new THREE.IcosahedronGeometry(0.45, 1));
  return ball;
}
