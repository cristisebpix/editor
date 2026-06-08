'use client'

import {
  furnishToolConfigs,
  type FurnishToolConfig,
  useEditor,
} from '@pascal-app/editor'
import { cn } from '@/lib/utils'
import Image from 'next/image'

function activateFurnishCategory(config: FurnishToolConfig) {
  const editor = useEditor.getState()
  editor.setActiveSidebarPanel('items')
  editor.setPhase('furnish')
  editor.setMode('build')
  editor.setStructureLayer('elements')
  editor.setTool('item')
  editor.setCatalogCategory(config.catalogCategory)
}

function FurnishTile({ config }: { config: FurnishToolConfig }) {
  const activeCategory = useEditor((s) => s.catalogCategory)
  const mode = useEditor((s) => s.mode)
  const phase = useEditor((s) => s.phase)
  const isActive =
    phase === 'furnish' && mode === 'build' && activeCategory === config.catalogCategory

  return (
    <button
      className={cn(
        'flex flex-col items-center gap-2 rounded-xl border p-3 transition-all duration-200',
        isActive
          ? 'border-foreground/25 bg-accent shadow-sm ring-1 ring-border/60'
          : 'border-border/50 bg-gradient-to-br from-zinc-100 to-zinc-300/80 hover:border-border hover:to-zinc-300/95 dark:from-zinc-800 dark:to-zinc-900',
      )}
      onClick={() => activateFurnishCategory(config)}
      title={config.label}
      type="button"
    >
      <Image
        alt=""
        className={cn(
          'h-14 w-14 object-contain transition-[opacity,filter] duration-200',
          isActive ? 'opacity-100 grayscale-0' : 'opacity-80 grayscale hover:opacity-100 hover:grayscale-0',
        )}
        height={56}
        src={config.iconSrc}
        width={56}
      />
      <span className="text-center font-medium text-[11px] text-muted-foreground leading-tight">
        {config.label}
      </span>
    </button>
  )
}

/** Furniture category rail (Pascal community “Furniture” tab). */
export function FurnishPanel() {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <p className="px-4 pt-1 pb-3 text-muted-foreground text-xs leading-relaxed">
        Pick a category to open the <strong className="text-foreground">Items</strong> catalog with
        that filter. Click a model, then click the floor to place.
      </p>
      <div className="grid grid-cols-3 gap-2 px-3 pb-4">
        {furnishToolConfigs.map((config, index) => (
          <FurnishTile config={config} key={`${config.catalogCategory}-${index}`} />
        ))}
      </div>
    </div>
  )
}
