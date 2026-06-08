/**
 * Headless builder for the curated starter projects.
 *
 * We reuse the exact same `design_home` engine the AI agent uses, run against a
 * throwaway in-memory `SceneSession` (no DB, no live publish), and read the
 * resulting graph back out. This guarantees the starter projects are built with
 * the same rules as live AI edits — hallway spine, doors, windows, wall-side
 * tagging and furniture — so they are fully functional and editable.
 *
 * Server-only: pulls in the scene-tools/session stack.
 */
import { BuildingNode, LevelNode, SiteNode } from '@pascal-app/core/schema'
import type { SceneOperations } from '@pascal-app/mcp/operations'
import { executeTool } from '@/lib/ai/scene-tools'
import { type SceneGraph, SceneSession } from '@/lib/ai/scene-session'
import { getStarterProject } from '@/lib/starter-projects'

function blankGraph(): { graph: SceneGraph; levelId: string } {
  const level = LevelNode.parse({ level: 0, children: [] }) as unknown as Record<string, unknown> & {
    id: string
  }
  const building = BuildingNode.parse({ children: [level.id] }) as unknown as Record<
    string,
    unknown
  > & { id: string }
  const site = SiteNode.parse({ children: [building.id] }) as unknown as Record<string, unknown> & {
    id: string
  }
  level.parentId = building.id
  building.parentId = site.id

  return {
    graph: {
      nodes: {
        [site.id]: site as never,
        [building.id]: building as never,
        [level.id]: level as never,
      },
      rootNodeIds: [site.id],
      collections: {},
    },
    levelId: level.id,
  }
}

// `design_home` only ever touches in-memory graph mutators on the session, so a
// no-op operations object is enough — we never persist or publish here.
const NOOP_OPS = {} as unknown as SceneOperations

/** Build the full, furnished scene graph for a starter project id. */
export async function buildStarterGraph(id: string): Promise<SceneGraph> {
  const spec = getStarterProject(id)
  if (!spec) throw new Error(`Unknown starter project "${id}".`)

  const { graph, levelId } = blankGraph()
  const session = new SceneSession(NOOP_OPS, `starter:${id}`, graph, {
    name: spec.name,
    projectId: 'starter-projects',
    ownerId: null,
    thumbnailUrl: null,
    version: 0,
  })

  const result = await executeTool(
    'design_home',
    {
      rooms: spec.rooms,
      garden: spec.garden,
      shape: spec.shape,
      furnish: true,
      levelId,
    },
    session,
  )

  if (!result.ok) {
    throw new Error(result.error ?? `Failed to build starter project "${id}".`)
  }

  return session.toGraph()
}
