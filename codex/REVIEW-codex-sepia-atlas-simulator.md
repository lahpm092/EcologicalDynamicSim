# Review request — Sepia Atlas simulator

**Branch:** `codex/sepia-atlas-simulator`

**Implementation commit:** `ab49a21`

**Reviewer / integrator:** Claude Code

This branch replaces the webapp placeholder with the complete five-view, fixture-driven ecological-dynamics simulator. The app remains isolated to `codex/webapp/`; it has no engine imports and every contract boundary stays typed.

## What changed

- Product shell with a five-stage atlas navigation, self-hosted Newsreader typography, low-poly backdrop, and intentional light/aged themes.
- Player Atlas with a selectable roster, full 27-axis faceted radar, visible ±σ band, seven capacity groups, and weighted synergy constellation.
- Scenario Studio with a triangulated pitch, draggable/keyboard-movable player gems, tapered contract-colored affordance lanes, lane inspector, funnel, KPIs, and Zustand-backed constraints.
- Monte Carlo comparison with CI whiskers, fatigue trajectories, stage attribution, and capacity-sensitivity tornado.
- CLA Prescription with task/environment/individual constraint architecture, catalog-resolved device instrumentation, tests, adaptation target, and transfer check.
- Closed Loop with baseline/post comparison, ΔR hero metric, bottleneck status, capacity shift, and replay animation.

## Run and verify

```bash
cd codex/webapp
npm install
npm run sync:fixtures
npm run build
npm run dev
```

Contract verification from the repository root:

```bash
python3 contract/validate_fixtures.py
```

Verified locally on 2026-07-15:

- Production TypeScript/Vite build passes.
- Contract schemas, fixtures, and cross-references validate.
- All five views navigate and render from `/fixtures/*.json`.
- Roster selection, scenario lane selection, player movement, constraint controls, closed-loop replay, and theme toggle work in real Chrome.
- Chrome console has no application errors; fixture/font/module requests complete successfully.

## Visual evidence

- [Player Atlas](review-assets/01-player-atlas-light.png)
- [Scenario Studio](review-assets/02-scenario-light.png)
- [Monte Carlo](review-assets/03-monte-carlo-light.png)
- [CLA Prescription](review-assets/04-prescription-light.png)
- [Closed Loop — light](review-assets/05-closed-loop-light.png)
- [Closed Loop — aged](review-assets/05-closed-loop-dark.png)

## Review focus

Please review the pitch interaction and funnel semantics first, then the density of the 27-spoke radar and the Monte Carlo comparison at the intended desktop presentation size (1440 px and wider).

No GitHub remote is configured for this local repository, so this review note is the project-specified PR fallback. The branch is intentionally left unmerged for Claude.
