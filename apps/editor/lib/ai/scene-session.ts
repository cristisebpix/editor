/**
 * Server-side editing session for the AI agent.
 *
 * The agent mutates the scene graph as plain data (not the browser Zustand
 * store — that store cannot run in this bundler/runtime). After each change we
 * persist a draft to the SQLite store and append a `scene_events` row, so the
 * open `/scene/[id]` browser tab applies the new graph live via SSE.
 */
import type { SceneOperations } from '@pascal-app/mcp/operations'
import { getSceneOperations } from '@/lib/scene-store-server'

export type SceneNode = Record<string, unknown> & { id: string; type: string }

export interface SceneGraph {
  nodes: Record<string, SceneNode>
  rootNodeIds: string[]
  collections?: Record<string, unknown>
}

export class SceneNotFoundError extends Error {
  constructor(sceneId: string) {
    super(`scene_not_found: ${sceneId}`)
    this.name = 'SceneNotFoundError'
  }
}

const CONTAINER_TYPES = new Set([
  'building',
  'level',
  'wall',
  'ceiling',
  'roof',
  'roofSegment',
  'stair',
  'shelf',
])

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export class SceneSession {
  readonly sceneId: string
  #ops: SceneOperations
  #graph: SceneGraph
  #name: string
  #projectId: string | null
  #ownerId: string | null
  #thumbnailUrl: string | null
  #version: number
  #undoStack: SceneGraph[] = []
  #redoStack: SceneGraph[] = []

  constructor(
    ops: SceneOperations,
    sceneId: string,
    graph: SceneGraph,
    meta: {
      name: string
      projectId: string | null
      ownerId: string | null
      thumbnailUrl: string | null
      version: number
    },
  ) {
    this.#ops = ops
    this.sceneId = sceneId
    this.#graph = graph
    this.#name = meta.name
    this.#projectId = meta.projectId
    this.#ownerId = meta.ownerId
    this.#thumbnailUrl = meta.thumbnailUrl
    this.#version = meta.version
  }

  // ── reads ──────────────────────────────────────────────────────────────────

  allNodes(): SceneNode[] {
    return Object.values(this.#graph.nodes)
  }

  getNode(id: string): SceneNode | null {
    return this.#graph.nodes[id] ?? null
  }

  nodesByType(type: string): SceneNode[] {
    return this.allNodes().filter((n) => n.type === type)
  }

  /** Deep clone of the current graph (used by headless builders/exporters). */
  toGraph(): SceneGraph {
    return clone(this.#graph)
  }

  // ── mutations ────────────────────────────────────────────────────────────

  #snapshot(): void {
    this.#undoStack.push(clone(this.#graph))
    if (this.#undoStack.length > 40) this.#undoStack.shift()
    this.#redoStack = []
  }

  #attach(node: SceneNode, parentId?: string): void {
    this.#graph.nodes[node.id] = node
    if (!parentId) {
      if (!this.#graph.rootNodeIds.includes(node.id)) this.#graph.rootNodeIds.push(node.id)
      return
    }
    node.parentId = parentId
    const parent = this.#graph.nodes[parentId]
    if (parent && Array.isArray((parent as { children?: unknown[] }).children)) {
      const children = (parent as { children: unknown[] }).children
      if (!children.includes(node.id)) children.push(node.id)
    }
  }

  addNode(node: SceneNode, parentId?: string): string {
    this.#snapshot()
    this.#attach(node, parentId)
    return node.id
  }

  /**
   * Shallow-merge a patch into an existing node (used for material/paint edits
   * and other in-place property changes). Snapshots first so it participates in
   * undo. Patch values set to `undefined` clear that field. Returns false when
   * the id is unknown.
   */
  updateNode(id: string, patch: Record<string, unknown>): boolean {
    const node = this.#graph.nodes[id]
    if (!node) return false
    this.#snapshot()
    Object.assign(node, patch)
    return true
  }

  addNodes(entries: Array<{ node: SceneNode; parentId?: string }>): string[] {
    this.#snapshot()
    const ids: string[] = []
    for (const entry of entries) {
      this.#attach(entry.node, entry.parentId)
      ids.push(entry.node.id)
    }
    return ids
  }

  #collectDescendants(id: string): string[] {
    const out: string[] = []
    const stack = [id]
    const seen = new Set<string>()
    while (stack.length > 0) {
      const current = stack.pop()!
      if (seen.has(current)) continue
      seen.add(current)
      out.push(current)
      const node = this.#graph.nodes[current]
      const children = node && (node as { children?: unknown[] }).children
      if (Array.isArray(children)) {
        for (const child of children) {
          if (typeof child === 'string') stack.push(child)
          else if (child && typeof child === 'object' && 'id' in child) {
            stack.push(String((child as { id: string }).id))
          }
        }
      }
      for (const candidate of this.allNodes()) {
        if (candidate.parentId === current) stack.push(candidate.id)
      }
    }
    return out
  }

  removeNode(id: string, cascade = false): string[] {
    const node = this.#graph.nodes[id]
    if (!node) return []
    const descendants = this.#collectDescendants(id)
    if (!cascade && descendants.length > 1) {
      throw new Error(`Node ${id} has ${descendants.length - 1} child(ren); pass cascade=true.`)
    }
    this.#snapshot()
    const toRemove = new Set(descendants)
    for (const removeId of toRemove) delete this.#graph.nodes[removeId]
    this.#graph.rootNodeIds = this.#graph.rootNodeIds.filter((rootId) => !toRemove.has(rootId))
    // Detach from any parent's children arrays.
    for (const candidate of this.allNodes()) {
      const children = (candidate as { children?: unknown[] }).children
      if (Array.isArray(children)) {
        ;(candidate as { children: unknown[] }).children = children.filter((child) => {
          const childId = typeof child === 'string' ? child : String((child as { id?: string })?.id)
          return !toRemove.has(childId)
        })
      }
    }
    return [...toRemove]
  }

  undo(steps = 1): number {
    let done = 0
    for (let i = 0; i < steps; i++) {
      const previous = this.#undoStack.pop()
      if (!previous) break
      this.#redoStack.push(clone(this.#graph))
      this.#graph = previous
      done++
    }
    return done
  }

  redo(steps = 1): number {
    let done = 0
    for (let i = 0; i < steps; i++) {
      const next = this.#redoStack.pop()
      if (!next) break
      this.#undoStack.push(clone(this.#graph))
      this.#graph = next
      done++
    }
    return done
  }

  // ── persistence / live sync ─────────────────────────────────────────────

  async publishLive(kind: string): Promise<void> {
    const graph = clone(this.#graph)
    const meta = await this.#ops.saveScene({
      id: this.sceneId,
      name: this.#name,
      projectId: this.#projectId,
      ownerId: this.#ownerId,
      thumbnailUrl: this.#thumbnailUrl,
      graph: graph as never,
      expectedVersion: this.#version,
      saveMode: 'draft',
      publish: false,
      operation: kind,
    } as never)
    this.#version = (meta as { version: number }).version
    if (this.#ops.canAppendSceneEvents) {
      await this.#ops.appendSceneEvent({
        sceneId: this.sceneId,
        version: this.#version,
        kind,
        graph: graph as never,
      })
    }
  }
}

export async function createChatSession(sceneId: string): Promise<SceneSession> {
  const ops = await getSceneOperations()
  const scene = (await ops.loadStoredScene(sceneId)) as
    | (SceneGraph & {
        id: string
        name: string
        projectId: string | null
        ownerId: string | null
        thumbnailUrl: string | null
        version: number
        graph: SceneGraph
      })
    | null
  if (!scene) throw new SceneNotFoundError(sceneId)

  const graph = clone(scene.graph) as SceneGraph
  if (!graph.collections) graph.collections = {}

  return new SceneSession(ops, sceneId, graph, {
    name: scene.name,
    projectId: scene.projectId ?? null,
    ownerId: scene.ownerId ?? null,
    thumbnailUrl: scene.thumbnailUrl ?? null,
    version: scene.version,
  })
}
