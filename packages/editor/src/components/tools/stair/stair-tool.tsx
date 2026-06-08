import {

  emitter,

  type GridEvent,

  type LevelNode,

  StairNode,

  StairSegmentNode,

  type StairType,

  useScene,

} from '@pascal-app/core'

import { useViewer } from '@pascal-app/viewer'

import { useEffect, useMemo, useRef } from 'react'

import * as THREE from 'three'

import { sfxEmitter } from '../../../lib/sfx-bus'

import { CursorSphere } from '../shared/cursor-sphere'

import useEditor, { type ToolDefaults } from '../../../store/use-editor'

import {

  DEFAULT_CURVED_STAIR_INNER_RADIUS,

  DEFAULT_CURVED_STAIR_SWEEP_ANGLE,

  DEFAULT_SPIRAL_SHOW_CENTER_COLUMN,

  DEFAULT_SPIRAL_SHOW_STEP_SUPPORTS,

  DEFAULT_SPIRAL_STAIR_SWEEP_ANGLE,

  DEFAULT_SPIRAL_TOP_LANDING_DEPTH,

  DEFAULT_SPIRAL_TOP_LANDING_MODE,

  DEFAULT_STAIR_ATTACHMENT_SIDE,

  DEFAULT_STAIR_FILL_TO_FLOOR,

  DEFAULT_STAIR_HEIGHT,

  DEFAULT_STAIR_LENGTH,

  DEFAULT_STAIR_RAILING_HEIGHT,

  DEFAULT_STAIR_RAILING_MODE,

  DEFAULT_STAIR_STEP_COUNT,

  DEFAULT_STAIR_THICKNESS,

  DEFAULT_STAIR_TYPE,

  DEFAULT_STAIR_WIDTH,

} from './stair-defaults'



const GRID_OFFSET = 0.02

const PREVIEW_COLOR = '#818cf8'

const STAIR_TYPES: StairType[] = ['straight', 'curved', 'spiral']



const STAIR_CURSOR_ICONS: Record<StairType, string> = {

  straight: '/icons/stairs.webp',

  curved: '/icons/stairs-curved.webp',

  spiral: '/icons/stairs-spiral.webp',

}



export type StairPlacementSeed = {

  stairType: StairType

  sweepAngle: number

}



export function resolveStairPlacementSeed(seeded: ToolDefaults = {}): StairPlacementSeed {

  const rawType = seeded.stairType

  const stairType: StairType =

    typeof rawType === 'string' && STAIR_TYPES.includes(rawType as StairType)

      ? (rawType as StairType)

      : DEFAULT_STAIR_TYPE

  const sweepAngle =

    typeof seeded.sweepAngle === 'number'

      ? seeded.sweepAngle

      : stairType === 'spiral'

        ? DEFAULT_SPIRAL_STAIR_SWEEP_ANGLE

        : DEFAULT_CURVED_STAIR_SWEEP_ANGLE

  return { stairType, sweepAngle }

}



function readStairPlacementSeed(): StairPlacementSeed {

  return resolveStairPlacementSeed(useEditor.getState().toolDefaults.stair ?? {})

}



const previewMaterial = new THREE.MeshStandardMaterial({

  color: PREVIEW_COLOR,

  depthWrite: false,

  opacity: 0.35,

  transparent: true,

})



/**

 * Straight-run ghost (legacy extruded profile).

 */

function createStraightPreviewGeometry(): THREE.BufferGeometry {

  const riserHeight = DEFAULT_STAIR_HEIGHT / DEFAULT_STAIR_STEP_COUNT

  const treadDepth = DEFAULT_STAIR_LENGTH / DEFAULT_STAIR_STEP_COUNT



  const shape = new THREE.Shape()

  shape.moveTo(0, 0)



  for (let i = 0; i < DEFAULT_STAIR_STEP_COUNT; i++) {

    shape.lineTo(i * treadDepth, (i + 1) * riserHeight)

    shape.lineTo((i + 1) * treadDepth, (i + 1) * riserHeight)

  }



  shape.lineTo(DEFAULT_STAIR_LENGTH, 0)

  shape.lineTo(0, 0)



  const geometry = new THREE.ExtrudeGeometry(shape, {

    steps: 1,

    depth: DEFAULT_STAIR_WIDTH,

    bevelEnabled: false,

  })



  const matrix = new THREE.Matrix4()

  matrix.makeRotationY(-Math.PI / 2)

  matrix.setPosition(DEFAULT_STAIR_WIDTH / 2, 0, 0)

  geometry.applyMatrix4(matrix)



  return geometry

}



function StraightStairPreview() {

  const geometry = useMemo(() => createStraightPreviewGeometry(), [])

  useEffect(() => () => geometry.dispose(), [geometry])

  return <mesh castShadow geometry={geometry} material={previewMaterial} />

}



/** Curved / spiral ghost — arc steps matching placed geometry. */

function CurvedStairPreview({

  stairType,

  sweepAngle,

}: {

  stairType: 'curved' | 'spiral'

  sweepAngle: number

}) {

  const isSpiral = stairType === 'spiral'

  const stepCount = DEFAULT_STAIR_STEP_COUNT

  const innerRadius = DEFAULT_CURVED_STAIR_INNER_RADIUS

  const outerRadius = innerRadius + DEFAULT_STAIR_WIDTH

  const stepHeight = DEFAULT_STAIR_HEIGHT / stepCount

  const thickness = DEFAULT_STAIR_THICKNESS

  const stepSweep = sweepAngle / stepCount

  const spiralColumnRadius = Math.max(0.05, Math.min(innerRadius * 0.72, innerRadius - 0.03))



  const steps = useMemo(() => {

    return Array.from({ length: stepCount }, (_, index) => {

      const startAngle = -sweepAngle / 2 + stepSweep * index

      const endAngle = startAngle + stepSweep

      const geometry = new THREE.RingGeometry(

        innerRadius,

        outerRadius,

        24,

        1,

        startAngle,

        endAngle - startAngle,

      )

      geometry.rotateX(-Math.PI / 2)

      return {

        geometry,

        y: isSpiral ? stepHeight * index : 0,

        extrudeHeight: isSpiral
          ? thickness
          : Math.max(stepHeight * (index + 1), thickness),

      }

    })

  }, [isSpiral, innerRadius, outerRadius, stepCount, stepHeight, stepSweep, sweepAngle, thickness])



  useEffect(

    () => () => {

      for (const step of steps) step.geometry.dispose()

    },

    [steps],

  )



  const columnGeometry = useMemo(() => {

    if (!isSpiral) return null

    return new THREE.CylinderGeometry(

      spiralColumnRadius,

      spiralColumnRadius,

      DEFAULT_STAIR_HEIGHT + thickness,

      16,

    )

  }, [isSpiral, spiralColumnRadius, thickness])



  useEffect(

    () => () => {

      columnGeometry?.dispose()

    },

    [columnGeometry],

  )



  return (

    <group>

      {columnGeometry ? (

        <mesh

          castShadow

          geometry={columnGeometry}

          material={previewMaterial}

          position={[0, (DEFAULT_STAIR_HEIGHT + thickness) / 2, 0]}

        />

      ) : null}

      {steps.map((step, index) => (

        <mesh

          castShadow

          geometry={step.geometry}

          key={`${stairType}-preview-step-${index}`}

          material={previewMaterial}

          position={[0, step.y + step.extrudeHeight / 2, 0]}

          scale={[1, Math.max(step.extrudeHeight, 0.02), 1]}

        />

      ))}

    </group>

  )

}



function StairPlacementPreview({ seed }: { seed: StairPlacementSeed }) {

  if (seed.stairType === 'straight') {

    return <StraightStairPreview />

  }

  return <CurvedStairPreview stairType={seed.stairType} sweepAngle={seed.sweepAngle} />

}



function commitStairPlacement(

  levelId: LevelNode['id'],

  position: [number, number, number],

  rotation: number,

): void {

  const { createNodes, nodes } = useScene.getState()

  const { stairType, sweepAngle } = readStairPlacementSeed()



  const stairCount = Object.values(nodes).filter((n) => n.type === 'stair').length

  const typeLabel =

    stairType === 'spiral' ? 'Spiral' : stairType === 'curved' ? 'Curved' : 'Straight'

  const name = `${typeLabel} staircase ${stairCount + 1}`



  const segment = StairSegmentNode.parse({

    segmentType: 'stair',

    width: DEFAULT_STAIR_WIDTH,

    length: DEFAULT_STAIR_LENGTH,

    height: DEFAULT_STAIR_HEIGHT,

    stepCount: DEFAULT_STAIR_STEP_COUNT,

    attachmentSide: DEFAULT_STAIR_ATTACHMENT_SIDE,

    fillToFloor: DEFAULT_STAIR_FILL_TO_FLOOR,

    thickness: DEFAULT_STAIR_THICKNESS,

    position: [0, 0, 0],

  })



  const sortedLevels = Object.values(nodes)

    .filter((node): node is LevelNode => node.type === 'level')

    .sort((left, right) => left.level - right.level)

  const currentLevelIndex = sortedLevels.findIndex((level) => level.id === levelId)

  const nextLevelId = sortedLevels[currentLevelIndex + 1]?.id ?? levelId



  const stair = StairNode.parse({

    name,

    position,

    rotation,

    stairType,

    fromLevelId: levelId,

    toLevelId: nextLevelId,

    slabOpeningMode: 'destination',

    openingOffset: 0.08,

    width: DEFAULT_STAIR_WIDTH,

    totalRise: DEFAULT_STAIR_HEIGHT,

    stepCount: DEFAULT_STAIR_STEP_COUNT,

    thickness: DEFAULT_STAIR_THICKNESS,

    fillToFloor: DEFAULT_STAIR_FILL_TO_FLOOR,

    innerRadius: DEFAULT_CURVED_STAIR_INNER_RADIUS,

    sweepAngle,

    topLandingMode: DEFAULT_SPIRAL_TOP_LANDING_MODE,

    topLandingDepth: DEFAULT_SPIRAL_TOP_LANDING_DEPTH,

    showCenterColumn: DEFAULT_SPIRAL_SHOW_CENTER_COLUMN,

    showStepSupports: DEFAULT_SPIRAL_SHOW_STEP_SUPPORTS,

    railingHeight: DEFAULT_STAIR_RAILING_HEIGHT,

    railingMode: DEFAULT_STAIR_RAILING_MODE,

    children: [segment.id],

  })



  createNodes([

    { node: stair, parentId: levelId },

    { node: segment, parentId: stair.id },

  ])



  sfxEmitter.emit('sfx:structure-build')

}



export const StairTool: React.FC = () => {

  const cursorRef = useRef<THREE.Group>(null)

  const previewRef = useRef<THREE.Group>(null)

  const rotationRef = useRef(0)

  const previousGridPosRef = useRef<[number, number] | null>(null)

  const currentLevelId = useViewer((state) => state.selection.levelId)

  const stairDefaults = useEditor((state) => state.toolDefaults.stair)

  const placementSeed = useMemo(

    () => resolveStairPlacementSeed(stairDefaults ?? {}),

    [stairDefaults],

  )



  const cursorTooltip = useMemo(

    () => (

      // eslint-disable-next-line @next/next/no-img-element

      <img

        alt=""

        src={STAIR_CURSOR_ICONS[placementSeed.stairType]}

        style={{

          width: '100%',

          height: '100%',

          objectFit: 'contain',

          filter: 'drop-shadow(0px 2px 4px rgba(0,0,0,0.5))',

        }}

      />

    ),

    [placementSeed.stairType],

  )



  useEffect(() => {

    if (!currentLevelId) return



    rotationRef.current = 0

    if (previewRef.current) previewRef.current.rotation.y = 0



    const onGridMove = (event: GridEvent) => {

      const gridX = Math.round(event.localPosition[0] * 2) / 2

      const gridZ = Math.round(event.localPosition[2] * 2) / 2

      const y = event.localPosition[1]



      if (cursorRef.current) {

        cursorRef.current.position.set(gridX, y + GRID_OFFSET, gridZ)

      }



      if (previewRef.current) {

        previewRef.current.position.set(gridX, y, gridZ)

      }



      if (

        previousGridPosRef.current &&

        (gridX !== previousGridPosRef.current[0] || gridZ !== previousGridPosRef.current[1])

      ) {

        sfxEmitter.emit('sfx:grid-snap')

      }



      previousGridPosRef.current = [gridX, gridZ]

    }



    const onGridClick = (event: GridEvent) => {

      if (!currentLevelId) return



      const gridX = Math.round(event.localPosition[0] * 2) / 2

      const gridZ = Math.round(event.localPosition[2] * 2) / 2

      commitStairPlacement(currentLevelId, [gridX, 0, gridZ], rotationRef.current)

    }



    const onKeyDown = (event: KeyboardEvent) => {

      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {

        return

      }



      const ROTATION_STEP = Math.PI / 4

      let rotationDelta = 0

      if (event.key === 'r' || event.key === 'R') rotationDelta = ROTATION_STEP

      else if (event.key === 't' || event.key === 'T') rotationDelta = -ROTATION_STEP



      if (rotationDelta !== 0) {

        event.preventDefault()

        sfxEmitter.emit('sfx:item-rotate')

        rotationRef.current += rotationDelta

        if (previewRef.current) {

          previewRef.current.rotation.y = rotationRef.current

        }

      }

    }



    emitter.on('grid:move', onGridMove)

    emitter.on('grid:click', onGridClick)

    window.addEventListener('keydown', onKeyDown)



    return () => {

      emitter.off('grid:move', onGridMove)

      emitter.off('grid:click', onGridClick)

      window.removeEventListener('keydown', onKeyDown)

    }

  }, [currentLevelId, placementSeed.stairType, placementSeed.sweepAngle])



  return (

    <group>

      <CursorSphere ref={cursorRef} tooltipContent={cursorTooltip} />



      <group ref={previewRef}>

        <StairPlacementPreview
          key={`${placementSeed.stairType}-${placementSeed.sweepAngle}`}
          seed={placementSeed}
        />

      </group>

    </group>

  )

}


