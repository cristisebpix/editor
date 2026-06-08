import type { DoorNode } from '@pascal-app/core'
import type { ToolDefaults } from '../store/use-editor'

const frenchDoorSegments: DoorNode['segments'] = [
  {
    type: 'glass',
    heightRatio: 0.76,
    columnRatios: [1, 1],
    dividerThickness: 0.025,
    panelDepth: 0.01,
    panelInset: 0.04,
  },
  {
    type: 'panel',
    heightRatio: 0.24,
    columnRatios: [1],
    dividerThickness: 0.03,
    panelDepth: 0.012,
    panelInset: 0.035,
  },
]

const foldingDoorSegments: DoorNode['segments'] = [
  {
    type: 'panel',
    heightRatio: 1,
    columnRatios: [1],
    dividerThickness: 0.02,
    panelDepth: 0.008,
    panelInset: 0.025,
  },
]

const hingedDoorSegments: DoorNode['segments'] = [
  {
    type: 'panel',
    heightRatio: 0.4,
    columnRatios: [1],
    dividerThickness: 0.03,
    panelDepth: 0.01,
    panelInset: 0.04,
  },
  {
    type: 'panel',
    heightRatio: 0.6,
    columnRatios: [1],
    dividerThickness: 0.03,
    panelDepth: 0.01,
    panelInset: 0.04,
  },
]

const defaultDoorDimensions: Record<DoorNode['doorType'], { width: number; height: number }> = {
  hinged: { width: 0.9, height: 2.1 },
  double: { width: 1.5, height: 2.1 },
  french: { width: 1.5, height: 2.1 },
  folding: { width: 1.8, height: 2.1 },
  pocket: { width: 0.9, height: 2.1 },
  barn: { width: 1, height: 2.1 },
  sliding: { width: 1.5, height: 2.1 },
  'garage-sectional': { width: 2.7, height: 2.4 },
  'garage-rollup': { width: 2.7, height: 2.4 },
  'garage-tiltup': { width: 2.7, height: 2.4 },
}

const defaultDoorSegmentsByType: Record<DoorNode['doorType'], DoorNode['segments']> = {
  hinged: hingedDoorSegments,
  double: hingedDoorSegments,
  french: frenchDoorSegments,
  folding: foldingDoorSegments,
  pocket: foldingDoorSegments,
  barn: foldingDoorSegments,
  sliding: frenchDoorSegments,
  'garage-sectional': foldingDoorSegments,
  'garage-rollup': foldingDoorSegments,
  'garage-tiltup': foldingDoorSegments,
}

const DOOR_TYPES: DoorNode['doorType'][] = [
  'hinged',
  'double',
  'french',
  'folding',
  'pocket',
  'barn',
  'sliding',
  'garage-sectional',
  'garage-rollup',
  'garage-tiltup',
]

function resolveDoorType(partial: ToolDefaults): DoorNode['doorType'] {
  const raw = partial.doorType
  if (typeof raw === 'string' && DOOR_TYPES.includes(raw as DoorNode['doorType'])) {
    return raw as DoorNode['doorType']
  }
  return 'hinged'
}

/** Full door node fields for draft + commit (mirrors inspector type switches). */
export function buildDoorPlacementSeed(partial: ToolDefaults = {}): Partial<DoorNode> {
  const doorType = resolveDoorType(partial)
  const dimensions = defaultDoorDimensions[doorType]
  const segments = structuredClone(defaultDoorSegmentsByType[doorType])
  const base = {
    width: dimensions.width,
    height: dimensions.height,
    segments,
    ...partial,
    doorType,
  } as Partial<DoorNode>

  if (doorType === 'double' || doorType === 'french') {
    return {
      ...base,
      doorCategory: 'interior',
      leafCount: 2,
      handleSide: 'right',
      threshold: true,
      ...(doorType === 'french' ? { contentPadding: [0.045, 0.055] as [number, number] } : {}),
    }
  }

  if (doorType === 'folding') {
    return {
      ...base,
      doorCategory: 'interior',
      leafCount: 4,
      openingShape: 'rectangle',
      handle: true,
      handleSide: 'right',
      trackStyle: 'visible',
      operationState: 0.65,
      threshold: false,
      contentPadding: [0.03, 0.04],
    }
  }

  if (doorType === 'pocket') {
    return {
      ...base,
      doorCategory: 'interior',
      leafCount: 1,
      openingShape: 'rectangle',
      handle: true,
      handleSide: 'right',
      trackStyle: 'pocket',
      slideDirection: 'left',
      threshold: false,
      contentPadding: [0.035, 0.045],
    }
  }

  if (doorType === 'barn') {
    return {
      ...base,
      doorCategory: 'interior',
      leafCount: 1,
      openingShape: 'rectangle',
      handle: true,
      handleSide: 'right',
      trackStyle: 'visible',
      slideDirection: 'left',
      threshold: false,
      contentPadding: [0.035, 0.045],
    }
  }

  if (doorType === 'sliding') {
    return {
      ...base,
      doorCategory: 'interior',
      leafCount: 2,
      openingShape: 'rectangle',
      handle: true,
      handleSide: 'right',
      trackStyle: 'visible',
      slideDirection: 'left',
      threshold: false,
      contentPadding: [0.03, 0.04],
    }
  }

  if (doorType === 'garage-sectional') {
    return {
      ...base,
      doorCategory: 'garage',
      leafCount: 1,
      handle: false,
      threshold: false,
      openingShape: 'rectangle',
      trackStyle: 'overhead',
      operationState: 0,
      garagePanelCount: 4,
      contentPadding: [0.04, 0.04],
    }
  }

  if (doorType === 'garage-rollup' || doorType === 'garage-tiltup') {
    return {
      ...base,
      doorCategory: 'garage',
      leafCount: 1,
      handle: false,
      threshold: false,
      openingShape: 'rectangle',
      trackStyle: 'overhead',
      operationState: 0,
      garagePanelCount: 4,
      contentPadding: [0.04, 0.04],
    }
  }

  return {
    ...base,
    doorCategory: 'interior',
    leafCount: 1,
    threshold: true,
  }
}
