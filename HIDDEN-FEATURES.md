# Hidden Features Registry

This file tracks **original software features that have been intentionally hidden**
from the UI (not deleted), so they can be **re-enabled in the future** without
rebuilding anything.

> Rule of thumb: we **hide**, we don't **delete**. The underlying code stays in
> place. Hiding is done with a small, clearly-marked toggle so re-enabling is a
> one-line change.

---

## How this works

1. You drop a **screenshot** of the thing you want hidden into
   [`docs/hidden-features/`](./docs/hidden-features/) (numbered, e.g. `002-....png`).
2. You tell me which screenshot(s) to action.
3. I hide the feature using one of the standard methods below, then **add an entry
   here** describing exactly what changed and how to bring it back.
4. To re-enable later, follow the **"Re-enable"** steps in that entry (or just tell
   me the entry number and I'll revert it).

### Standard ways we hide things (so re-enabling is trivial)

| Method | When used | Re-enable |
|--------|-----------|-----------|
| **Feature flag** | A whole panel/tool/menu | Flip the boolean in `apps/editor/lib/hidden-features.ts` |
| **Commented block** | A few buttons in a toolbar | Uncomment the marked block (`// HIDDEN-FEATURE:<id>`) |
| **`hidden` filter** | One item in a generated list (e.g. sidebar tab) | Remove the id from the hide list |
| **CSS `display:none`** | Last resort for deep 3rd-party UI | Delete the targeting rule |

Every hidden spot is tagged in code with a searchable marker:

```
HIDDEN-FEATURE:<entry-id>
```

So you can always find every hidden thing by searching the codebase for
`HIDDEN-FEATURE:`.

---

## Status legend

- 🟡 **Requested** — screenshot added, not yet hidden
- 🔴 **Hidden** — currently hidden from the UI
- 🟢 **Restored** — was hidden, now re-enabled again

---

## Index

| ID | Feature | Status | Screenshot |
|----|---------|--------|------------|
| 001 | Viewer gizmo / camera-control buttons | 🟡 Requested | [001](./docs/hidden-features/001-viewer-gizmo-buttons.png) |

---

## Entries

<!--
  COPY THIS TEMPLATE FOR EACH NEW FEATURE
  ────────────────────────────────────────
  ### 0XX — <Short name>

  - **Status:** 🟡 Requested
  - **Screenshot:** `docs/hidden-features/0XX-<name>.png`
  - **What it is:** <describe what the control/feature does>
  - **Where it lives (code):** <file path + component/symbol> (filled in when hidden)
  - **How it was hidden:** <method from the table above>
  - **Re-enable steps:** <exact steps / one-line change>
  - **Notes:** <anything to remember>

  ![0XX](./docs/hidden-features/0XX-<name>.png)
-->

### 001 — Viewer gizmo / camera-control buttons

- **Status:** 🟡 Requested (awaiting confirmation before hiding)
- **Screenshot:** `docs/hidden-features/001-viewer-gizmo-buttons.png`
- **What it is:** The small dark toolbar with the orbit / rotate / object gizmo
  buttons shown in the screenshot (the floating control cluster in the 3D viewer).
- **Where it lives (code):** _To be confirmed when hiding._ Most likely the viewer
  toolbar at `apps/editor/components/viewer-toolbar.tsx`
  (`CommunityViewerToolbarLeft` / `CommunityViewerToolbarRight`), wired into
  `apps/editor/components/editor-home.tsx`.
- **How it will be hidden:** Feature flag in `apps/editor/lib/hidden-features.ts`
  (so the whole cluster toggles with one boolean), tagged `HIDDEN-FEATURE:001`.
- **Re-enable steps:** Set the `viewerGizmoButtons` flag back to `true` in
  `apps/editor/lib/hidden-features.ts`.
- **Notes:** Please confirm this is the exact cluster you mean (the screenshot is a
  little ambiguous between camera-orbit buttons vs. transform gizmos). Once you
  confirm, I'll hide it and update this entry with the precise file/lines.

![001](./docs/hidden-features/001-viewer-gizmo-buttons.png)

---

## Re-enabling everything at once

Flags in `apps/editor/lib/hidden-features.ts` represent **visibility**:
`true` = shown, `false` = hidden. To bring **all** hidden features back, set every
flag to `true`, or search the codebase for `HIDDEN-FEATURE:` and revert each tagged
spot.
