import type { Tool } from '@pascal-app/editor'
import { structureToolConfigs } from '@pascal-app/editor'

const configById = Object.fromEntries(structureToolConfigs.map((c) => [c.id, c]))

/** Icons for tools beyond the short `structureToolConfigs` list. */
const EXTRA_TOOL_ICONS: Partial<Record<Tool, string>> = {
  chimney: '/icons/roof.webp',
  dormer: '/icons/roof.webp',
  skylight: '/icons/roof.webp',
  'solar-panel': '/icons/mesh.webp',
  'box-vent': '/icons/mesh.webp',
  'ridge-vent': '/icons/mesh.webp',
  'property-line': '/icons/site.webp',
}

const EXTRA_TOOL_LABELS: Partial<Record<Tool, string>> = {
  chimney: 'Chimney',
  dormer: 'Dormer',
  skylight: 'Skylight',
  'solar-panel': 'Solar panels',
  'box-vent': 'Box vent',
  'ridge-vent': 'Ridge vent',
  'property-line': 'Property line',
}

export function getEditorToolIcon(tool: Tool): string {
  return EXTRA_TOOL_ICONS[tool] ?? configById[tool as keyof typeof configById]?.iconSrc ?? '/icons/wall.webp'
}

export function getEditorToolLabel(tool: Tool): string {
  return EXTRA_TOOL_LABELS[tool] ?? configById[tool as keyof typeof configById]?.label ?? tool
}
