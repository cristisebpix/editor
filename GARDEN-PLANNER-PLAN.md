# Garden Planner — Product & Engineering Plan

Turn the app from a **3D home builder** into a home **+ garden / landscape** designer:
a dedicated garden workspace with lawns, planting beds, plants, trees, pathways,
stones, water features, irrigation, garden structures, lighting and furniture —
all on the same scene graph as the house, with the same AI-driven generation and
the new Visualize renders.

> This is a planning document. Nothing here is wired yet. It is written to match
> how this codebase already works so each phase is a concrete, incremental change.

---

## 1. Vision & scope

- A garden is designed **around the existing house footprint** on the same level
  (or a dedicated "Site/Outdoor" level), so the home and garden form one project.
- Users can: define the lot boundary, lay lawn and ground surfaces, draw planting
  beds and pathways, scatter plants/trees/rocks, place water features, lay an
  **irrigation network** (pipes + sprinklers/drip), add structures (pergola, shed,
  greenhouse, deck, fence), garden furniture, and outdoor lighting.
- The **AI Chat** gains garden tools (`design_garden`, `add_lawn`, `add_path`,
  `add_planting_bed`, `scatter_plants`, `add_irrigation`, …) mirroring the home tools.
- **Visualize** (Nano Banana) already supports outdoor room types — it will render
  styled bird's-eye and per-area garden views once garden zones exist.

Non-goals (initially): full terrain sculpting/heightmaps, hydrology simulation,
botanical growth simulation. These are listed as "advanced/optional" later.

---

## 2. How it maps onto the current architecture

The garden planner reuses the existing primitives instead of inventing a parallel
stack. Key building blocks already in the repo:

| Need | Existing primitive | File |
|------|--------------------|------|
| Catalog assets (plants, props…) | `CATALOG_ITEMS: AssetInput[]`, free-string `category` | `packages/editor/src/components/ui/item-catalog/catalog-items.tsx` |
| Asset schema (dims, src GLB, tags, surface, attachTo) | `assetSchema` / `ItemNode` | `packages/core/src/schema/nodes/item.ts` |
| Ground regions (lawn, beds, patio, water) | `ZoneNode` + `SlabNode` (polygon) | `packages/core/src/schema/nodes/{zone,slab}.ts` |
| Linear barriers (fences, hedges) | `FenceNode` (start/end, style, height) | `packages/core/src/schema/nodes/fence.ts` |
| Surface look (grass/gravel/stone) | Material presets / PBR | `packages/core/src/material-library.ts` |
| AI scene mutations | `SceneTools` (`create_area`, `design_home`, `furnish_room`) | `apps/editor/lib/ai/scene-tools.ts` |
| Outdoor furnishing recipes | `ROOM_RECIPES`, `OUTDOOR_TYPES` | `apps/editor/lib/ai/scene-tools.ts` |
| Furnish category rail | `furnishToolConfigs` (`catalogCategory`) | `@pascal-app/editor` → `furnish-panel.tsx` |
| Sidebar workspaces | `EDITOR_SIDEBAR_TABS` | `apps/editor/lib/sidebar-tabs.ts` |
| Styled renders | Visualize (`design_home` outdoor types already handled) | `apps/editor/components/visualize-modal.tsx` |

**What already exists for outdoors today:** the `outdoor` catalog category (~15
items: bush, ball, etc.), the `create_area` tool (zone + slab, optional fence,
infers pool/patio/yard/garden), and Visualize handling of garden/patio/pool. The
garden planner extends these rather than replacing them.

---

## 3. Domain model — new garden concepts

1. **Lot / boundary** — the property outline. A `ZoneNode` (role `lot`) or reuse
   `SiteNode`. Drives "outside the house" placement and AI bounds.
2. **Ground surfaces** — `ZoneNode + SlabNode` with a surface material:
   `lawn` (grass), `gravel`, `mulch`, `soil/bed`, `paving/patio`, `decking`, `water`.
   This is exactly `create_area` today, generalised with a `surface` field.
3. **Planting bed** — a ground surface (`bed`) that also owns a list of plant
   placements; supports "scatter N plants of type X" and edging.
4. **Pathway** — a **polyline with width** (new lightweight node, see §4) that
   extrudes a paved/gravel strip; or, MVP, a thin `SlabNode` ribbon.
5. **Plants / trees / rocks** — ordinary `ItemNode`s from the catalog, scattered
   with spacing + jitter; heavy counts use GPU instancing (see §8).
6. **Water features** — pond/pool (`ZoneNode` water surface) + fountain/edge props.
7. **Irrigation network** — pipes (polylines) + emitters (sprinkler/drip `ItemNode`s)
   + a controller; optional **coverage overlay** (radii circles) for planning.
8. **Structures** — pergola, arbor, shed, greenhouse, deck, raised beds, fence,
   retaining wall. Catalog GLBs and/or parametric (fence/wall already parametric).
9. **Lighting** — path lights, spotlights, string lights (`ItemNode` + `light`
   effect already supported in `assetSchema.interactive.effects`).
10. **(Advanced) Terrain & grading** — heightmap/slope, retaining walls, steps.
11. **(Advanced) Seasons & sun/shade** — material/foliage variants per season; a
    sun-path shadow study for plant placement.

---

## 4. Schema additions (proposed)

Keep changes additive and backward-compatible (mirror how `outdoorRole` was added
to zone `metadata`).

```ts
// Zone metadata gains a surface descriptor (no breaking change — metadata is json)
metadata: {
  outdoor?: boolean
  surfaceRole?: 'lawn' | 'gravel' | 'mulch' | 'bed' | 'paving' | 'decking' | 'water' | 'lot'
  surfacePreset?: string   // material-library preset id (grass, gravel, paver…)
}
```

```ts
// NEW: PathNode — a width-extruded polyline for pathways / driveways / pipes.
export const PathNode = BaseNode.extend({
  type: nodeType('path'),
  points: z.array(z.tuple([z.number(), z.number()])), // centerline [x,z]
  width: z.number().default(0.9),
  kind: z.enum(['paved', 'gravel', 'stepping-stone', 'driveway', 'pipe']).default('paved'),
  materialPreset: z.string().optional(),
})
```

```ts
// NEW: IrrigationEmitter as an ItemNode subtype OR asset tag 'irrigation'.
// MVP: model emitters as ItemNodes tagged 'irrigation','sprinkler','drip'
// with metadata { radius, gpm } and draw a planning overlay circle of `radius`.
```

Reuse `FenceNode` for hedges/fences/retaining walls (`style` enum can grow:
`'slat' | 'rail' | 'privacy' | 'hedge' | 'retaining'`).

---

## 5. UX / workspace

- **New left-sidebar tab "Garden"** (add to `EDITOR_SIDEBAR_TABS`, like Visualize).
  Opens a Garden phase with sub-tools:
  - **Lot** — draw/auto-detect boundary.
  - **Ground** — paint lawn / gravel / mulch / paving / water onto regions.
  - **Beds & Paths** — draw planting beds and pathways (polyline + width).
  - **Plants** — browse plant/tree catalog; single place or scatter-brush.
  - **Hardscape** — rocks, boulders, stepping stones, edging, walls.
  - **Water** — pond/pool + fountains.
  - **Irrigation** — lay pipes, drop sprinklers/drip, toggle coverage overlay.
  - **Structures** — pergola, shed, greenhouse, deck, fence.
  - **Lighting** — path/spot/string lights with on/off preview.
- **Scatter brush**: click-drag to distribute plants with density + spacing +
  size jitter + random rotation (keeps it natural, avoids grid look).
- **Furnish category**: add a `garden` entry to `furnishToolConfigs` so the
  Furniture rail gets a "Garden" tile filtering `category === 'garden-*'`.
- **2D plan view**: pathways/beds/irrigation should draw cleanly in the existing
  floorplan SVG and in the Visualize plan renderer (`plan-render.ts`).

---

## 6. AI garden tools (mirror the home tools)

Add to `apps/editor/lib/ai/scene-tools.ts` (same `ToolSpec` shape as `design_home`):

| Tool | Purpose |
|------|---------|
| `design_garden` | One-shot: takes the house footprint + a brief ("modern low-maintenance backyard with lawn, deck, raised beds, gravel path"), lays lot, ground surfaces, paths, beds, scatter planting, structures, furniture. The garden analogue of `design_home`. |
| `add_lawn` | Fill a region with grass surface. |
| `add_ground` | Paint gravel/mulch/paving/decking/water onto a polygon. |
| `add_path` | Polyline pathway/driveway with width + material. |
| `add_planting_bed` | Bed region + edging + scattered plants. |
| `scatter_plants` | Distribute N plants of type(s) in a region with spacing/jitter. |
| `add_water_feature` | Pond/pool + edge + fountain. |
| `add_irrigation` | Auto-route drip/sprinkler lines to cover beds/lawn; place emitters; report coverage. |
| `add_structure` | Place pergola/shed/greenhouse/deck/fence. |

Design rules to bake into prompts/logic (so results are sensible, like the home
planner's hallway/door rules):
- Plants sized & spaced by mature size; taller plants to the back/borders.
- Paths connect entries → patio → key areas; min 0.9 m width; gentle curves.
- Beds hug fences/walls; lawn stays open & contiguous; keep-outs around the house.
- Irrigation: drip for beds, pop-up spray/rotor for lawn; group by zone/valve;
  emitter spacing from head radius (head-to-head coverage).
- Sun/shade awareness (advanced): sun-loving plants in open areas, shade plants
  near structures/north side.

---

## 7. Asset pipeline & catalog categories

Garden assets are added exactly like furniture (see `3D-ASSETS-GUIDE.md`):
append `AssetInput` entries to `CATALOG_ITEMS` with a GLB `src`, `thumbnail`,
real-world `dimensions [w,h,d]`, and `tags`. Introduce garden categories (the
`category` field is a free string):

- `garden-plant` (trees, shrubs, flowers, grasses, groundcover)
- `hardscape` (rocks, boulders, stepping stones, pavers, edging, gravel props)
- `water-feature` (fountain, pond kit, spillway)
- `irrigation` (sprinkler, drip emitter, valve box, hose reel, rain barrel)
- `garden-structure` (pergola, arbor, shed, greenhouse, deck module, raised bed)
- `garden-furniture` (already partly under `outdoor`: bench, lounger, umbrella, BBQ)
- `garden-lighting` (path light, bollard, spotlight, string lights)
- `garden-decor` (planter/pot, statue, birdbath, trellis)

Then wire them into:
- `furnishToolConfigs` (a "Garden" category tile + `catalogCategory` filter),
- `ROOM_RECIPES` / new "garden recipes" so `design_garden`/`furnish` can auto-pick,
- the Items panel taxonomy (`functionTags`) for hierarchical browse (optional).

**Production tips for imported GLBs:** bake textures into the GLB, set correct
real-world `dimensions`, add `surface.height` only if items rest on it, use
`scale`/`offset`/`rotation` to normalize, and prefer Draco/meshopt compression.
For large plant counts use **instancing + LOD/billboards** (see §8).

---

## 8. Technical considerations

- **Scale (hundreds of plants):** GPU instancing per asset (InstancedMesh), LOD
  swaps, and billboard impostors at distance. Extend the existing `PerformanceGuard`
  (auto-drops to `solid` shading on heavy scenes) with an instancing path so dense
  gardens stay smooth in WebGPU.
- **Scatter determinism:** seed-based RNG so a generated garden is reproducible and
  re-runs don't reshuffle everything.
- **Ground rendering:** large grass/gravel slabs use tiled PBR (Poly Haven textures);
  optional grass-card/shell layer for hero areas only.
- **Pathways/pipes:** extrude a ribbon mesh from the centerline; cap performance by
  merging into one geometry per material.
- **2D + Visualize:** make `plan-render.ts` draw beds (filled), paths (thick lines),
  water (blue), and plants (dots sized by canopy) so the Nano Banana bird's-eye
  render reflects the garden accurately.
- **Seasons/sun (advanced):** material variants + a sun-path light rig for shadow
  studies; could feed plant-placement suggestions.

---

## 9. Phased roadmap

**Phase 0 — Foundations (low risk, high value)**
- Expand `outdoor`/new garden categories in `CATALOG_ITEMS` (first asset batch §10).
- Generalise `create_area` → `add_ground` with `surfaceRole` + material preset
  (lawn/gravel/mulch/paving/water).
- Add ground material presets to `material-library.ts` (grass, gravel, paver, soil, deck).

**Phase 1 — Garden workspace + core tools**
- "Garden" sidebar tab + phase with Ground / Beds / Plants / Hardscape sub-tools.
- `PathNode` + path tool (polyline + width).
- Scatter brush + `scatter_plants` AI tool with spacing/jitter/seed.
- `furnishToolConfigs` "Garden" tile.

**Phase 2 — Systems**
- Irrigation: pipes (PathNode kind `pipe`) + emitter items + coverage overlay +
  `add_irrigation` auto-routing.
- Water features; structures (pergola/shed/greenhouse/deck); lighting with preview.
- `design_garden` one-shot generator + garden recipes.

**Phase 3 — Realism & intelligence**
- Instancing/LOD for dense planting; Visualize garden plan + per-area renders.
- (Advanced) terrain/grading, retaining walls/steps; seasons; sun/shade analysis;
  plant database (USDA zone, sun/water needs) to validate AI plant choices.

---

## 10. Asset list — exactly what to grab (and from where)

> **Reality check (verified June 2026):** Poly Haven is **CC0** and is the best
> source for **ground/hardscape _textures_ and rock/environment _models_**, but it
> **does not host plant or tree models** (its Nature→Plants and Trees model
> categories are empty). So: **Poly Haven → textures + rocks**, and **plants /
> props / irrigation → SketchFab + CC0 model kits** (Kenney, Quaternius, KayKit).
> Always confirm the per-asset license on the asset's page before shipping.

### 10a. Poly Haven — TEXTURES (CC0, no attribution) for ground & hardscape
Download the **glTF/PNG** maps (Diffuse, Normal-GL, Rough, AO, Displacement) and
wire them as material presets in `material-library.ts`.

| Surface | Poly Haven browse / examples |
|---------|------------------------------|
| Lawn / grass | `polyhaven.com/textures/grass` — e.g. `aerial_grass_rock`, `leafy_grass`, `wispy_grass_meadow_*` |
| Soil / mulch / bed | `polyhaven.com/textures/soil` & `…/ground` — e.g. `brown_mud_leaves_01`, `forrest_ground_01` |
| Gravel | `polyhaven.com/textures` (search "gravel") — e.g. `gravel_floor`, `gravelly_sand` |
| Paving / patio | `polyhaven.com/textures/floor` (search "paving"/"cobble") — e.g. `cobblestone_*`, `floor_tiles_*`, `pavement_*` |
| Decking / wood | `polyhaven.com/textures/wood` — e.g. `wood_planks`, `plywood` |
| Stone / rock faces | `polyhaven.com/textures/rock` — e.g. `rock_face`, `rocks_ground_*` |
| Water (normal/roughness) | search "water" — used for ponds/pools |

### 10b. Poly Haven — MODELS (CC0) for rocks & natural props
- `polyhaven.com/models/rock` — boulders & rock clusters, e.g. **Coast Land Rocks 03**
  (`polyhaven.com/a/coast_land_rocks_03`), and other `rock_*` / `boulder_*` models.
- Use these for naturalistic stone accents, dry creek beds, rockeries.

### 10c. CC0 model kits (best for plants/props — no attribution, production-safe)
| Kit | Source | Contents |
|-----|--------|----------|
| **Kenney — Nature Kit** | `kenney.nl/assets/nature-kit` | Trees, plants, rocks, fences, ground tiles, paths — low-poly, CC0 |
| **Quaternius — Ultimate/Stylized Nature** | `quaternius.com` | Trees, bushes, flowers, grass, rocks — CC0 |
| **KayKit — Nature / Forest** | `kaylousberg.com` | Stylized trees, foliage, rocks — CC0/CC-BY (check) |
| **Eclair "Nature Kit GLB Pack" (329 GLBs)** | `eclair-assets.itch.io/nature-kit-glb-pack` | GLB-ready repackage of Kenney Nature Kit (CC0) |

### 10d. SketchFab — searchable models (filter **Downloadable** + license)
On Sketchfab, filter **Downloadable** and choose **CC0** (no attribution) or
**CC-BY** (attribution required). Verified example:
- **Low Poly Nature Pack – Environment Assets** by PixelBlade —
  `sketchfab.com/3d-models/low-poly-nature-pack-environment-assets-012a7e8ac841464c8789957354126ee2`
  (20 assets: trees, pines, rocks, grass; FBX + GLB).

Recommended Sketchfab search queries by subsystem:

| Subsystem | Search queries (add "downloadable", license = CC0/CC-BY) |
|-----------|----------------------------------------------------------|
| Trees | `tree low poly glb`, `oak tree game ready`, `pine tree`, `palm tree`, `olive tree` |
| Shrubs/hedges | `bush low poly`, `boxwood hedge`, `shrub` |
| Flowers/grasses | `flower bed`, `lavender`, `ornamental grass`, `garden flowers low poly` |
| Groundcover | `ivy`, `ferns`, `succulents pack` |
| Hardscape | `boulder rock pack`, `stepping stones`, `garden pavers`, `retaining wall` |
| Water | `garden fountain`, `koi pond`, `bird bath`, `water fountain low poly` |
| **Irrigation** | `garden sprinkler`, `pop-up sprinkler`, `drip irrigation`, `rain barrel`, `garden hose reel`, `irrigation valve box` |
| Structures | `pergola`, `garden arbor`, `garden shed`, `greenhouse`, `wooden deck`, `gazebo`, `raised garden bed` |
| Furniture | `outdoor sofa set`, `sun lounger`, `patio umbrella`, `bbq grill`, `picnic table`, `hammock` |
| Lighting | `garden path light`, `bollard light`, `string lights`, `garden spotlight` |
| Decor/props | `plant pot`, `planter box`, `trellis`, `garden statue`, `wheelbarrow`, `watering can` |

### 10e. Other reliable sources for specific items
- **CGVista** — `cgvista.com` — **Garden Sprinkler 01** (CC0, glTF) and other CC0
  outdoor props (great for irrigation).
- **itch.io** — *Gardening Pack* by Artisau (~$2.99; 125 models incl. tools, pots,
  greenhouse, growth-stage plants; FBX/GLTF/OBJ); *Lowpoly Garden Props* by
  CloudyCreates (name-your-price; FBX/GLB/OBJ).
- **ambientCG** (`ambientcg.com`) — additional CC0 ground/stone textures.

### 10f. Suggested MVP starter set (first import batch)
Aim for one or two of each so `design_garden` has something to place:

- Trees: 1 deciduous (oak/maple), 1 evergreen (pine), 1 ornamental (olive/birch), 1 palm.
- Shrubs/hedge: boxwood shrub, hedge segment, flowering shrub.
- Flowers/grasses: flower clump (×2 colors), lavender, ornamental grass.
- Groundcover: ivy patch, fern, succulent cluster.
- Hardscape: 2–3 boulders, stepping-stone, paver tile, garden edging.
- Water: fountain, bird bath.
- Irrigation: pop-up sprinkler, drip emitter, rain barrel, hose reel, valve box.
- Structures: pergola, garden shed, greenhouse, deck module, raised bed.
- Furniture: outdoor sofa set, lounger, umbrella, BBQ, picnic table (some exist in `outdoor`).
- Lighting: path light, string lights, spotlight.
- Decor: plant pot (×2), trellis, statue, wheelbarrow.

### License summary
- **CC0** (Poly Haven, Kenney, Quaternius, CGVista, ambientCG): use freely,
  commercial OK, no attribution — **preferred**.
- **CC-BY** (some SketchFab/KayKit): allowed but **must credit** the author —
  keep an attributions list if you ship these.
- **Paid/commercial** (itch.io packs, CGTrader): fine if the license permits app
  use; read terms. Avoid "editorial only" / "no redistribution" assets.

---

## 11. Open decisions (need your input)

1. **Same level or a dedicated Site/Outdoor level** for the garden?
2. **Visual fidelity vs. performance**: stylized low-poly (Kenney/Quaternius, fast,
   consistent) vs. realistic scanned assets (heavier)? Or a toggle?
3. **Scope of v1**: ground + plants + paths + furniture first, with irrigation &
   structures in a later phase — or full scope up front?
4. **Asset hosting**: same Supabase bucket as current items, or a new bucket?
5. **Plant intelligence**: do you want a plant database (sun/water/zone) so the AI
   validates choices, or purely aesthetic placement for now?
```
