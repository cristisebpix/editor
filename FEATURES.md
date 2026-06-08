# 3dhome editor — feature parity with editor.pascal.app

What is **in the open-source repo** vs **Pascal’s private community app**, and what **3dhome adds** on top of the minimal OSS shell.

**Full checklist:** [PARITY.md](./PARITY.md) (audit + ✅/⚠️/❌ per feature).

## Sidebar tabs (left rail)

| Tab | editor.pascal.app | OSS repo | 3dhome |
|-----|-------------------|----------|--------|
| **Back / Projects** | Yes | Hook only | ✅ `/projects` + back button |
| **Build** (wall, roof, …) | Community UI + subcategories | Tool list only | ✅ variants + roof elements + site line + paint ([PARITY.md](./PARITY.md)) |
| **Furniture** (categories) | Community UI | `furnishTools` list | ✅ opens **Items** catalog with filter |
| **Items** (catalog grid) | + cloud `functionTree` | Built-in `CATALOG_ITEMS` | ✅ Items tab |
| **Scene** (hierarchy) | Yes | Built-in `SitePanel` | ✅ Scene tab |
| **Search** | Community UI | Command palette (`Ctrl+K`) | ✅ Search tab → palette |
| **Studio** (renders) | Cloud renders | Preview mode only | ✅ Preview + shading |
| **Chat / AI** | Private backend | Not in git | ⏳ Placeholder tab |
| **Settings** | Yes | `SettingsPanel` | ✅ Wired (was empty) |

## Already in the editor (no extra tab needed)

- **Bottom toolbar** — Select, box select, site edit, zone, delete, grid snap, camera
- **Top viewer toolbar** — 3D/2D/split, level mode, wall mode, themes, shading, edges
- **Command palette** — `Ctrl+K` / `Cmd+K` (wall, door, undo, preview, export, …)
- **Inspector** — Select any node for properties
- **Autosave** — Browser `localStorage` when no custom `onSave`
- **Save to server** — Navbar “Save to server” → `/api/scenes` (SQLite on dev)
- **Export** — Settings → GLB / STL / OBJ
- **Import JSON** — Settings → load build
- **Floorplan / 2D** — View mode in top toolbar
- **Material paint** — Build tab → Paint (full swatch library + custom colors), or `Ctrl+K` → Material paint. Textures load via `/material/*` CDN rewrite (same as Pascal).

## Cannot add from git alone (needs Pascal private code or your backend)

| Feature | Why |
|---------|-----|
| **AI Chat** that furnishes on prompt | Private UI + API; use `@pascal-app/mcp` + Laravel |
| **Community asset catalog** (1000s of items) | `functionTree` from Pascal API |
| **Room-type presets** (“U-shaped kitchen nook” templates) | Community product |
| **Cloud Studio renders / share links** | Hosted service |
| **Auth / user profiles / @username** | Community backend |
| **Google Maps address search** | Needs `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` |

## Optional env

```env
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=...   # site address search in Settings
NEXT_PUBLIC_API_URL=...               # future Laravel AI + projects
```

## File map (3dhome customizations)

| Area | Path |
|------|------|
| All sidebar tabs | `apps/editor/lib/sidebar-tabs.ts` |
| Build grid | `apps/editor/components/build-panel.tsx` |
| Material paint UI | `apps/editor/components/material-paint-sidebar.tsx` |
| Build variants | `apps/editor/lib/build-tool-variants.ts`, `activate-build-variant.ts` |
| Parity audit | [PARITY.md](./PARITY.md) |
| Editor defaults (Build tab) | `apps/editor/components/editor-defaults.tsx` |
| Furniture categories | `apps/editor/components/furnish-panel.tsx` |
| Projects hub | `apps/editor/app/projects/page.tsx` |
| Project navbar | `apps/editor/components/editor-navbar.tsx` |
| Tool definitions (upstream) | `packages/editor/.../structure-tools.tsx`, `furnish-tools.tsx` |
