import { COLUMN_PRESETS, type ColumnPresetId } from '@pascal-app/core'
import type { Tool, ToolDefaults } from '@pascal-app/editor'
import { FENCE_PRESET_GROUPS } from '@/lib/fence-presets'
import { getEditorToolIcon, getEditorToolLabel } from '@/lib/editor-tool-icons'
import {
  DEFAULT_CURVED_STAIR_SWEEP_ANGLE,
  DEFAULT_SPIRAL_STAIR_SWEEP_ANGLE,
  structureToolConfigs,
  type StructureToolConfig,
} from '@pascal-app/editor'

export type BuildVariant = {
  id: string
  tool: Tool
  label: string
  iconSrc: string
  toolDefaults?: ToolDefaults
}

export type BuildSection = {
  id: string
  title: string
  /** Tools without sub-variants (one tile each). */
  toolIds?: StructureToolConfig['id'][]
  variants?: BuildVariant[]
}

const configById = Object.fromEntries(
  structureToolConfigs.map((c) => [c.id, c]),
) as Record<StructureToolConfig['id'], StructureToolConfig>

function icon(tool: StructureToolConfig['id']): string {
  return configById[tool]?.iconSrc ?? '/icons/wall.webp'
}

const STAIR_VARIANTS: BuildVariant[] = [
  {
    id: 'stair-straight',
    tool: 'stair',
    label: 'Straight',
    iconSrc: icon('stair'),
    toolDefaults: { stairType: 'straight' },
  },
  {
    id: 'stair-curved',
    tool: 'stair',
    label: 'Curved',
    iconSrc: icon('stair'),
    toolDefaults: {
      stairType: 'curved',
      sweepAngle: DEFAULT_CURVED_STAIR_SWEEP_ANGLE,
    },
  },
  {
    id: 'stair-spiral',
    tool: 'stair',
    label: 'Spiral',
    iconSrc: icon('stair'),
    toolDefaults: {
      stairType: 'spiral',
      sweepAngle: DEFAULT_SPIRAL_STAIR_SWEEP_ANGLE,
    },
  },
]

const ROOF_VARIANTS: BuildVariant[] = [
  { id: 'roof-gable', tool: 'roof', label: 'Gable', iconSrc: icon('roof'), toolDefaults: { roofType: 'gable' } },
  { id: 'roof-hip', tool: 'roof', label: 'Hip', iconSrc: icon('roof'), toolDefaults: { roofType: 'hip' } },
  { id: 'roof-shed', tool: 'roof', label: 'Shed', iconSrc: icon('roof'), toolDefaults: { roofType: 'shed' } },
  { id: 'roof-gambrel', tool: 'roof', label: 'Gambrel', iconSrc: icon('roof'), toolDefaults: { roofType: 'gambrel' } },
  { id: 'roof-dutch', tool: 'roof', label: 'Dutch', iconSrc: icon('roof'), toolDefaults: { roofType: 'dutch' } },
  { id: 'roof-mansard', tool: 'roof', label: 'Mansard', iconSrc: icon('roof'), toolDefaults: { roofType: 'mansard' } },
  { id: 'roof-flat', tool: 'roof', label: 'Flat', iconSrc: icon('roof'), toolDefaults: { roofType: 'flat', pitch: 0 } },
]

const COLUMN_VARIANTS: BuildVariant[] = (Object.keys(COLUMN_PRESETS) as ColumnPresetId[]).map(
  (presetId) => ({
    id: `column-${presetId}`,
    tool: 'column' as const,
    label: COLUMN_PRESETS[presetId].label,
    iconSrc: icon('column'),
    toolDefaults: { presetId },
  }),
)

const DOOR_VARIANTS: BuildVariant[] = [
  { id: 'door-hinged', tool: 'door', label: 'Hinged', iconSrc: icon('door'), toolDefaults: { doorType: 'hinged' } },
  { id: 'door-double', tool: 'door', label: 'Double', iconSrc: icon('door'), toolDefaults: { doorType: 'double' } },
  { id: 'door-french', tool: 'door', label: 'French', iconSrc: icon('door'), toolDefaults: { doorType: 'french' } },
  { id: 'door-folding', tool: 'door', label: 'Folding', iconSrc: icon('door'), toolDefaults: { doorType: 'folding' } },
  { id: 'door-pocket', tool: 'door', label: 'Pocket', iconSrc: icon('door'), toolDefaults: { doorType: 'pocket' } },
  { id: 'door-barn', tool: 'door', label: 'Barn', iconSrc: icon('door'), toolDefaults: { doorType: 'barn' } },
  { id: 'door-sliding', tool: 'door', label: 'Sliding', iconSrc: icon('door'), toolDefaults: { doorType: 'sliding' } },
  {
    id: 'door-garage-sectional',
    tool: 'door',
    label: 'Garage sectional',
    iconSrc: icon('door'),
    toolDefaults: { doorCategory: 'garage', doorType: 'garage-sectional', width: 2.4, height: 2.1 },
  },
  {
    id: 'door-garage-rollup',
    tool: 'door',
    label: 'Garage roll-up',
    iconSrc: icon('door'),
    toolDefaults: { doorCategory: 'garage', doorType: 'garage-rollup', width: 2.4, height: 2.1 },
  },
  {
    id: 'door-garage-tiltup',
    tool: 'door',
    label: 'Garage tilt-up',
    iconSrc: icon('door'),
    toolDefaults: { doorCategory: 'garage', doorType: 'garage-tiltup', width: 2.4, height: 2.1 },
  },
]

const WINDOW_VARIANTS: BuildVariant[] = [
  { id: 'window-fixed', tool: 'window', label: 'Fixed', iconSrc: icon('window'), toolDefaults: { windowType: 'fixed' } },
  { id: 'window-sliding', tool: 'window', label: 'Sliding', iconSrc: icon('window'), toolDefaults: { windowType: 'sliding' } },
  { id: 'window-casement', tool: 'window', label: 'Casement', iconSrc: icon('window'), toolDefaults: { windowType: 'casement' } },
  { id: 'window-awning', tool: 'window', label: 'Awning', iconSrc: icon('window'), toolDefaults: { windowType: 'awning' } },
  { id: 'window-single-hung', tool: 'window', label: 'Single hung', iconSrc: icon('window'), toolDefaults: { windowType: 'single-hung' } },
  { id: 'window-double-hung', tool: 'window', label: 'Double hung', iconSrc: icon('window'), toolDefaults: { windowType: 'double-hung' } },
  { id: 'window-bay', tool: 'window', label: 'Bay', iconSrc: icon('window'), toolDefaults: { windowType: 'bay' } },
  { id: 'window-bow', tool: 'window', label: 'Bow', iconSrc: icon('window'), toolDefaults: { windowType: 'bow' } },
  { id: 'window-louvered', tool: 'window', label: 'Louvered', iconSrc: icon('window'), toolDefaults: { windowType: 'louvered' } },
]

const ROOF_ACCESSORY_TOOLS: Tool[] = [
  'chimney',
  'dormer',
  'skylight',
  'solar-panel',
  'box-vent',
  'ridge-vent',
]

const ROOF_ACCESSORY_VARIANTS: BuildVariant[] = ROOF_ACCESSORY_TOOLS.map((tool) => ({
  id: `roof-${tool}`,
  tool,
  label: getEditorToolLabel(tool),
  iconSrc: getEditorToolIcon(tool),
}))

const SITE_VARIANTS: BuildVariant[] = [
  {
    id: 'site-property-line',
    tool: 'property-line',
    label: getEditorToolLabel('property-line'),
    iconSrc: getEditorToolIcon('property-line'),
  },
]

/** Build sidebar sections with Pascal-style subcategories for structural elements. */
export const buildSections: BuildSection[] = [
  {
    id: 'basics',
    title: 'Structure',
    toolIds: ['wall', 'slab', 'ceiling', 'zone', 'spawn', 'shelf', 'elevator'],
  },
  { id: 'doors', title: 'Doors', variants: DOOR_VARIANTS },
  { id: 'windows', title: 'Windows', variants: WINDOW_VARIANTS },
  { id: 'stairs', title: 'Stairs', variants: STAIR_VARIANTS },
  { id: 'roofs', title: 'Roofs', variants: ROOF_VARIANTS },
  { id: 'roof-accessories', title: 'Roof elements', variants: ROOF_ACCESSORY_VARIANTS },
  { id: 'columns', title: 'Columns', variants: COLUMN_VARIANTS },
  ...FENCE_PRESET_GROUPS.map((group) => ({
    id: group.id,
    title: group.title,
    variants: group.presets.map((preset) => ({
      id: preset.id,
      tool: 'fence' as const,
      label: preset.label,
      iconSrc: icon('fence'),
      toolDefaults: preset.toolDefaults,
    })),
  })),
  { id: 'site', title: 'Site', variants: SITE_VARIANTS },
]

export function getStructureToolConfig(id: StructureToolConfig['id']): StructureToolConfig {
  return configById[id]
}
