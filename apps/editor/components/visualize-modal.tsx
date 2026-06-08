'use client'

import { useScene } from '@pascal-app/core'
import { useViewer } from '@pascal-app/viewer'
import {
  Download,
  ImageIcon,
  Loader2,
  RefreshCw,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { renderPlan, type PlanRender, type RoomInfo } from '@/lib/visualize/plan-render'
import {
  DEFAULT_STYLE_ID,
  DESIGN_STYLES,
  STYLE_CATEGORIES,
  getStyle,
} from '@/lib/visualize/styles'

const CACHE_KEY = 'pascal-visualize-cache-v1'

interface StyleCache {
  planUrl?: string
  rooms: Record<string, string>
}
type Cache = Record<string, StyleCache>

function loadCache(): Cache {
  if (typeof window === 'undefined') return {}
  try {
    return JSON.parse(window.localStorage.getItem(CACHE_KEY) ?? '{}') as Cache
  } catch {
    return {}
  }
}

function saveCache(cache: Cache) {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    /* quota / privacy mode — non-fatal */
  }
}

async function downloadImage(url: string, filename: string) {
  try {
    const res = await fetch(url)
    const blob = await res.blob()
    const objectUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = objectUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(objectUrl)
  } catch {
    window.open(url, '_blank')
  }
}

export function VisualizeModal({ onClose }: { onClose: () => void }) {
  const nodes = useScene((s) => s.nodes)
  const levelId = useViewer((s) => s.selection.levelId)

  const [styleId, setStyleId] = useState(DEFAULT_STYLE_ID)
  const [cache, setCache] = useState<Cache>(() => loadCache())
  const [planLoading, setPlanLoading] = useState(false)
  const [roomLoading, setRoomLoading] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const cancelRef = useRef(false)

  // Schematic plan (reference image + room manifest) recomputed from the scene.
  const plan: PlanRender | null = useMemo(
    () => renderPlan(nodes, levelId),
    [nodes, levelId],
  )

  useEffect(() => {
    return () => {
      cancelRef.current = true
    }
  }, [])

  const styleCache = cache[styleId] ?? { rooms: {} }
  const planUrl = styleCache.planUrl

  const updateCache = useCallback(
    (mut: (entry: StyleCache) => void) => {
      setCache((prev) => {
        const next: Cache = JSON.parse(JSON.stringify(prev))
        const entry: StyleCache = next[styleId] ?? { rooms: {} }
        mut(entry)
        next[styleId] = entry
        saveCache(next)
        return next
      })
    },
    [styleId],
  )

  const generateFloorplan = useCallback(async (): Promise<string | null> => {
    if (!plan) return null
    setError(null)
    setPlanLoading(true)
    try {
      const res = await fetch('/api/visualize/floorplan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          styleId,
          planDataUrl: plan.dataUrl,
          rooms: plan.rooms,
          footprint: plan.footprint,
        }),
      })
      const data = (await res.json()) as { url?: string; error?: string }
      if (!res.ok || !data.url) throw new Error(data.error ?? 'Failed to render floor plan.')
      const url = data.url
      updateCache((entry) => {
        entry.planUrl = url
      })
      return url
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to render floor plan.')
      return null
    } finally {
      setPlanLoading(false)
    }
  }, [plan, styleId, updateCache])

  const generateRoom = useCallback(
    async (room: RoomInfo, anchor?: string) => {
      setError(null)
      setRoomLoading((prev) => new Set(prev).add(room.id))
      try {
        const res = await fetch('/api/visualize/room', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ styleId, room, anchorImageUrl: anchor ?? planUrl }),
        })
        const data = (await res.json()) as { url?: string; error?: string }
        if (!res.ok || !data.url) throw new Error(data.error ?? 'Failed to render room.')
        const url = data.url
        updateCache((entry) => {
          entry.rooms[room.id] = url
        })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to render room.')
      } finally {
        setRoomLoading((prev) => {
          const next = new Set(prev)
          next.delete(room.id)
          return next
        })
      }
    },
    [styleId, planUrl, updateCache],
  )

  // Generate the styled plan first, then every room (reusing the plan as a
  // consistency anchor). Sequential to keep palette coherent and avoid rate limits.
  const generateAll = useCallback(async () => {
    if (!plan || busy) return
    cancelRef.current = false
    setBusy(true)
    setError(null)
    const anchor = (await generateFloorplan()) ?? planUrl
    for (const room of plan.rooms) {
      if (cancelRef.current) break
      await generateRoom(room, anchor ?? undefined)
    }
    setBusy(false)
  }, [plan, busy, generateFloorplan, generateRoom, planUrl])

  const currentStyle = getStyle(styleId)

  const body = (
    <div className="fixed inset-0 z-[200] flex flex-col bg-background text-foreground">
      {/* Header */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border/60 px-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white">
            <Wand2 className="h-4 w-4" />
          </span>
          <div>
            <h2 className="font-semibold text-sm leading-tight">Visualize</h2>
            <p className="text-[11px] text-muted-foreground leading-tight">
              AI floor-plan &amp; room renders
            </p>
          </div>
        </div>
        <button
          aria-label="Close"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          onClick={onClose}
          type="button"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Style picker */}
        <aside className="flex w-72 shrink-0 flex-col border-r border-border/60">
          <div className="border-b border-border/60 px-4 py-3">
            <p className="font-medium text-xs">Design style</p>
            <p className="text-[11px] text-muted-foreground">
              {currentStyle?.name} · {DESIGN_STYLES.length} styles
            </p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {STYLE_CATEGORIES.map((cat) => (
              <div className="mb-4" key={cat}>
                <p className="mb-2 px-1 font-medium text-[11px] text-muted-foreground uppercase tracking-wide">
                  {cat}
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {DESIGN_STYLES.filter((s) => s.category === cat).map((s) => (
                    <button
                      className={cn(
                        'rounded-lg border px-2.5 py-2 text-left text-xs transition-colors',
                        styleId === s.id
                          ? 'border-violet-400/60 bg-violet-500/10 font-medium text-foreground'
                          : 'border-border/50 text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                      )}
                      key={s.id}
                      onClick={() => setStyleId(s.id)}
                      type="button"
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="shrink-0 border-t border-border/60 p-3">
            <button
              className={cn(
                'flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-medium text-sm text-white transition-opacity',
                'bg-gradient-to-r from-violet-500 to-fuchsia-500',
                busy || !plan ? 'cursor-not-allowed opacity-60' : 'hover:opacity-90',
              )}
              disabled={busy || !plan}
              onClick={generateAll}
              type="button"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Generating…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" /> Generate all
                </>
              )}
            </button>
            {busy ? (
              <button
                className="mt-2 w-full rounded-lg px-3 py-1.5 text-muted-foreground text-xs hover:bg-accent"
                onClick={() => {
                  cancelRef.current = true
                }}
                type="button"
              >
                Stop after current
              </button>
            ) : null}
          </div>
        </aside>

        {/* Content */}
        <main className="min-h-0 flex-1 overflow-y-auto bg-muted/20 px-6 py-5">
          {error ? (
            <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-red-500 text-sm">
              {error}
            </div>
          ) : null}

          {!plan ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground">
              <ImageIcon className="mb-3 h-10 w-10 opacity-40" />
              <p className="font-medium text-sm">No floor plan detected</p>
              <p className="mt-1 max-w-sm text-xs">
                Build or generate a home first (try the AI Chat: “design a 3-bedroom house”), then
                come back to Visualize it.
              </p>
            </div>
          ) : (
            <>
              {/* Floor-plan render */}
              <section className="mb-8">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-sm">Bird&apos;s-eye floor plan</h3>
                    <p className="text-[11px] text-muted-foreground">
                      {plan.footprint.widthM} × {plan.footprint.depthM} m ·{' '}
                      {plan.rooms.length} rooms
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {planUrl ? (
                      <button
                        className="flex items-center gap-1.5 rounded-lg border border-border/60 px-3 py-1.5 text-xs hover:bg-accent"
                        onClick={() => downloadImage(planUrl, `floorplan-${styleId}.jpg`)}
                        type="button"
                      >
                        <Download className="h-3.5 w-3.5" /> Download
                      </button>
                    ) : null}
                    <button
                      className="flex items-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-background text-xs disabled:opacity-50"
                      disabled={planLoading}
                      onClick={generateFloorplan}
                      type="button"
                    >
                      {planLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : planUrl ? (
                        <RefreshCw className="h-3.5 w-3.5" />
                      ) : (
                        <Wand2 className="h-3.5 w-3.5" />
                      )}
                      {planUrl ? 'Regenerate' : 'Generate'}
                    </button>
                  </div>
                </div>
                <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card">
                  {planUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      alt="Styled floor plan"
                      className="mx-auto max-h-[60vh] w-full object-contain"
                      src={planUrl}
                    />
                  ) : (
                    <div className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        alt="Floor plan schematic"
                        className="mx-auto max-h-[55vh] w-full object-contain opacity-90"
                        src={plan.dataUrl}
                      />
                      {planLoading ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-background/60 backdrop-blur-sm">
                          <div className="flex items-center gap-2 text-sm">
                            <Loader2 className="h-4 w-4 animate-spin" /> Rendering in{' '}
                            {currentStyle?.name}…
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              </section>

              {/* Rooms */}
              <section>
                <h3 className="mb-3 font-semibold text-sm">Rooms</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {plan.rooms.map((room) => {
                    const url = styleCache.rooms[room.id]
                    const loading = roomLoading.has(room.id)
                    return (
                      <div
                        className="flex flex-col overflow-hidden rounded-xl border border-border/60 bg-card"
                        key={room.id}
                      >
                        <div className="relative aspect-[4/3] bg-muted/40">
                          {url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              alt={room.name}
                              className="h-full w-full object-cover"
                              src={url}
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center">
                              <ImageIcon className="h-8 w-8 text-muted-foreground/40" />
                            </div>
                          )}
                          {loading ? (
                            <div className="absolute inset-0 flex items-center justify-center bg-background/60 backdrop-blur-sm">
                              <Loader2 className="h-5 w-5 animate-spin" />
                            </div>
                          ) : null}
                        </div>
                        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-xs">{room.name}</p>
                            <p className="truncate text-[11px] text-muted-foreground capitalize">
                              {room.roomType} · {room.widthM}×{room.depthM}m
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {url ? (
                              <button
                                aria-label="Download"
                                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                                onClick={() =>
                                  downloadImage(url, `${room.name}-${styleId}.jpg`)
                                }
                                type="button"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                            <button
                              aria-label={url ? 'Regenerate' : 'Generate'}
                              className="flex h-7 items-center gap-1 rounded-md bg-foreground px-2 text-[11px] text-background disabled:opacity-50"
                              disabled={loading}
                              onClick={() => generateRoom(room)}
                              type="button"
                            >
                              {url ? (
                                <RefreshCw className="h-3 w-3" />
                              ) : (
                                <Wand2 className="h-3 w-3" />
                              )}
                              {url ? '' : 'Render'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  )

  if (typeof document === 'undefined') return null
  return createPortal(body, document.body)
}
