/**
 * Central visibility flags for original features we intentionally hide from the
 * UI but want to keep in the codebase so they can be re-enabled later.
 *
 * Convention: each flag is the feature's VISIBILITY.
 *   true  = shown (original behaviour)
 *   false = hidden
 *
 * To hide a feature: set its flag to `false` and tag the UI code that reads it
 * with a `HIDDEN-FEATURE:<id>` comment. To re-enable: set it back to `true`.
 *
 * See HIDDEN-FEATURES.md for the full registry, screenshots and notes.
 */
export const FEATURE_VISIBILITY = {
  /** 001 — Viewer gizmo / camera-control button cluster in the 3D viewer. */
  viewerGizmoButtons: true,
} as const

export type FeatureKey = keyof typeof FEATURE_VISIBILITY

/** Returns whether a feature should be visible. Unknown keys default to visible. */
export function isFeatureVisible(key: FeatureKey): boolean {
  return FEATURE_VISIBILITY[key] ?? true
}
