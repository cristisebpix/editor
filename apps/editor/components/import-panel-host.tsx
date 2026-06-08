'use client'

import { useActiveSceneId } from '@/lib/ai/use-ai-session'
import { traceFloorplan, type TracedFloorplan } from '@/lib/floorplan/trace-walls'
import { useScene } from '@pascal-app/editor'
import {
  UploadCloud,
  FileImage,
  Loader2,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useState, useRef } from 'react'

interface ImportStats {
  walls: number
  rooms: number
  doors: number
  windows: number
  itemsPlaced: number
}

export function ImportPanelHost() {
  const sceneId = useActiveSceneId()
  const router = useRouter()

  const [image, setImage] = useState<string | null>(null)
  const [fileName, setFileName] = useState<string>('')
  const [scaleHint, setScaleHint] = useState<string>('')
  const [loading, setLoading] = useState<boolean>(false)
  const [starting, setStarting] = useState<boolean>(false)
  const [success, setSuccess] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<ImportStats | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const loadFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image file (PNG, JPG, or WEBP).')
      return
    }
    setFileName(file.name)
    setError(null)
    setSuccess(false)
    setStats(null)

    const reader = new FileReader()
    reader.onload = () => setImage(reader.result as string)
    reader.onerror = () => setError('Failed to read image file.')
    reader.readAsDataURL(file)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) loadFile(file)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (file) loadFile(file)
  }

  const startSession = useCallback(async () => {
    setStarting(true)
    try {
      const state = useScene.getState() as {
        nodes: Record<string, unknown>
        rootNodeIds: string[]
        collections?: Record<string, unknown>
      }
      const graph = {
        nodes: state.nodes,
        rootNodeIds: state.rootNodeIds,
        collections: state.collections ?? {},
      }
      const response = await fetch('/api/scenes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'AI session', graph }),
      })
      if (!response.ok) throw new Error(`Could not create scene (${response.status})`)
      const meta = (await response.json()) as { id: string }
      router.push(`/scene/${meta.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start AI session')
      setStarting(false)
    }
  }, [router])

  const traceImage = (dataUrl: string): Promise<TracedFloorplan> =>
    new Promise((resolve, reject) => {
      const img = new window.Image()
      img.onload = () => {
        // Cap the working resolution so tracing stays fast on large uploads.
        const maxDim = 1100
        const longSide = Math.max(img.naturalWidth, img.naturalHeight) || maxDim
        const scale = longSide > maxDim ? maxDim / longSide : 1
        const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale))
        const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) {
          reject(new Error('Could not read image pixels (no canvas context).'))
          return
        }
        ctx.drawImage(img, 0, 0, w, h)
        try {
          const data = ctx.getImageData(0, 0, w, h)
          resolve(traceFloorplan(data))
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Failed to trace floor plan.'))
        }
      }
      img.onerror = () => reject(new Error('Could not load the image for tracing.'))
      img.src = dataUrl
    })

  const handleAiBuild = async () => {
    if (!sceneId || !image) return
    setLoading(true)
    setError(null)
    setSuccess(false)
    try {
      const traced = await traceImage(image)
      if (traced.walls.length === 0) {
        throw new Error(
          'No walls could be traced from this image. Use a cleaner, higher-contrast floor-plan drawing.',
        )
      }
      const response = await fetch('/api/import-floorplan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneId,
          image,
          scaleHint: scaleHint.trim() || undefined,
          traced,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to import floor plan.')
      setStats(data.stats)
      setSuccess(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred during import.')
    } finally {
      setLoading(false)
    }
  }

  const clearAll = () => {
    setImage(null)
    setFileName('')
    setSuccess(false)
    setStats(null)
    setError(null)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
      {starting && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-sm">
          <Loader2 className="h-6 w-6 animate-spin text-foreground" />
          <p className="font-medium text-sm">Opening your live session…</p>
          <p className="text-muted-foreground text-xs">Preparing the editor — this only takes a moment.</p>
        </div>
      )}

      <div className="space-y-1">
        <h2 className="font-semibold text-sm">Import Floor Plan</h2>
        <p className="text-muted-foreground text-xs leading-relaxed">
          Upload a 2D floor-plan image and AI will reconstruct the rooms, walls, doors and windows
          as an editable 3D scene, then furnish it automatically.
        </p>
      </div>

      {/* Upload zone */}
      {!image ? (
        <div
          className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 bg-secondary/30 hover:bg-secondary/50 p-6 text-center cursor-pointer transition-colors"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
        >
          <UploadCloud className="h-10 w-10 text-muted-foreground/60 mb-2" />
          <span className="font-medium text-xs">Click or drag &amp; drop to upload</span>
          <span className="text-[10px] text-muted-foreground mt-1">PNG, JPG, or WEBP</span>
          <input
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
            ref={fileInputRef}
            type="file"
          />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Preview */}
          <div className="relative rounded-xl border border-border bg-secondary/20 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt="Floor plan preview"
              className="w-full aspect-[4/3] object-contain bg-secondary/10"
              src={image}
            />
            <div className="absolute bottom-0 inset-x-0 bg-background/90 border-t border-border/50 px-3 py-1.5 flex items-center justify-between text-[11px]">
              <span className="font-medium truncate max-w-[200px] text-muted-foreground">
                <FileImage className="h-3 w-3 inline mr-1 text-foreground" />
                {fileName}
              </span>
              <button
                className="text-muted-foreground hover:text-foreground transition-colors font-medium"
                onClick={clearAll}
                type="button"
              >
                Change
              </button>
            </div>
          </div>

          {/* AI reconstruction */}
          <div className="rounded-xl border border-border bg-card/40 p-3 space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/10 text-violet-500">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="leading-tight">
                <h3 className="font-semibold text-xs">Reconstruct in 3D</h3>
                <p className="text-[10px] text-muted-foreground">
                  AI traces rooms &amp; walls, then furnishes the result.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Scale hint (optional)
              </label>
              <input
                className="w-full rounded-lg border border-border/60 bg-muted px-2.5 py-1.5 text-xs placeholder:text-muted-foreground focus:outline-none"
                onChange={(e) => setScaleHint(e.target.value)}
                placeholder="e.g. 'total width 14 m' or '1/4 inch = 1 foot'"
                type="text"
                value={scaleHint}
              />
              <p className="text-[10px] text-muted-foreground leading-normal">
                If the plan has no dimension labels, tell the AI a known real-world size for a more
                accurate scale.
              </p>
            </div>

            {!sceneId ? (
              <button
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-border/60 bg-secondary px-3 py-2 font-medium text-xs hover:bg-accent disabled:opacity-60 transition-colors"
                disabled={starting}
                onClick={startSession}
                type="button"
              >
                <Sparkles className="h-3.5 w-3.5" /> Start a live session to reconstruct
              </button>
            ) : (
              <button
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-500 to-fuchsia-500 px-3 py-2 font-medium text-xs text-white hover:opacity-95 disabled:opacity-50 transition-opacity"
                disabled={loading}
                onClick={handleAiBuild}
                type="button"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reconstructing…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" /> Reconstruct floor plan
                  </>
                )}
              </button>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && stats && (
            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-600 dark:text-emerald-400 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold block">Floor plan reconstructed.</span>
                <span className="block leading-relaxed">
                  {stats.rooms} rooms, {stats.walls} walls, {stats.doors} doors, {stats.windows}{' '}
                  windows, {stats.itemsPlaced} items placed.
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
