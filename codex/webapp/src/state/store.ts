import { create } from "zustand";
import type { Constraints } from "../contract/types";

export type ScreenId = "roster" | "scenario" | "montecarlo" | "prescription" | "closedloop" | "affordances";
export type Theme = "light" | "dark";

interface AppState {
  screen: ScreenId;
  selectedPlayerId: string | null;
  constraints: Partial<Constraints>;
  theme: Theme;
  setScreen: (s: ScreenId) => void;
  selectPlayer: (id: string | null) => void;
  setConstraint: <K extends keyof Constraints>(k: K, v: Constraints[K]) => void;
  toggleTheme: () => void;
}

export const useStore = create<AppState>((set) => ({
  screen: "roster",
  selectedPlayerId: null,
  constraints: {},
  theme: (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches) ? "dark" : "light",
  setScreen: (screen) => set({ screen }),
  selectPlayer: (selectedPlayerId) => set({ selectedPlayerId }),
  setConstraint: (k, v) => set((s) => ({ constraints: { ...s.constraints, [k]: v } })),
  toggleTheme: () => set((s) => ({ theme: s.theme === "dark" ? "light" : "dark" })),
}));
