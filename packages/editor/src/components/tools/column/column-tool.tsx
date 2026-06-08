import '../../../three-types'

import {
  COLUMN_PRESETS,
  ColumnNode,
  type ColumnNode as ColumnNodeType,
  type ColumnPresetId,
  emitter,
  type GridEvent,
  type LevelNode,
  useScene,
} from '@pascal-app/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Group } from 'three'
import { sfxEmitter } from '../../../lib/sfx-bus'
import useEditor from '../../../store/use-editor'
import { CursorSphere } from '../shared/cursor-sphere'

const COLUMN_ICON = (
  // eslint-disable-next-line @next/next/no-img-element
  <img
    alt="Column"
    src="/icons/column.webp"
    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
  />
)

const roundToHalf = (value: number) => Math.round(value * 2) / 2
const DEFAULT_COLUMN_PRESET_ID = 'basicPillar' satisfies ColumnPresetId

function getColumnPresetId(): ColumnPresetId {
  const seeded = useEditor.getState().toolDefaults.column?.presetId
  if (typeof seeded === 'string' && seeded in COLUMN_PRESETS) {
    return seeded as ColumnPresetId
  }
  return DEFAULT_COLUMN_PRESET_ID
}

function createColumnFromPreset(presetId: ColumnPresetId, position: [number, number, number]) {
  const { label, ...preset } = COLUMN_PRESETS[presetId]
  return ColumnNode.parse({
    name: label,
    position,
    rotation: 0,
    ...preset,
  })
}

type ColumnToolProps = {
  currentLevelId: LevelNode['id'] | null
  onPlaced?: (nodeId: ColumnNodeType['id']) => void
}

export const ColumnTool: React.FC<ColumnToolProps> = ({ currentLevelId, onPlaced }) => {
  const [, setCursorPosition] = useState<[number, number, number] | null>(null)
  const cursorRef = useRef<Group>(null)
  const columnDefaults = useEditor((state) => state.toolDefaults.column)
  const previewHeight = useMemo(() => {
    const presetId = getColumnPresetId()
    const preset = COLUMN_PRESETS[presetId]
    return Math.max(preset.height ?? 2.5, 0.5)
  }, [columnDefaults])

  useEffect(() => {
    if (!currentLevelId) return

    const onGridMove = (event: GridEvent) => {
      const nextPosition: [number, number, number] = [
        roundToHalf(event.localPosition[0]),
        0,
        roundToHalf(event.localPosition[2]),
      ]
      setCursorPosition(nextPosition)
      cursorRef.current?.position.set(nextPosition[0], event.localPosition[1], nextPosition[2])
    }

    const onGridClick = (event: GridEvent) => {
      const position: [number, number, number] = [
        roundToHalf(event.localPosition[0]),
        0,
        roundToHalf(event.localPosition[2]),
      ]
      const column = createColumnFromPreset(getColumnPresetId(), position)
      useScene.getState().createNode(column, currentLevelId)
      onPlaced?.(column.id)
      sfxEmitter.emit('sfx:structure-build')
    }

    emitter.on('grid:move', onGridMove)
    emitter.on('grid:click', onGridClick)

    return () => {
      emitter.off('grid:move', onGridMove)
      emitter.off('grid:click', onGridClick)
    }
  }, [currentLevelId, onPlaced])

  if (!currentLevelId) return null

  return (
    <CursorSphere
      color="#a78bfa"
      height={previewHeight}
      ref={cursorRef}
      showTooltip
      tooltipContent={COLUMN_ICON}
    />
  )
}
