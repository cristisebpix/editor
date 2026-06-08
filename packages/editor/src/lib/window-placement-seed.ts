import type { WindowNode } from '@pascal-app/core'
import type { ToolDefaults } from '../store/use-editor'

const WINDOW_TYPES: WindowNode['windowType'][] = [
  'fixed',
  'sliding',
  'casement',
  'awning',
  'hopper',
  'single-hung',
  'double-hung',
  'bay',
  'bow',
  'louvered',
]

const defaultWindowDimensions: Record<
  WindowNode['windowType'],
  { width: number; height: number }
> = {
  fixed: { width: 1.5, height: 1.5 },
  sliding: { width: 1.8, height: 1.5 },
  casement: { width: 1.2, height: 1.4 },
  awning: { width: 1.2, height: 0.9 },
  hopper: { width: 1.2, height: 0.9 },
  'single-hung': { width: 1.2, height: 1.5 },
  'double-hung': { width: 1.2, height: 1.5 },
  bay: { width: 2.4, height: 1.5 },
  bow: { width: 2.6, height: 1.4 },
  louvered: { width: 1.2, height: 1.2 },
}

const silllessWindowTypes = new Set<WindowNode['windowType']>(['bay', 'bow'])

function resolveWindowType(partial: ToolDefaults): WindowNode['windowType'] {
  const raw = partial.windowType
  if (typeof raw === 'string' && WINDOW_TYPES.includes(raw as WindowNode['windowType'])) {
    return raw as WindowNode['windowType']
  }
  return 'fixed'
}

/** Full window fields for draft + commit. */
export function buildWindowPlacementSeed(partial: ToolDefaults = {}): Partial<WindowNode> {
  const windowType = resolveWindowType(partial)
  const dimensions = defaultWindowDimensions[windowType]

  const base: Partial<WindowNode> = {
    width: dimensions.width,
    height: dimensions.height,
    windowType,
    openingKind: 'window',
    openingShape: 'rectangle',
    sill: !silllessWindowTypes.has(windowType),
    ...partial,
  }

  if (windowType === 'sliding') {
    return { ...base, columnRatios: [1, 1], rowRatios: [1] }
  }

  if (windowType === 'casement') {
    return { ...base, casementStyle: 'single', hingesSide: 'left' }
  }

  if (windowType === 'awning') {
    return { ...base, awningDirection: 'up' }
  }

  if (windowType === 'single-hung' || windowType === 'double-hung') {
    return { ...base, columnRatios: [1], rowRatios: [0.5, 0.5] }
  }

  if (windowType === 'bay') {
    return {
      ...base,
      columnRatios: [0.34, 0.32, 0.34],
      rowRatios: [1],
      sill: false,
    }
  }

  if (windowType === 'bow') {
    return {
      ...base,
      columnRatios: [0.2, 0.2, 0.2, 0.2, 0.2],
      rowRatios: [1],
      sill: false,
    }
  }

  if (windowType === 'louvered') {
    return { ...base, columnRatios: [1], rowRatios: [1] }
  }

  return { ...base, columnRatios: [1], rowRatios: [1] }
}
