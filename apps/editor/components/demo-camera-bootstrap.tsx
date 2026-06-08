'use client'

import { emitter, useScene } from '@pascal-app/core'
import { useViewer } from '@pascal-app/viewer'
import { useEffect, useRef } from 'react'

/**
 * Frames the camera once the demo scene is in the store (uses saved level camera when present).
 */
export function DemoCameraBootstrap() {
  const framedRef = useRef(false)

  useEffect(() => {
    const tryFrame = () => {
      if (framedRef.current) return

      const { nodes } = useScene.getState()
      const nodeList = Object.values(nodes)
      if (nodeList.length < 10) return

      const levelWithCamera = nodeList.find(
        (n) => n.type === 'level' && n.camera?.position && n.camera?.target,
      )

      framedRef.current = true
      useViewer.getState().setLevelMode('stacked')

      if (levelWithCamera?.camera) {
        emitter.emit('camera:go-to-position', {
          position: levelWithCamera.camera.position as [number, number, number],
          target: levelWithCamera.camera.target as [number, number, number],
        })
        return
      }

      emitter.emit('camera-controls:fit-scene', {})
    }

    tryFrame()
    return useScene.subscribe(tryFrame)
  }, [])

  return null
}
