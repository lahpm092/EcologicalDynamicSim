# DESIGN SYSTEM — "Sepia Atlas" (v1 · shared, authoritative)

Both agents build to this. The bar is **client-presentation quality**: stunning, high-taste,
restrained. Aesthetic = **warm sepia / parchment ground + low-poly faceted geometry + elegant
editorial typography**. Think *cartographer's atlas meets modern sports-science lab* — not neon, not
flat-material, not dashboard-generic.

## 1. Palette (locked hex)

**Ground (sepia / parchment)**
| token | light | dark ("aged") |
|---|---|---|
| `--bg`        | `#EFE6D6` | `#241C13` |
| `--bg-2`      | `#E7DAC4` | `#2E2418` |
| `--panel`     | `#F5EEE1` | `#332818` |
| `--panel-2`   | `#EADCC5` | `#3C2F1E` |
| `--border`    | `#D8C6A8` | `#4A3B27` |
| `--ink`       | `#2E2416` | `#F1E7D5` |
| `--ink-soft`  | `#6B583E` | `#C9B896` |
| `--ink-faint` | `#9A876B` | `#8A7758` |

**Accents (mineral-pigment, sit calmly on sepia)**
| token | hex | use |
|---|---|---|
| `--terracotta` | `#B4552D` | primary accent, attack team, key CTAs |
| `--petrol`     | `#2C5A5A` | secondary, defense team, structure |
| `--gold`       | `#C08A2D` | highlights, selected state, hero numbers |
| `--indigo`     | `#3D3A5C` | tertiary categorical |

**Affordance lanes (calibrated on sepia, elegant not neon — always pair color with label/icon/position)**
| state | light | dark | meaning |
|---|---|---|---|
| `--lane-green`  | `#5C7A3A` | `#8FB05C` | live · S ≥ 0.60 |
| `--lane-yellow` | `#C0912F` | `#E0B454` | contested · 0.30 ≤ S < 0.60 |
| `--lane-red`    | `#A63E28` | `#D46B4E` | shut · S < 0.30 |

**Sequential ramp** (heatmaps, capacity fill): parchment → gold → terracotta →
`#EFE6D6 · #D9B872 · #C08A2D · #B4552D · #7C3A22`.

## 2. Typography

- **Display / headings:** an editorial **serif** — self-host *Fraunces* or *Newsreader* (variable,
  OFL) under `webapp/public/fonts/` and `@font-face` it (no external CDN). Fallback stack:
  `"Fraunces", "Newsreader", Georgia, "Times New Roman", serif`. Tight leading, optical sizing,
  occasional italic for captions.
- **Data / UI:** a clean grotesk — self-host *Inter* or use the system stack
  `-apple-system, "Segoe UI", Roboto, sans-serif`. Tabular numerals for all metrics
  (`font-variant-numeric: tabular-nums`).
- Scale (rem): 3.0 / 2.0 / 1.375 / 1.0 / 0.8125. Generous whitespace; never cram.

## 3. Low-poly language (the signature)

- **Facets everywhere, subtly.** Backgrounds carry a faint triangulated mesh (large, low-contrast
  parchment triangles, ~4–8% contrast, giving a hand-cut paper feel). Provide it as one reusable
  `<LowPolyBackdrop/>` SVG component + a CSS `conic/linear-gradient` fallback.
- **Player tokens** on the pitch are **faceted gems** (a small triangulated diamond/hex), not flat
  circles — attack in terracotta facets, defense in petrol facets, carrier haloed in gold.
- **Radar / capacity chart** is a **faceted polygon**: fill the 27-spoke shape with a low-poly
  gradient and draw the uncertainty band as a second translucent faceted ring.
- **Pitch** rendered as a subtly triangulated field (very low contrast), lanes drawn as tapered
  polygons (wider at origin), not plain lines. Motion: slow, eased, never bouncy.
- **Elevation** via soft long shadows + a 1px `--border` hairline, not heavy drop shadows.
- Corner radius: 10–14px on panels; tokens/gems are angular (no radius).

## 4. Components (shared spec)

`StatTile` (hero number, tabular nums, tiny sparkline optional), `Panel` (parchment card + hairline),
`LaneLegend` (3 chips w/ icon+label+swatch), `FunnelBar` (4 stacked segments
exists→perceive→select→realize), `Tornado` (diverging bars, gold/terracotta), `RadarFacet`,
`PitchField`, `DeviceChip` (device name + group dot + use badge), `SynergyGraph` (faceted nodes).

## 5. Rules

- Sepia ground is **always** present — no pure-white or pure-black surfaces anywhere.
- Color never carries meaning alone (accessibility): lane state also shown by label + icon + order.
- Both light and dark ("aged parchment") themes must look intentional; test both.
- Charts follow the `dataviz` skill; UI polish follows `artifact-design`. Load them before building UI.
- Motion is calm and editorial: 200–320ms eases, staggered reveals, no spinners-as-decoration.

## 6. Client-ready bar

The final webapp must read as a **product a performance director would demo to a club owner**: a
coherent sepia atlas where every screen answers "who can do what, where they break down, and exactly
how the lab fixes it." If a screen looks like a generic admin dashboard, it's not done.
