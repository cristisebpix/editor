import type { Tool, ToolDefaults } from '../store/use-editor'
import { buildDoorPlacementSeed } from './door-placement-seed'
import { buildWindowPlacementSeed } from './window-placement-seed'

/** Expand Build-tile partial defaults into full placement seeds. */
export function normalizeToolDefaults(tool: Tool, partial: ToolDefaults): ToolDefaults {
  switch (tool) {
    case 'door':
      return buildDoorPlacementSeed(partial) as ToolDefaults
    case 'window':
      return buildWindowPlacementSeed(partial) as ToolDefaults
    default:
      return partial
  }
}
