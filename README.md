# Pascal Editor (3dhome frontend)

Standalone [Pascal Editor](https://github.com/pascalorg/editor) Turborepo, embedded in the Laravel **3dhome** project. The 3D editor runs as its own Next.js app; Laravel stays separate for API, auth, and projects later.

## Prerequisites

- [Bun](https://bun.sh) 1.3+ (package manager for this monorepo)
- [Laravel Herd](https://herd.laravel.com) or `php artisan serve` for the backend (optional until API integration)

## Install

From this directory (`frontend/pascal-editor`):

```bash
bun install
```

First run builds `@pascal-app/core`, `@pascal-app/viewer`, and related packages automatically via Turborepo.

## Run the Pascal editor

```bash
bun dev
```

Open **http://localhost:3002** (port is set in `apps/editor/package.json`).

`bun dev` only starts the **editor** app and its workspace dependencies—not the IFC converter or other apps.

## Run the Laravel backend (separate)

From the Laravel project root (`3dhome/`):

```bash
# With Herd — site is usually already available at:
# http://3dhome.test

# Or classic dev server:
php artisan serve
# → http://localhost:8000
```

Laravel and Pascal do **not** share a process. They communicate later via HTTP using `NEXT_PUBLIC_API_URL`.

## Environment

Copy or edit `.env.local` in this folder:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_ASSETS_CDN_URL=https://editor.pascal.app
```

`NEXT_PUBLIC_API_URL` is prepared for future Laravel APIs (save/load project, auth, AI). Nothing calls Laravel yet.

### Assets (icons & fonts)

Pascal’s **SETUP.md** only requires `bun install` and `bun dev` — there is no extra asset download step in the repo. That is easy to misread:

| Asset | In [pascalorg/editor](https://github.com/pascalorg/editor) git? | Where production gets them |
|-------|------------------------------------------------------------------|----------------------------|
| **Fonts** (`apps/editor/app/fonts/*.woff`) | **Yes** — on GitHub | Bundled with the app |
| **UI icons** (`/icons/*.png`) | **No** — git only has `spawn-point.svg` | Hosted on [editor.pascal.app](https://editor.pascal.app) CDN |
| **Material swatches** (`/material/**`) | **No** — paths live in `@pascal-app/core` only | Same CDN |

So missing toolbar icons or blank paint swatches locally is **expected** from a plain clone, not a mistake in your install. Production resolves `/icons/...` and `/material/...` against their CDN (`NEXT_PUBLIC_ASSETS_CDN_URL`, default `https://editor.pascal.app`).

For 3dhome we:

1. Set `NEXT_PUBLIC_ASSETS_CDN_URL=https://editor.pascal.app` and proxy `/icons/*` and `/material/*` in `next.config.ts`
2. Provide `scripts/sync-pascal-assets.ps1` to copy fonts from GitHub and icons from the CDN into `apps/editor/` for offline dev

Run: `powershell -File scripts/sync-pascal-assets.ps1` then restart `bun dev`.

## GitHub repo ≠ editor.pascal.app demo

Cloning [pascalorg/editor](https://github.com/pascalorg/editor) and following **SETUP.md** gives you the **open-source editor shell** (`apps/editor`), not the full marketing/community app on [editor.pascal.app](https://editor.pascal.app).

The live demo adds a **private “community” layer** (Chat / Ask AI, Build & Furniture rails, Studio, cloud projects, featured scenes). That code is **not** published on GitHub — only hooks (`sidebarTabs`, `extraSidebarPanels`, `MaterialPaintPanel`, etc.) for embedders.

Our `apps/editor` implements the **community sidebar rails** using OSS tool lists and panels, including **material paint** (`MaterialPaintPanel` in the Build tab when Paint mode is on). See **[FEATURES.md](./FEATURES.md)** for the full parity matrix.

**Sidebar tabs:** Back → Projects, **Build**, **Furniture**, **Items**, **Scene**, **Search**, **Studio**, **Chat** (placeholder), **Settings**.

## Furniture / Items catalog (vs editor.pascal.app)

The **Items** sidebar tab uses the **open-source built-in catalog** (`CATALOG_ITEMS` in `@pascal-app/editor`), not Pascal’s hosted community database.

- **Production** adds room-type presets, subcategories like “Sofas / Armchairs”, and thousands of community assets via their private API (`functionTree` on `ItemsPanel`).
- **This repo** shows top categories (Furniture, Kitchen, …), optional **tag filters**, then a **thumbnail grid** below.

If you only see categories and tag chips: **scroll down** in the Items panel — the grid is under the filters. Tag filters are now height-limited so thumbnails stay visible.

To place an item: open **Items** → pick a category → click a thumbnail → click in the 3D view on a floor/wall.

## Chat / AI tab

The **Chat** tab is a **placeholder** until Laravel exposes an agent API. Pascal’s production chat is **not** in git. Use **Ctrl+K** for tools today, or **MCP** (`packages/mcp`) in Cursor.

## Dev tools disabled (3dhome)

Upstream enables **Agentation** and **react-scan** in development (purple component labels on hover). Those are removed in `apps/editor/app/layout.tsx` and `client-bootstrap.tsx` for a normal editing experience. Restart `bun dev` after pulling updates if they reappear.

## Editor entry point

The main UI is **`apps/editor/app/page.tsx`**. It renders the `<Editor />` component from `@pascal-app/editor` on `/`.

Core logic lives in upstream packages (unchanged on purpose):

- `packages/core` — scene schema and systems
- `packages/viewer` — 3D rendering
- `packages/editor` — editor UI and tools

## Routes disabled for 3dhome

These community/marketing flows are **redirected to `/`** via `apps/editor/next.config.ts` (pages remain in the repo for easier upstream merges):

| Route | Purpose (upstream) |
|-------|-------------------|
| `/scenes` | Public scene gallery |
| `/scene/[id]` | Shared scene viewer |
| `/privacy` | Privacy policy |
| `/terms` | Terms of service |

The root route `/` opens the editor. **Projects** hub: `/projects`. Saved scenes: `/scene/[id]`.

Project loading uses `/?load=starter`, `/?load=local`, or autosave on `/` — see `apps/editor/lib/demo-scene.ts`.

## Local changes vs upstream

Only **`apps/editor`** and root tooling were customized:

- `apps/editor/app/page.tsx` — editor-only home (no scene/community banner)
- `apps/editor/next.config.ts` — redirects for unused routes
- `apps/editor/env.mjs` — `NEXT_PUBLIC_API_URL` validation
- Root `package.json` — `bun dev` scoped to `./apps/editor`, Windows-friendly

To pull Pascal updates: merge from `https://github.com/pascalorg/editor`, resolve conflicts mainly in those files.

## Future Laravel integration

Planned API base: `process.env.NEXT_PUBLIC_API_URL` (e.g. `http://localhost:8000` or `http://3dhome.test`).

Typical endpoints later:

- Auth / user session
- List / load / save projects
- AI generation

No Laravel routes or Blade views are used for the editor UI.
