import { NextResponse } from 'next/server'
import { buildStarterGraph } from '@/lib/starter-projects-build'
import { getStarterProject } from '@/lib/starter-projects'
import type { SceneGraph } from '@/lib/ai/scene-session'

export const runtime = 'nodejs'

// Starter graphs are deterministic, so build each one once per server process.
const graphCache = new Map<string, SceneGraph>()

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const spec = getStarterProject(id)
  if (!spec) {
    return NextResponse.json({ error: 'Unknown starter project.' }, { status: 404 })
  }

  try {
    let graph = graphCache.get(id)
    if (!graph) {
      graph = await buildStarterGraph(id)
      graphCache.set(id, graph)
    }
    return NextResponse.json(
      { id, name: spec.name, graph },
      { headers: { 'Cache-Control': 'public, max-age=3600' } },
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to build starter project.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
