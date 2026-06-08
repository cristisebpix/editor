import {
  normalizeToolDefaults,
  type StructureTool,
  type Tool,
  type ToolDefaults,
  useEditor,
} from '@pascal-app/editor'

type ActivateOptions = {
  structureLayer?: 'zones' | 'elements'
  phase?: 'site' | 'structure' | 'furnish'
}

function resolvePhase(tool: Tool): 'site' | 'structure' | 'furnish' {
  if (tool === 'property-line') return 'site'
  if (tool === 'item') return 'furnish'
  return 'structure'
}

function resolveStructureLayer(tool: Tool, override?: 'zones' | 'elements'): 'zones' | 'elements' {
  if (override) return override
  if (tool === 'zone') return 'zones'
  return 'elements'
}

/** Activates any editor placement tool and optionally seeds the next node. */
export function activateEditorTool(
  tool: Tool,
  defaults?: ToolDefaults,
  options?: ActivateOptions,
) {
  const editor = useEditor.getState()
  const previousTool = editor.tool
  if (previousTool && previousTool !== tool) {
    editor.setToolDefaults(previousTool, null)
  }
  const phase = options?.phase ?? resolvePhase(tool)
  editor.setPhase(phase)
  editor.setMode('build')
  if (phase === 'structure') {
    editor.setStructureLayer(resolveStructureLayer(tool, options?.structureLayer))
  }
  editor.setToolDefaults(
    tool,
    defaults ? normalizeToolDefaults(tool, defaults) : null,
  )
  editor.setTool(tool)
}

/** @deprecated Use activateEditorTool — kept for structure-only call sites. */
export function activateBuildVariant(
  tool: StructureTool,
  defaults?: ToolDefaults,
  options?: Omit<ActivateOptions, 'phase'>,
) {
  activateEditorTool(tool, defaults, options)
}

export function toolDefaultsMatch(
  a: ToolDefaults | undefined,
  b: ToolDefaults | undefined,
): boolean {
  if (!a && !b) return true
  if (!a || !b) return false
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const key of keys) {
    if (a[key] !== b[key]) return false
  }
  return true
}
