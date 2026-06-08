# 3D Assets Guide — Adding Items & Making Them Look Realistic

This guide explains, in plain language, two things:

1. **How to add more 3D assets** (furniture, appliances, etc.) so they show up in the editor **and** the AI Chat.
2. **How to change the color of 3D assets** and **how to make scenes look realistic**.

You don't need to be a programmer to follow this — every step says exactly what to copy and where.

---

## 1. How the asset system works (the big picture)

There is **one master list** of every 3D item in the app:

```
frontend/pascal-editor/packages/editor/src/components/ui/item-catalog/catalog-items.tsx
```

That file exports a big array called `CATALOG_ITEMS`. Everything reads from it:

- The **Items panel** in the editor (what you drag into the scene).
- The **AI Chat** agent. It automatically sees every item in this list — there is **no separate AI catalog to maintain**. Add an item here and the AI can use it immediately.

So: **add an entry to `CATALOG_ITEMS` → it appears everywhere.**

### The categories

Every item has a `category`. The app currently uses these five:

| Category     | What goes in it                                        |
| ------------ | ------------------------------------------------------ |
| `furniture`  | Sofas, beds, chairs, tables, shelves, rugs, plants…    |
| `appliance`  | TVs, washing machines, fridges (free‑standing devices) |
| `kitchen`    | Counters, cabinets, stoves, sinks, kitchen units       |
| `bathroom`   | Toilets, basins, showers, bathtubs                     |
| `outdoor`    | Trees, bushes, umbrellas, benches, garden items        |

> You can also invent a **new** category name (just type it in the `category` field). It will work, but the AI's auto‑furnishing recipes are tuned around the names above, so prefer an existing one unless you have a reason not to.

---

## 2. How to add a new 3D asset

### Step A — Get two files online (a model + a thumbnail)

Each asset needs **public URLs** for:

- **`src`** — the 3D model, a **`.glb`** file (GLTF binary). This is the actual 3D object.
- **`thumbnail`** — a small `.png`/`.jpg` preview picture shown in the Items panel.
- *(optional)* **`floorPlanUrl`** — a top‑down `.png` icon drawn on the 2D floor plan.

The existing items are hosted on Supabase storage (you'll see URLs like
`https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/<name>/model.glb`).
You can host yours anywhere that returns a public link — Supabase, Amazon S3, or any
web host. The only requirement: the link opens the file directly.

> **Where to get `.glb` models:** free sites like [Poly Pizza](https://poly.pizza),
> [Sketchfab](https://sketchfab.com) (downloadable GLB), or Kenney/Quaternius packs.
> If you have a model in another format (`.fbx`, `.obj`), convert it to `.glb`
> for free at [gltf.report](https://gltf.report) or in Blender (`File → Export → glTF .glb`).

### Step B — Add one entry to `CATALOG_ITEMS`

Open `catalog-items.tsx` and add a new object to the array. Here is a fully‑commented template — copy it, change the values:

```ts
{
  id: 'oak-armchair',            // unique id, lowercase-with-dashes (no spaces)
  category: 'furniture',         // furniture | appliance | kitchen | bathroom | outdoor
  name: 'Oak Armchair',          // the human-friendly name shown in the UI

  // Tags are IMPORTANT: they drive search AND which room the AI puts the item in.
  // Include the object type + synonyms + style + materials (see section 3).
  tags: ['armchair', 'chair', 'seating', 'lounge', 'wood', 'living', 'accent'],

  thumbnail: 'https://your-host/items/oak-armchair/thumbnail.png',
  src: 'https://your-host/items/oak-armchair/model.glb',
  floorPlanUrl: 'https://your-host/items/oak-armchair/floor-plan.png', // optional

  // [width, height, depth] in METERS. Use the real-world size — the AI uses this
  // to place the item without overlaps. A wrong size = bad layouts.
  dimensions: [1.1, 0.75, 1.07],

  // "Corrective" transforms — only needed if the model imports off-center / rotated
  // / too big. Start with the defaults and only tweak if it looks wrong in 3D.
  offset: [0, 0, 0],   // nudge the model [x, y, z] meters so it sits on the floor
  rotation: [0, 0, 0], // rotate the model [x, y, z] in radians (e.g. Math.PI/2)
  scale: [1, 1, 1],    // scale the model up/down if it imported at the wrong size

  // OPTIONAL extras:
  surface: { height: 0.75 }, // add this for tables/counters so other items can sit ON TOP
  // attachTo: 'wall',       // for wall items (TVs, art, shelves): 'wall' | 'wall-side' | 'ceiling'
},
```

That's it. Save the file, and the new item is live in the Items panel and the AI Chat.

### Step C — (Recommended) Let the AI auto‑furnish with your item

When you say *"furnish the living room"*, the AI fills the room from **recipes**. Each
recipe looks up items by **keyword**, matching against the item's `name`, `tags`, and
`category`. The recipes live in:

```
frontend/pascal-editor/apps/editor/lib/ai/scene-tools.ts   →   ROOM_RECIPES
```

So to make sure your new item gets used, give it tags that match the keywords for
that room. Current keywords:

| Room       | Keywords the AI searches for                                              |
| ---------- | ------------------------------------------------------------------------- |
| `bedroom`  | bed · nightstand/bedside · wardrobe/closet/armoire · rug/carpet           |
| `living`   | sofa/couch · coffee table · tv/television/media · armchair/chair · rug    |
| `kitchen`  | kitchen · counter/cabinet · stove/oven/cooker · fridge/refrigerator · sink|
| `bathroom` | toilet · sink/basin · shower · bathtub/bath                               |
| `dining`   | dining table/table · dining chair/chair                                   |
| `office`   | desk · office chair/chair · bookshelf/shelf/bookcase                      |
| `laundry`  | washing machine/washer · dryer/drying                                     |
| `garage`   | car/vehicle · workbench/tool/cabinet · shelf/storage                      |
| `entry`    | coat rack/shoe/console                                                     |
| `hallway`  | console/plant/cactus                                                       |
| `storage`  | shelf/closet/cabinet                                                       |
| `garden`   | tree · bush/shrub/hedge · plant · flower/cactus · umbrella/bench/outdoor   |
| `yard`     | tree · bush/shrub · playhouse/outdoor                                     |
| `patio`    | umbrella · plant/cactus · bush                                            |

**Example:** to make your "Oak Armchair" eligible as a living‑room armchair, the
tags above already include `armchair` and `chair`, so it's covered. To add a brand
‑new *type* of item the AI should use (say, a "sideboard" in the dining room), add a
new line to that room's recipe in `ROOM_RECIPES`, e.g.:

```ts
dining: [
  { keywords: ['dining table', 'table'], count: 1 },
  { keywords: ['dining chair', 'chair'], count: 4 },
  { keywords: ['sideboard', 'buffet', 'console'], count: 1 }, // ← new
],
```

`count` is how many of that item to place.

---

## 3. How to change the COLOR of 3D assets

There are two very different kinds of "things" in a scene, and they're colored in
two different ways:

### A) Furniture / catalog items (the `.glb` models)

**The color of a furniture item is baked into its `.glb` file.** There is no
"color" field on a catalog item — the model already contains its own materials.
So to recolor a piece of furniture you have two options:

**Option 1 — Edit the model (best quality).**
1. Open the `.glb` in **[Blender](https://www.blender.org)** (free) or the online
   editor **[gltf.report](https://gltf.report)**.
2. Select the object's **Material**, change its **Base Color** (and roughness/metalness
   if you want — see realism below).
3. **Export** as `.glb` again and upload it.
4. Either replace the old `src` URL, or add it as a **new catalog entry** (a "color
   variant"), e.g. `id: 'oak-armchair-blue'`, `name: 'Oak Armchair (Blue)'`.

**Option 2 — Make color variants without 3D software.**
If you find the same model in different colors online, just add each one as its own
`CATALOG_ITEMS` entry with a distinct `id`/`name`. The user (and the AI) can then pick
the color they want.

> **Why it works this way:** GLB models can carry detailed, photo‑realistic textures
> (wood grain, fabric weave, scratches). A single flat "color" value can't, so the app
> keeps the rich look that lives inside the model.

### B) Walls, floors, ceilings, roofs, fences, doors, windows (building surfaces)

These **do** support live color/material changes — no 3D software needed:

1. In the editor, **select** a wall / floor / ceiling / roof.
2. Open the **Materials** panel.
3. Pick a **preset** (`wood`, `brick`, `concrete`, `glass`, `metal`, `tile`, `marble`,
   `plaster`, `white`) **or** choose **custom** and set:
   - **Color** (any hex color, e.g. `#deb887`),
   - **Roughness** (0 = glossy/mirror, 1 = matte),
   - **Metalness** (0 = non‑metal, 1 = metal),
   - **Opacity / transparency** (great for glass).

The presets and their default looks are defined in:

```
frontend/pascal-editor/packages/core/src/material-library.ts
frontend/pascal-editor/packages/core/src/schema/material.ts   (presets + defaults)
```

You can also apply full **PBR textures** (albedo, normal, roughness, metalness, AO maps)
to surfaces — that's what makes a wall look like real brick or a floor like real oak.

---

## 4. How to make everything look REALISTIC

Realism comes from three things working together:

### 1) Use "Rendered" shading
The 3D view has shading modes. **Solid** is fast and flat; **Rendered** adds realistic
lighting, soft shadows, reflections and global illumination (SSGI).

- Turn it on in the **Studio** tab (sidebar) → **Shading** → **Rendered**.
- ⚠️ **Performance note:** big scenes (≈30+ furniture items) are heavy in Rendered
  mode and can lag or crash the browser tab. The app **auto‑switches large scenes to
  Solid** and shows a toast with a *"Use Rendered anyway"* button. For final
  beauty shots, switch to Rendered once the scene is built; for fast editing, keep Solid.
  (This behavior lives in `apps/editor/components/performance-guard.tsx` if you ever
  want to change the 30‑item threshold.)

### 2) Use good materials (PBR), not flat colors
A realistic surface needs more than a color — it needs **roughness** and ideally
**texture maps**:

- Wood floor → wood preset / wood albedo + normal map, roughness ~0.7.
- Glass → glass preset (low roughness, transparent).
- Metal fixtures → metalness ~0.9, low roughness.
- Walls → plaster/white, roughness ~0.9 (matte).

For furniture, realism lives **inside the `.glb`**: prefer models that ship with PBR
textures (base color + normal + roughness/metalness maps). A model with proper textures
will look real in Rendered mode without any extra work.

### 3) Correct real‑world sizes
Realism breaks instantly if a chair is 3 m tall. Always set `dimensions` to the true
size in meters. This also keeps AI auto‑layouts believable.

---

## 5. Quick checklist for adding an asset

- [ ] Have a public `.glb` URL (the model) and a thumbnail image URL.
- [ ] Added a new object to `CATALOG_ITEMS` in `catalog-items.tsx`.
- [ ] Set a unique `id`, a clear `name`, and the right `category`.
- [ ] Set real‑world `dimensions` `[width, height, depth]` in meters.
- [ ] Added descriptive `tags` (type + synonyms) so search/AI find it.
- [ ] (If it's a table/counter) added `surface: { height: … }`.
- [ ] (If it hangs on a wall/ceiling) added `attachTo`.
- [ ] (Optional) Added it to a room in `ROOM_RECIPES` so the AI auto‑places it.
- [ ] Checked it in 3D; tweaked `offset`/`rotation`/`scale` only if it looked off.

## 6. Files you'll touch

| Goal                                   | File |
| -------------------------------------- | ---- |
| Add / edit any 3D item                 | `packages/editor/src/components/ui/item-catalog/catalog-items.tsx` |
| Make the AI auto‑use items per room    | `apps/editor/lib/ai/scene-tools.ts` → `ROOM_RECIPES` |
| Surface materials / color presets      | `packages/core/src/material-library.ts`, `packages/core/src/schema/material.ts` |
| Performance vs. realism threshold      | `apps/editor/components/performance-guard.tsx` |
