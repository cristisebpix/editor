# Parity audit — 3dhome editor (2026-06-02)

Automated scan + API checks. **Manual visual QA** still required in the browser (checklist below).

## Automated results

| Check | Result |
|-------|--------|
| `apps/editor` unit tests (scene API) | ✅ 8/8 pass |
| `packages/nodes` unit tests | ⚠️ 110 pass, 3 fail (spawn presentation icon parity) |
| Dev server `http://127.0.0.1:3002/api/health` | ✅ 200 (when running) |
| Pascal CDN `/icons/wall.png` | ✅ 200 |
| Pascal CDN variant PNGs (`door-french.png`, `stairs-spiral.png`) | ❌ not found (SVG fallbacks used) |
| `@pascal-app/nodes` in `transpilePackages` | ✅ (live source in dev) |

## Inventory counts (OSS)

| Area | Count | Notes |
|------|-------|-------|
| **Catalog items** (`CATALOG_ITEMS`) | **110** | furniture 49, appliance 22, kitchen 14, outdoor 15, bathroom 10 |
| **Material swatches** (`MATERIAL_CATALOG`) | **65** | wood 20, flooring 24, roof 4, other 17 |
| **Furniture categories** (Furniture tab) | **5** | → filters Items tab |
| **Build door variants** | 10 | + normalize seed on activate |
| **Build window variants** | 9 | hopper in schema, **not** in Build rail |
| **Build stair variants** | 3 | |
| **Build roof variants** | 7 | |
| **Build column presets** | 14 | matches `COLUMN_PRESETS` |
| **Build fence presets** | 15 | slat 6, rail 4, privacy 5 |
| **Build roof accessories** | 6 | no sub-variants |
| **Structure (single tile)** | 7 | wall, slab, ceiling, zone, spawn, shelf, elevator |

## Sidebar tabs

| Tab | Status | Gap vs editor.pascal.app |
|-----|--------|-------------------------|
| Build | ✅ | No wall/slab style presets; tile PNGs often missing on CDN |
| Furniture | ✅ | Category → Items only (no room-type presets) |
| Items | ⚠️ | No `functionTree`; Community/Mine empty without API |
| Scene | ✅ | Built-in hierarchy |
| Search | ✅ | Opens command palette (not inline search UI) |
| Studio | ⚠️ | Preview + shading only; no cloud renders |
| Chat | ❌ | Placeholder |
| Settings | ✅ | Save/import/export |

## Placement & preview (structural)

| Tool | Placed model uses variant | Plan/ghost preview |
|------|---------------------------|-------------------|
| Door | ✅ `buildDoorPlacementSeed` | ✅ sized cursor + transient draft |
| Window | ✅ `buildWindowPlacementSeed` | ✅ sized cursor + transient draft |
| Stair | ✅ `toolDefaults.stair` | ✅ straight/curved/spiral ghost |
| Roof | ✅ `toolDefaults.roof` | ⚠️ footprint hint only (not true roof mesh) |
| Column | ✅ `presetId` | ⚠️ sphere cursor only |
| Fence | ✅ full fence fields | ⚠️ bar preview (height/thickness), not slat/rail mesh |
| Roof accessories | ✅ tools work | ⚠️ no Build sub-presets; add via roof context |
| Wall/slab/ceiling/zone/… | — | OSS single behavior per tool |

## Materials & paint

| Feature | Status |
|---------|--------|
| Paint mode in Build | ✅ |
| Library swatches | ✅ 65 presets |
| Custom color | ✅ via `MaterialPicker` |
| Paint targets | wall, roof, stair, fence, column, slab, ceiling, shelf, chimney, dormer, vents |
| Texture maps via `/material/*` rewrite | ✅ needs network to `editor.pascal.app` |
| Item/furniture materials | ⚠️ per-asset GLB materials, not paint library |

## Furniture & objects

| Feature | Status |
|---------|--------|
| Place from catalog | ✅ |
| Category filters | ✅ 5 categories |
| Placement tags (floor/wall/…) | ✅ chips in Items panel |
| Library / Community / Mine | ⚠️ only Library populated in OSS |
| Remote GLB URLs (Supabase) | ⚠️ requires internet; no offline bundle |
| AI “Generate item” tile | ❌ community only |

## Cannot replicate without Pascal backend

- AI Chat / `furnish_room` agent
- `functionTree` taxonomy + thousands of assets
- Room layout presets
- Cloud Studio render jobs & share links
- User profiles, featured scenes, uploads to Community/Mine
- Google Maps site address search (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`)

## Manual visual QA checklist

Run with dev server on port **3002**, hard-refresh after pulls.

1. **Build → Door French** — hover wall: wide draft; place: glass double-leaf door in 3D.
2. **Build → Window Bay** — wider draft; bay projection in 3D.
3. **Build → Stair Spiral** — ghost shows arc; placed stair is spiral.
4. **Build → Roof Hip** — draw box: hip-ish preview; placed segment type hip.
5. **Build → Column** — pick `tripodSupport` vs `basicPillar`; different 3D column.
6. **Build → Fence Rail (posts only)** vs **Privacy 1.8** — different infill in 3D.
7. **Build → Paint** — pick wood swatch; click wall; texture updates (watch network tab for `/material/`).
8. **Furniture → Kitchen** — Items opens filtered; place a cabinet on floor.
9. **Items → Community / Mine** — expect empty or stub (no API).
10. **Studio → Enter preview** — walkthrough; shading solid/rendered toggles.
11. **Chat** — placeholder only.

## Recommended next engineering work

1. Add **window hopper** (and CDN/SVG tile) to Build rail.
2. **Fence / roof** placement ghosts that match `style` / `roofType` geometry.
3. **Column** 3D ghost mesh per preset (like stairs).
4. Sync or host **variant PNGs** locally (`scripts/sync-pascal-assets.ps1`).
5. Wire **Laravel + functionTree** for Items parity, or document OSS-only scope.
6. Fix **spawn** parity tests or update expectations.

See also [PARITY.md](./PARITY.md) and [FEATURES.md](./FEATURES.md).
