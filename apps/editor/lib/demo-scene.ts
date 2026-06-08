import type { SceneGraph } from '@pascal-app/editor'

/** Proper house layout (walls, rooms, doors, windows) — not the old demo_1 “Wawa Zone” showcase. */
export const DEMO_SCENE_PATH = '/demos/two-bedroom.json'

const LOCAL_SCENE_KEY = 'pascal-editor-scene'
const SELECTION_STORAGE_KEY = 'pascal-editor-selection'

/** Removes autosaved scene/selection from the browser (your custom build). */
export function clearLocalEditorScene(projectId?: string): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(LOCAL_SCENE_KEY)
    localStorage.removeItem(SELECTION_STORAGE_KEY)
    if (projectId) {
      localStorage.removeItem(`${SELECTION_STORAGE_KEY}:${projectId}`)
    }
  } catch {
    // ignore quota / private mode
  }
}

/** Saved scenes with only site/building/level skeleton should not block the demo. */
export function isSubstantialScene(graph: SceneGraph | null): boolean {
  if (!graph?.nodes) return false
  const nodes = Object.values(graph.nodes)
  if (nodes.some((n) => n.type === 'wall')) return true
  if (nodes.filter((n) => n.type === 'item').length >= 3) return true
  if (nodes.filter((n) => n.type === 'slab').length >= 1 && nodes.length > 8) return true
  return false
}

/** Demo export omits level → building parentId; fix so setScene keeps all nodes. */
export function prepareDemoScene(graph: SceneGraph): SceneGraph {
  const buildingId = graph.rootNodeIds.find((id) => graph.nodes[id]?.type === 'building')
  if (!buildingId) return graph

  const nodes = { ...graph.nodes }
  for (const [id, node] of Object.entries(nodes)) {
    if (node.type === 'level' && (node.parentId === null || node.parentId === undefined)) {
      nodes[id] = { ...node, parentId: buildingId }
    }
  }

  return { nodes, rootNodeIds: [...graph.rootNodeIds] }
}

export async function fetchDemoScene(): Promise<SceneGraph | null> {
  const response = await fetch(DEMO_SCENE_PATH, { cache: 'no-store' })
  if (!response.ok) return null
  const graph = (await response.json()) as SceneGraph
  return prepareDemoScene(graph)
}

/** Builds (server-side) and loads one of the curated starter projects. */
export async function fetchStarterScene(id: string): Promise<SceneGraph | null> {
  const response = await fetch(`/api/starter-projects/${encodeURIComponent(id)}`, {
    cache: 'no-store',
  })
  if (!response.ok) return null
  const payload = (await response.json()) as { graph?: SceneGraph }
  if (!payload.graph) return null
  return prepareDemoScene(payload.graph)
}

/** Reads the browser autosave used by the editor when no custom `onSave` is set. */
export function loadLocalEditorScene(): SceneGraph | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(LOCAL_SCENE_KEY)
    if (!raw) return null
    const graph = JSON.parse(raw) as SceneGraph
    if (!isSubstantialScene(graph)) return null
    return prepareDemoScene(graph)
  } catch {
    return null
  }
}

export type ProjectLoadMode = 'starter' | 'local' | 'auto' | 'blank'

const LAST_OPEN_KEY = '3dhome-last-project'

export function rememberLastProject(id: string): void {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.setItem(LAST_OPEN_KEY, id)
  } catch {
    // ignore
  }
}

export function getLastProjectId(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return sessionStorage.getItem(LAST_OPEN_KEY)
  } catch {
    return null
  }
}

export async function resolveInitialScene(mode: ProjectLoadMode): Promise<SceneGraph | null> {
  if (mode === 'blank') {
    // Start fresh: wipe the browser autosave and let the editor seed its empty
    // Site → Building → Level skeleton (returning null = default blank scene).
    clearLocalEditorScene()
    rememberLastProject('blank')
    return null
  }
  if (mode === 'starter') {
    clearLocalEditorScene()
    rememberLastProject('starter')
    return fetchDemoScene()
  }
  if (mode === 'local') {
    const local = loadLocalEditorScene()
    if (local) {
      rememberLastProject('local')
      return local
    }
    rememberLastProject('starter')
    return fetchDemoScene()
  }
  const local = loadLocalEditorScene()
  if (local) {
    rememberLastProject('local')
    return local
  }
  rememberLastProject('starter')
  return fetchDemoScene()
}
