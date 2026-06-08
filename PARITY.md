# Pascal editor parity checklist (editor.pascal.app vs 3dhome)

Use this as the single source of truth when judging “done”.  
**Legend:** ✅ implemented in `apps/editor` · ⚠️ partial · ❌ needs private Pascal / your backend · — N/A (OSS-only path)

## Sidebar rails

| Feature | Pascal.app | 3dhome | Notes |
|---------|------------|--------|-------|
| Back → Projects hub | ✅ | ✅ | `/projects`, starter/local/scene loads |
| **Build** — structure tools + subcategories | ✅ | ✅ | `build-tool-variants.ts`, `toolDefaults` on place |
| **Build** — material paint swatches | ✅ | ✅ | Same OSS `MATERIAL_CATALOG` as Pascal core + CDN `/material/*` |
| **Build** — distinct variant tile art | ✅ (private PNGs) | ⚠️ | CDN try + SVG previews per variant (`build-variant-icon.tsx`) |
| **Build** — roof accessories | ✅ (inspector + rail) | ✅ | Chimney, dormer, skylight, solar, vents in Build |
| **Build** — site property line | ✅ | ✅ | Site phase tool in Build |
| **Furniture** — categories | ✅ | ✅ | `furnish-panel.tsx` → opens **Items** tab |
| **Items** — library catalog | ✅ + cloud | ⚠️ | OSS `CATALOG_ITEMS` (~100+ items, Supabase GLBs) |
| **Items** — community / mine | ✅ | ⚠️ | Filters exist; no cloud uploads without API |
| **Items** — `functionTree` taxonomy | ✅ | ❌ | Private DB taxonomy |
| **Scene** — hierarchy / levels | ✅ | ✅ | Built-in `SitePanel` (`site` tab) |
| **Search** | ✅ | ✅ | Opens command palette (`Ctrl+K`) |
| **Studio** — preview / shading | ✅ | ✅ | `studio-panel.tsx` |
| **Studio** — cloud renders / share | ✅ | ❌ | Hosted service |
| **Chat / AI** | ✅ | ❌ | Placeholder; wire Laravel + `@pascal-app/mcp` |
| **Settings** — save/import/export | ✅ | ✅ | `SettingsPanel` |

## Build tool coverage (OSS tools)

| Tool | Subcategories in 3dhome | Placement + plan draft read `toolDefaults` |
|------|-------------------------|--------------------------------|
| Wall | — | — |
| Slab / ceiling / zone / spawn / shelf / elevator | — | column preset ✅ |
| Doors | 10 types | ✅ full `buildDoorPlacementSeed` + live draft on wall |
| Windows | 9 types | ✅ full `buildWindowPlacementSeed` + live draft on wall |
| Stairs | straight / curved / spiral | ✅ |
| Roofs | 7 types | ✅ |
| Columns | 14 presets | ✅ |
| Fences | Slat (6) · Rail (4) · Privacy (5) | ✅ `style`, `baseStyle`, spacing, infill via `fence-presets.ts` |
| Chimney / dormer / skylight / solar / vents | — | registry tools |
| Property line | — | site phase |
| Material paint | library + custom | ✅ |

## Viewer / chrome (no extra tab)

| Feature | 3dhome |
|---------|--------|
| Bottom toolbar (select, delete, grid, camera) | ✅ OSS |
| Top toolbar (3D/2D/split, wall/level mode, theme) | ✅ `viewer-toolbar` |
| Inspector (selected node) | ✅ |
| Command palette | ✅ |
| Autosave + save to `/api/scenes` | ✅ |
| Floorplan 2D | ✅ |

## Assets (local dev)

| Asset | In git? | 3dhome fix |
|-------|---------|------------|
| `/icons/*` | No | CDN rewrite + `scripts/sync-pascal-assets.ps1` |
| `/material/*` | No | CDN rewrite in `next.config.ts` |
| Item GLBs | URLs in catalog | Remote Supabase (network) |

## Default UX (3dhome)

| Issue | Fix |
|-------|-----|
| OSS store defaults sidebar to `ai` | `EditorDefaults` → opens **Build** |
| Paint tile had no picker | Paint mode shows `MaterialPaintPanel` |
| Furniture pick didn’t open catalog | Furnish → switches to **Items** tab |

## Cannot ship from git alone

- AI chat that places furniture from prompts  
- Community catalog scale + `functionTree`  
- Room-type presets (“U-shaped kitchen”, …)  
- Cloud Studio render jobs  
- Pascal auth / profiles / featured scenes  
- Google Maps site search (needs `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`)

## File map

See [FEATURES.md](./FEATURES.md).
