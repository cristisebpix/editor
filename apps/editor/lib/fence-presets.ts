import type { ToolDefaults } from '@pascal-app/editor'

/** Preset placed via `toolDefaults.fence` → `createFenceOnCurrentLevel` (see nodes fence tool). */
export type FencePreset = {
  id: string
  label: string
  toolDefaults: ToolDefaults
}

const BASE: ToolDefaults = {
  thickness: 0.08,
  baseHeight: 0.22,
  postSpacing: 2,
  postSize: 0.1,
  topRailHeight: 0.04,
  groundClearance: 0,
  edgeInset: 0.015,
  baseStyle: 'grounded',
  showInfill: true,
  style: 'slat',
}

/** Slat / picket fences (default Pascal look). */
const SLAT_PRESETS: FencePreset[] = [
  { id: 'fence-slat-10', label: 'Slat 1.0 m', toolDefaults: { ...BASE, style: 'slat', height: 1.0 } },
  { id: 'fence-slat-12', label: 'Slat 1.2 m', toolDefaults: { ...BASE, style: 'slat', height: 1.2 } },
  { id: 'fence-slat-15', label: 'Slat 1.5 m', toolDefaults: { ...BASE, style: 'slat', height: 1.5 } },
  { id: 'fence-slat-18', label: 'Slat 1.8 m', toolDefaults: { ...BASE, style: 'slat', height: 1.8 } },
  { id: 'fence-slat-21', label: 'Slat 2.1 m', toolDefaults: { ...BASE, style: 'slat', height: 2.1 } },
  { id: 'fence-slat-24', label: 'Slat 2.4 m', toolDefaults: { ...BASE, style: 'slat', height: 2.4 } },
]

/** Horizontal rail fences. */
const RAIL_PRESETS: FencePreset[] = [
  {
    id: 'fence-rail-12',
    label: 'Rail 1.2 m',
    toolDefaults: {
      ...BASE,
      style: 'rail',
      height: 1.2,
      postSpacing: 2.4,
      topRailHeight: 0.06,
    },
  },
  {
    id: 'fence-rail-15',
    label: 'Rail 1.5 m',
    toolDefaults: {
      ...BASE,
      style: 'rail',
      height: 1.5,
      postSpacing: 2.4,
      topRailHeight: 0.06,
    },
  },
  {
    id: 'fence-rail-18',
    label: 'Rail 1.8 m',
    toolDefaults: {
      ...BASE,
      style: 'rail',
      height: 1.8,
      postSpacing: 2.4,
      topRailHeight: 0.06,
    },
  },
  {
    id: 'fence-rail-open',
    label: 'Rail (posts only)',
    toolDefaults: {
      ...BASE,
      style: 'rail',
      height: 1.2,
      postSpacing: 2.8,
      showInfill: false,
      topRailHeight: 0.08,
    },
  },
  {
    id: 'fence-rail-float-12',
    label: 'Floating rail',
    toolDefaults: {
      ...BASE,
      style: 'rail',
      baseStyle: 'floating',
      height: 1.2,
      groundClearance: 0.12,
      postSpacing: 2.4,
    },
  },
]

/** Solid privacy / board fences. */
const PRIVACY_PRESETS: FencePreset[] = [
  {
    id: 'fence-privacy-15',
    label: 'Privacy 1.5 m',
    toolDefaults: {
      ...BASE,
      style: 'privacy',
      height: 1.5,
      thickness: 0.1,
      postSpacing: 0.9,
      postSize: 0.12,
      baseHeight: 0.18,
    },
  },
  {
    id: 'fence-privacy-18',
    label: 'Privacy 1.8 m',
    toolDefaults: {
      ...BASE,
      style: 'privacy',
      height: 1.8,
      thickness: 0.1,
      postSpacing: 0.9,
      postSize: 0.12,
      baseHeight: 0.18,
    },
  },
  {
    id: 'fence-privacy-21',
    label: 'Privacy 2.1 m',
    toolDefaults: {
      ...BASE,
      style: 'privacy',
      height: 2.1,
      thickness: 0.12,
      postSpacing: 0.85,
      postSize: 0.14,
      baseHeight: 0.2,
    },
  },
  {
    id: 'fence-privacy-24',
    label: 'Privacy 2.4 m',
    toolDefaults: {
      ...BASE,
      style: 'privacy',
      height: 2.4,
      thickness: 0.12,
      postSpacing: 0.85,
      postSize: 0.14,
      baseHeight: 0.2,
    },
  },
  {
    id: 'fence-privacy-float-18',
    label: 'Floating privacy',
    toolDefaults: {
      ...BASE,
      style: 'privacy',
      baseStyle: 'floating',
      height: 1.8,
      thickness: 0.1,
      groundClearance: 0.1,
      postSpacing: 0.9,
    },
  },
]

export const FENCE_PRESET_GROUPS = [
  { id: 'fences-slat', title: 'Fences — Slat', presets: SLAT_PRESETS },
  { id: 'fences-rail', title: 'Fences — Rail', presets: RAIL_PRESETS },
  { id: 'fences-privacy', title: 'Fences — Privacy', presets: PRIVACY_PRESETS },
] as const

export const ALL_FENCE_PRESETS: FencePreset[] = [
  ...SLAT_PRESETS,
  ...RAIL_PRESETS,
  ...PRIVACY_PRESETS,
]
