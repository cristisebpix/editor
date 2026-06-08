'use client'

import {
  type AnimationEffect,
  type AnyNodeId,
  type Interactive,
  type ItemNode,
  type LightEffect,
  useInteractive,
  useRegistry,
  useScene,
} from '@pascal-app/core'
import {
  baseMaterial,
  type ColorPreset,
  createDefaultMaterial,
  createSurfaceRoleMaterial,
  ErrorBoundary,
  glassMaterial,
  NodeRenderer,
  type RenderShading,
  resolveCdnUrl,
  useGLTFKTX2,
  useItemLightPool,
  useNodeEvents,
  useViewer,
} from '@pascal-app/viewer'
import { useAnimations } from '@react-three/drei'
import { Clone } from '@react-three/drei/core/Clone'
import { useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AnimationAction, Group, Material, Mesh } from 'three'
import { MathUtils } from 'three'
import { positionLocal, smoothstep, time } from 'three/tsl'

type MutableMaterial = Material & {
  depthTest?: boolean
  opacity?: number
  opacityNode?: unknown
  transparent?: boolean
  wireframe?: boolean
}

const getMaterialForOriginal = (
  original: Material,
  shading: RenderShading,
  textures: boolean,
  colorPreset: ColorPreset,
  originalMaterials: boolean,
): Material => {
  // Show the asset's own embedded material/colors untouched.
  if (originalMaterials) return original
  if (original.name.toLowerCase() === 'glass') {
    return glassMaterial
  }
  if (!textures) return createSurfaceRoleMaterial('furnishing', colorPreset)
  return baseMaterial(shading)
}

// We overwrite `mesh.material` with the normalized library material, which would
// otherwise discard the asset's original material. Stash it the first time so the
// "Original materials" toggle can restore it without reloading the GLB.
const ORIGINAL_MATERIAL_KEY = '__pascalOriginalMaterial'

const stashOriginal = (mesh: Mesh): Material | Material[] => {
  const existing = mesh.userData[ORIGINAL_MATERIAL_KEY] as Material | Material[] | undefined
  if (existing) return existing
  mesh.userData[ORIGINAL_MATERIAL_KEY] = mesh.material
  return mesh.material
}

const BrokenItemFallback = ({ node }: { node: ItemNode }) => {
  const handlers = useNodeEvents(node, 'item')
  const shading = useViewer((s) => s.shading)
  const [w, h, d] = node.asset.dimensions
  const material = useMemo(() => {
    const next = createDefaultMaterial('#ef4444', 1, shading) as MutableMaterial
    next.opacity = 0.6
    next.transparent = true
    next.wireframe = true
    next.needsUpdate = true
    return next
  }, [shading])

  return (
    <mesh position-y={h / 2} {...handlers}>
      <boxGeometry args={[w, h, d]} />
      <primitive attach="material" object={material} />
    </mesh>
  )
}

export const ItemRenderer = ({ node }: { node: ItemNode }) => {
  const ref = useRef<Group>(null!)

  useRegistry(node.id, node.type, ref)

  return (
    <group position={node.position} ref={ref} rotation={node.rotation} visible={node.visible}>
      <ErrorBoundary fallback={<BrokenItemFallback node={node} />}>
        <Suspense fallback={<PreviewModel node={node} />}>
          <ModelRenderer node={node} />
        </Suspense>
      </ErrorBoundary>
      {node.children?.map((childId) => (
        <NodeRenderer key={childId} nodeId={childId} />
      ))}
    </group>
  )
}

const previewOpacity = smoothstep(0.42, 0.55, positionLocal.y.add(time.mul(-0.2)).mul(10).fract())
const previewMaterialCache = new Map<RenderShading, Material>()

function getPreviewMaterial(shading: RenderShading): Material {
  const cached = previewMaterialCache.get(shading)
  if (cached) return cached

  const material = createDefaultMaterial('#cccccc', 1, shading) as MutableMaterial
  material.depthTest = false
  material.opacityNode = previewOpacity
  material.transparent = true
  material.needsUpdate = true
  previewMaterialCache.set(shading, material)
  return material
}

const PreviewModel = ({ node }: { node: ItemNode }) => {
  const shading = useViewer((s) => s.shading)
  const handlers = useNodeEvents(node, 'item')
  return (
    <mesh
      material={getPreviewMaterial(shading)}
      position-y={node.asset.dimensions[1] / 2}
      {...handlers}
    >
      <boxGeometry
        args={[node.asset.dimensions[0], node.asset.dimensions[1], node.asset.dimensions[2]]}
      />
    </mesh>
  )
}

const multiplyScales = (
  a: [number, number, number],
  b: [number, number, number],
): [number, number, number] => [a[0] * b[0], a[1] * b[1], a[2] * b[2]]

const ModelRenderer = ({ node }: { node: ItemNode }) => {
  const [shouldLoadModel, setShouldLoadModel] = useState(false)

  useEffect(() => {
    if (shouldLoadModel) return
    if (typeof window === 'undefined') {
      setShouldLoadModel(true)
      return
    }

    const scheduleIdle = window.requestIdleCallback ?? ((callback) => window.setTimeout(callback, 250))
    const cancelIdle = window.cancelIdleCallback ?? window.clearTimeout
    const handle = scheduleIdle(() => setShouldLoadModel(true), { timeout: 1_500 })

    return () => cancelIdle(handle)
  }, [shouldLoadModel])

  if (!shouldLoadModel) return <PreviewModel node={node} />

  return <GltfModelRenderer node={node} />
}

const GltfModelRenderer = ({ node }: { node: ItemNode }) => {
  const gltf = useGLTFKTX2(resolveCdnUrl(node.asset.src) || '') as any
  const { scene, nodes, animations } = gltf
  const ref = useRef<Group>(null!)
  const { actions } = useAnimations(animations, ref)
  const shading = useViewer((s) => s.shading)
  const textures = useViewer((s) => s.textures)
  const colorPreset = useViewer((s) => s.colorPreset)
  const originalMaterials = useViewer((s) => s.originalItemMaterials)
  // Freeze the interactive definition at mount — asset schemas don't change at runtime
  const interactiveRef = useRef(node.asset.interactive)

  if (nodes?.cutout) {
    nodes.cutout.visible = false
  }

  const handlers = useNodeEvents(node, 'item')

  useEffect(() => {
    if (!node.parentId) return
    useScene.getState().dirtyNodes.add(node.parentId as AnyNodeId)
  }, [node.parentId])

  useEffect(() => {
    const interactive = interactiveRef.current
    if (!interactive) return
    useInteractive.getState().initItem(node.id, interactive)
    return () => useInteractive.getState().removeItem(node.id)
  }, [node.id])

  // Apply materials to the rendered clone (ref) rather than the cached source
  // scene. `<Clone>` keeps its own mesh instances, so mutating the source scene
  // would not update what's on screen when these toggles change.
  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    root.traverse((child) => {
      const mesh = child as Mesh
      if (!mesh.isMesh) return
      if (mesh.name === 'cutout') {
        mesh.visible = false
        return
      }

      let hasGlass = false

      // Resolve against the asset's original material, not whatever we may
      // have already swapped in on a previous render.
      const original = stashOriginal(mesh)

      // Handle both single material and material array cases
      if (Array.isArray(original)) {
        mesh.material = original.map((mat) =>
          getMaterialForOriginal(mat, shading, textures, colorPreset, originalMaterials),
        )
        hasGlass = mesh.material.some((mat) => mat.name === 'glass')

        // Fix geometry groups that reference materialIndex beyond the material
        // array length — this causes three-mesh-bvh to crash with
        // "Cannot read properties of undefined (reading 'side')"
        const matCount = mesh.material.length
        if (mesh.geometry.groups.length > 0) {
          for (const group of mesh.geometry.groups) {
            if (group.materialIndex !== undefined && group.materialIndex >= matCount) {
              group.materialIndex = 0
            }
          }
        }
      } else {
        mesh.material = getMaterialForOriginal(
          original,
          shading,
          textures,
          colorPreset,
          originalMaterials,
        )
        hasGlass = mesh.material.name === 'glass'
      }
      mesh.castShadow = !hasGlass
      mesh.receiveShadow = !hasGlass
    })
  }, [shading, textures, colorPreset, originalMaterials])

  const interactive = interactiveRef.current
  const animEffect =
    interactive?.effects.find((e): e is AnimationEffect => e.kind === 'animation') ?? null
  const lightEffects =
    interactive?.effects.filter((e): e is LightEffect => e.kind === 'light') ?? []

  // useGLTF caches scenes, and Clone shares child geometry/material references.
  // Undo can unmount one item while another clone of the same asset still needs them.
  return (
    <>
      <Clone
        dispose={null}
        object={scene}
        position={node.asset.offset}
        ref={ref}
        rotation={node.asset.rotation}
        scale={multiplyScales(node.asset.scale || [1, 1, 1], node.scale || [1, 1, 1])}
        {...handlers}
      />
      {animations.length > 0 && (
        <ItemAnimation
          actions={actions}
          animations={animations}
          animEffect={animEffect}
          interactive={interactive ?? null}
          nodeId={node.id}
        />
      )}
      {lightEffects.map((effect, i) => (
        <ItemLightRegistrar
          effect={effect}
          index={i}
          interactive={interactive!}
          key={i}
          nodeId={node.id}
        />
      ))}
    </>
  )
}

const ItemAnimation = ({
  nodeId,
  animEffect,
  interactive,
  actions,
  animations,
}: {
  nodeId: AnyNodeId
  animEffect: AnimationEffect | null
  interactive: Interactive | null
  actions: Record<string, AnimationAction | null>
  animations: { name: string }[]
}) => {
  const activeClipRef = useRef<string | null>(null)
  const fadingOutRef = useRef<AnimationAction | null>(null)

  // Reactive: derive target clip name — only re-renders when the clip name itself changes
  const targetClip = useInteractive((s) => {
    const values = s.items[nodeId]?.controlValues
    if (!animEffect) return animations[0]?.name ?? null
    const toggleIndex = interactive!.controls.findIndex((c) => c.kind === 'toggle')
    const isOn = toggleIndex >= 0 ? Boolean(values?.[toggleIndex]) : false
    return isOn
      ? (animEffect.clips.on ?? null)
      : (animEffect.clips.off ?? animEffect.clips.loop ?? null)
  })

  // When target clip changes: kick off the transition
  useEffect(() => {
    // Cancel any ongoing fade-out immediately
    if (fadingOutRef.current) {
      fadingOutRef.current.timeScale = 0
      fadingOutRef.current = null
    }
    // Move current clip to fade-out
    if (activeClipRef.current && activeClipRef.current !== targetClip) {
      const old = actions[activeClipRef.current]
      if (old?.isRunning()) fadingOutRef.current = old
    }
    // Start new clip at timeScale 0.01 (as 0 would cause isRunning to be false and thus not play at all), then fade in to 1
    activeClipRef.current = targetClip
    if (targetClip) {
      const next = actions[targetClip]
      if (next) {
        next.timeScale = 0.01
        next.play()
      }
    }
  }, [targetClip, actions])

  // useFrame: only lerping — no logic
  useFrame((_, delta) => {
    if (fadingOutRef.current) {
      const action = fadingOutRef.current
      action.timeScale = MathUtils.lerp(action.timeScale, 0, Math.min(delta * 5, 1))
      if (action.timeScale < 0.01) {
        action.timeScale = 0
        fadingOutRef.current = null
      }
    }
    if (activeClipRef.current) {
      const action = actions[activeClipRef.current]
      if (action?.isRunning() && action.timeScale < 1) {
        action.timeScale = MathUtils.lerp(action.timeScale, 1, Math.min(delta * 5, 1))
        if (1 - action.timeScale < 0.01) action.timeScale = 1
      }
    }
  })

  return null
}

const ItemLightRegistrar = ({
  nodeId,
  effect,
  interactive,
  index,
}: {
  nodeId: AnyNodeId
  effect: LightEffect
  interactive: Interactive
  index: number
}) => {
  useEffect(() => {
    const key = `${nodeId}:${index}`
    useItemLightPool.getState().register(key, nodeId, effect, interactive)
    return () => useItemLightPool.getState().unregister(key)
  }, [nodeId, index, effect, interactive])

  return null
}

export default ItemRenderer
