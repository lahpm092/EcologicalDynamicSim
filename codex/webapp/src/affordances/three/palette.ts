import * as THREE from "three";
import { PALETTE_VARS, readPalette, type PaletteVar } from "../types";

/** Live CSS palette converted to THREE colors, plus the active theme flag. */
export interface ThreePalette {
  colors: Record<PaletteVar, THREE.Color>;
  isDark: boolean;
}

const FALLBACK: Record<PaletteVar, string> = {
  "--bg": "#EFE6D6",
  "--bg-2": "#E7DAC4",
  "--panel": "#F5EEE1",
  "--panel-2": "#EADCC5",
  "--border": "#D8C6A8",
  "--border-strong": "#BCA681",
  "--ink": "#2E2416",
  "--ink-soft": "#6B583E",
  "--ink-faint": "#9A876B",
  "--terracotta": "#B4552D",
  "--petrol": "#2C5A5A",
  "--gold": "#C08A2D",
  "--gold-soft": "#D9B872",
  "--lane-green": "#5C7A3A",
  "--lane-yellow": "#C0912F",
  "--lane-red": "#A63E28",
};

/** Read the live CSS vars into THREE.Color space (sRGB-managed by three). */
export function readThreePalette(): ThreePalette {
  const raw = readPalette();
  const colors = {} as Record<PaletteVar, THREE.Color>;
  for (const v of PALETTE_VARS) colors[v] = new THREE.Color(raw[v] || FALLBACK[v]);
  return { colors, isDark: document.documentElement.dataset.theme === "dark" };
}
