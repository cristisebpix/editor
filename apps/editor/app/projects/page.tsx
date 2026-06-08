'use client'

import type { SceneMeta } from '@/components/scene-loader'
import { getLastProjectId, loadLocalEditorScene } from '@/lib/demo-scene'
import {
  STARTER_PROJECTS,
  type StarterProject,
  starterThumbnailPath,
} from '@/lib/starter-projects'
import { cn } from '@/lib/utils'
import { Building2, Home, Layers, Loader2, Sparkles } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  } catch {
    return iso
  }
}

function ProjectCard({
  href,
  title,
  description,
  badge,
  icon,
  highlighted,
}: {
  href: string
  title: string
  description: string
  badge?: string
  icon: React.ReactNode
  highlighted?: boolean
}) {
  return (
    <Link
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-2xl border bg-card/80 p-5 shadow-sm transition-all duration-200',
        'hover:-translate-y-0.5 hover:border-border hover:shadow-md',
        highlighted
          ? 'border-foreground/20 ring-2 ring-foreground/10'
          : 'border-border/60',
      )}
      href={href}
    >
      <div
        className={cn(
          'mb-4 flex h-12 w-12 items-center justify-center rounded-xl ring-1',
          highlighted
            ? 'bg-foreground text-background ring-foreground/20'
            : 'bg-accent text-foreground ring-border/50',
        )}
      >
        {icon}
      </div>
      {badge ? (
        <span className="mb-2 w-fit rounded-full bg-accent px-2 py-0.5 font-medium text-[10px] text-muted-foreground uppercase tracking-wide">
          {badge}
        </span>
      ) : null}
      <h2 className="font-semibold text-base tracking-tight group-hover:text-foreground">
        {title}
      </h2>
      <p className="mt-1.5 text-muted-foreground text-sm leading-relaxed">{description}</p>
      <span className="mt-4 font-medium text-foreground/80 text-xs group-hover:text-foreground">
        Open project →
      </span>
    </Link>
  )
}

function StarterProjectCard({ project }: { project: StarterProject }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  return (
    <Link
      className={cn(
        'group flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card/80 shadow-sm transition-all duration-200',
        'hover:-translate-y-0.5 hover:border-border hover:shadow-md',
      )}
      href={`/?demo=${project.id}`}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-accent/80 to-accent/30">
        {status !== 'error' ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt={`${project.name} floor plan`}
            className={cn(
              'h-full w-full object-cover transition-opacity duration-500',
              status === 'ready' ? 'opacity-100' : 'opacity-0',
            )}
            loading="lazy"
            onError={() => setStatus('error')}
            onLoad={() => setStatus('ready')}
            src={starterThumbnailPath(project.id)}
          />
        ) : null}
        {status !== 'ready' ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
            {status === 'loading' ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin" strokeWidth={1.5} />
                <span className="text-[11px]">Rendering plan…</span>
              </>
            ) : (
              <Building2 className="h-10 w-10 text-muted-foreground/50" strokeWidth={1.25} />
            )}
          </div>
        ) : null}
        <span className="absolute top-2 left-2 rounded-full bg-background/85 px-2 py-0.5 font-medium text-[10px] text-foreground/80 uppercase tracking-wide backdrop-blur-sm">
          {project.tag}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-semibold text-sm tracking-tight group-hover:text-foreground">
          {project.name}
        </h3>
        <p className="mt-1.5 line-clamp-3 text-muted-foreground text-xs leading-relaxed">
          {project.description}
        </p>
        <span className="mt-3 font-medium text-foreground/80 text-xs group-hover:text-foreground">
          Open & edit →
        </span>
      </div>
    </Link>
  )
}

export default function ProjectsPage() {
  const [scenes, setScenes] = useState<SceneMeta[]>([])
  const [loading, setLoading] = useState(true)
  const [hasLocal, setHasLocal] = useState(false)
  const [localNodeCount, setLocalNodeCount] = useState(0)
  const lastOpen = getLastProjectId()

  useEffect(() => {
    const local = loadLocalEditorScene()
    setHasLocal(Boolean(local))
    setLocalNodeCount(local ? Object.keys(local.nodes).length : 0)

    fetch('/api/scenes?limit=50', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return []
        const payload = (await res.json()) as { scenes?: SceneMeta[] } | SceneMeta[]
        return Array.isArray(payload) ? payload : (payload.scenes ?? [])
      })
      .then(setScenes)
      .catch(() => setScenes([]))
      .finally(() => setLoading(false))
  }, [])

  const starterHighlighted = lastOpen === 'starter' || (!hasLocal && scenes.length === 0)
  const localHighlighted = lastOpen === 'local' && hasLocal

  const savedScenes = useMemo(() => scenes.filter((s) => s.id), [scenes])

  return (
    <div className="min-h-screen bg-gradient-to-b from-neutral-50 via-background to-neutral-100 text-foreground dark:from-neutral-950 dark:via-background dark:to-neutral-950">
      <header className="sticky top-0 z-10 border-border/50 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-foreground text-background shadow-sm">
              <Home aria-hidden className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <div>
              <p className="font-semibold text-lg tracking-tight">3dhome</p>
              <p className="text-muted-foreground text-sm">Choose a project to open in the editor</p>
            </div>
          </div>
          <Link
            className="rounded-lg border border-border/60 bg-background px-3 py-2 font-medium text-sm shadow-sm transition-colors hover:bg-accent"
            href="/?load=blank"
          >
            New blank project
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <section>
          <h1 className="font-bold text-2xl tracking-tight sm:text-3xl">Your projects</h1>
          <p className="mt-2 max-w-xl text-muted-foreground text-sm leading-relaxed">
            Open the starter two-bedroom house, continue your last edit in this browser, or pick a
            saved scene from the server.
          </p>
        </section>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ProjectCard
            badge="Recommended"
            description="80 m² layout with walls, two bedrooms, bath, doors and windows — the default demo house."
            highlighted={starterHighlighted}
            href="/?load=starter"
            icon={<Sparkles aria-hidden className="h-6 w-6" strokeWidth={1.75} />}
            title="Two-bedroom starter"
          />
          <ProjectCard
            badge={hasLocal ? 'Autosaved' : 'Empty'}
            description={
              hasLocal
                ? `Continue where you left off (${localNodeCount} nodes in this browser).`
                : 'No saved work in this browser yet — start from the template or edit and we will autosave.'
            }
            highlighted={localHighlighted}
            href={hasLocal ? '/?load=local' : '/?load=starter'}
            icon={<Layers aria-hidden className="h-6 w-6" strokeWidth={1.75} />}
            title="My workspace"
          />
        </div>

        <section className="mt-12">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-semibold text-lg tracking-tight">Starter projects</h2>
              <p className="mt-1 text-muted-foreground text-sm">
                Six ready-made homes — open any one to edit it. Thumbnails are AI-rendered
                bird&apos;s-eye floor plans.
              </p>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {STARTER_PROJECTS.map((project) => (
              <StarterProjectCard key={project.id} project={project} />
            ))}
          </div>
        </section>

        <section className="mt-12">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-semibold text-lg tracking-tight">Saved scenes</h2>
              <p className="mt-1 text-muted-foreground text-sm">Stored on this dev server (SQLite).</p>
            </div>
          </div>

          {loading ? (
            <div className="mt-6 flex items-center gap-2 text-muted-foreground text-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading scenes…
            </div>
          ) : savedScenes.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-border/60 border-dashed bg-card/40 p-10 text-center">
              <p className="text-muted-foreground text-sm">No server scenes yet.</p>
              <p className="mt-2 text-muted-foreground text-xs">
                Use Save in the editor (when enabled) or create one from the API.
              </p>
            </div>
          ) : (
            <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {savedScenes.map((scene) => (
                <li key={scene.id}>
                  <Link
                    className={cn(
                      'block overflow-hidden rounded-2xl border border-border/60 bg-card/80 shadow-sm transition-all duration-200',
                      'hover:-translate-y-0.5 hover:border-border hover:shadow-md',
                      lastOpen === scene.id && 'ring-2 ring-foreground/10',
                    )}
                    href={`/scene/${scene.id}`}
                    onClick={() => {
                      try {
                        sessionStorage.setItem('3dhome-last-project', scene.id)
                      } catch {
                        // ignore
                      }
                    }}
                  >
                    <div className="flex aspect-[4/3] items-center justify-center bg-gradient-to-br from-accent/80 to-accent/30">
                      {scene.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          alt=""
                          className="h-full w-full object-cover"
                          src={scene.thumbnailUrl}
                        />
                      ) : (
                        <Layers className="h-10 w-10 text-muted-foreground/50" strokeWidth={1.25} />
                      )}
                    </div>
                    <div className="p-4">
                      <h3 className="truncate font-semibold text-sm">{scene.name}</h3>
                      <p className="mt-1 flex justify-between text-muted-foreground text-xs">
                        <span>{scene.nodeCount} nodes</span>
                        <time dateTime={scene.updatedAt}>{formatDate(scene.updatedAt)}</time>
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}
