'use client'

import {
  activateBuildVariant,
  activateEditorTool,
  toolDefaultsMatch,
} from '@/lib/activate-build-variant'
import {
  buildSections,
  getStructureToolConfig,
  type BuildVariant,
} from '@/lib/build-tool-variants'
import { BuildVariantIcon } from '@/components/build-variant-icon'
import { MaterialPaintPanel, seedDefaultPaintMaterial } from '@/components/material-paint-sidebar'
import {
  type StructureToolConfig,
  useEditor,
} from '@pascal-app/editor'
import { cn } from '@/lib/utils'
import { PaintBucket } from 'lucide-react'
import Image from 'next/image'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

function BuildToolTile({
  config,
  onActivate,
  isActive,
}: {
  config: StructureToolConfig
  onActivate: () => void
  isActive: boolean
}) {
  return (
    <button
      className={cn(
        'flex flex-col items-center gap-2 rounded-xl border p-3 transition-all duration-200',
        isActive
          ? 'border-foreground/25 bg-accent shadow-sm ring-1 ring-border/60'
          : 'border-border/50 bg-gradient-to-br from-zinc-100 to-zinc-300/80 hover:border-border hover:to-zinc-300/95 dark:from-zinc-800 dark:to-zinc-900',
      )}
      onClick={onActivate}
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

function BuildVariantTile({ variant }: { variant: BuildVariant }) {
  const activeTool = useEditor((s) => s.tool)
  const mode = useEditor((s) => s.mode)
  const toolDefaults = useEditor((s) => s.toolDefaults[variant.tool])
  const phase = useEditor((s) => s.phase)
  const isActive =
    activeTool === variant.tool &&
    toolDefaultsMatch(toolDefaults, variant.toolDefaults) &&
    (variant.tool === 'property-line'
      ? phase === 'site' && mode === 'build'
      : mode === 'build' && phase !== 'site')

  return (
    <button
      className={cn(
        'flex flex-col items-center gap-2 rounded-xl border p-3 transition-all duration-200',
        isActive
          ? 'border-foreground/25 bg-accent shadow-sm ring-1 ring-border/60'
          : 'border-border/50 bg-gradient-to-br from-zinc-100 to-zinc-300/80 hover:border-border hover:to-zinc-300/95 dark:from-zinc-800 dark:to-zinc-900',
      )}
      onClick={() => activateEditorTool(variant.tool, variant.toolDefaults)}
      title={variant.label}
      type="button"
    >
      <BuildVariantIcon
        className={cn(
          'transition-[opacity,filter] duration-200',
          isActive ? 'opacity-100 grayscale-0' : 'opacity-80 grayscale hover:opacity-100 hover:grayscale-0',
        )}
        fallbackSrc={variant.iconSrc}
        label={variant.label}
        variantId={variant.id}
      />
      <span className="text-center font-medium text-[11px] text-muted-foreground leading-tight">
        {variant.label}
      </span>
    </button>
  )
}

type BuildCategory = {
  id: string
  title: string
  iconSrc: string
  variants: BuildVariant[]
}

function BuildCategoryTile({
  category,
  isExpanded,
  isActive,
  onSelect,
}: {
  category: BuildCategory
  isExpanded: boolean
  isActive: boolean
  onSelect: () => void
}) {
  return (
    <button
      className={cn(
        'flex flex-col items-center gap-2 rounded-xl border p-3 transition-all duration-200',
        isExpanded || isActive
          ? 'border-foreground/25 bg-accent shadow-sm ring-1 ring-border/60'
          : 'border-border/50 bg-gradient-to-br from-zinc-100 to-zinc-300/80 hover:border-border hover:to-zinc-300/95 dark:from-zinc-800 dark:to-zinc-900',
      )}
      onClick={onSelect}
      data-testid={`build-category-${category.id}`}
      title={category.title}
      type="button"
    >
      <span className="flex h-14 w-14 items-center justify-center">
        <Image
          alt=""
          className={cn(
            'h-14 w-14 object-contain transition-[opacity,filter] duration-200',
            isExpanded || isActive
              ? 'opacity-100 grayscale-0'
              : 'opacity-80 grayscale hover:opacity-100 hover:grayscale-0',
          )}
          height={56}
          src={category.iconSrc}
          width={56}
        />
      </span>
      <span className="text-center font-medium text-[11px] text-muted-foreground leading-tight">
        {category.title}
      </span>
    </button>
  )
}

function MaterialPaintTile() {
  const mode = useEditor((s) => s.mode)
  const isActive = mode === 'material-paint'

  const onPaint = useCallback(() => {
    const editor = useEditor.getState()
    if (editor.mode === 'material-paint') {
      editor.setMode('select')
      editor.setPaintPanelOpen(false)
      return
    }
    editor.setActiveSidebarPanel('build')
    editor.setPhase('structure')
    seedDefaultPaintMaterial()
    editor.setMode('material-paint')
  }, [])

  return (
    <button
      className={cn(
        'flex flex-col items-center gap-2 rounded-xl border p-3 transition-all duration-200',
        isActive
          ? 'border-foreground/25 bg-accent shadow-sm ring-1 ring-border/60'
          : 'border-border/50 bg-gradient-to-br from-zinc-100 to-zinc-300/80 hover:border-border hover:to-zinc-300/95 dark:from-zinc-800 dark:to-zinc-900',
      )}
      onClick={onPaint}
      title="Material paint"
      type="button"
    >
      <span
        className={cn(
          'flex h-14 w-14 items-center justify-center rounded-lg bg-muted/80',
          isActive ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        <PaintBucket aria-hidden className="h-8 w-8" strokeWidth={1.5} />
      </span>
      <span className="text-center font-medium text-[11px] text-muted-foreground leading-tight">
        Paint
      </span>
    </button>
  )
}

function BuildSectionBlock({
  title,
  children,
  footer,
}: {
  title: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <section className="pb-4">
      <h3 className="px-4 pb-2 font-semibold text-foreground/90 text-xs tracking-wide">
        {title}
      </h3>
      <div className="grid grid-cols-4 gap-2 px-3">{children}</div>
      {footer}
    </section>
  )
}

/** Build palette with Pascal-style subcategories (stairs, roofs, columns, …). */
export function BuildPanel() {
  const activeTool = useEditor((s) => s.tool)
  const mode = useEditor((s) => s.mode)
  const allDefaults = useEditor((s) => s.toolDefaults)
  const isPaintMode = mode === 'material-paint'
  const activePaintTarget = useEditor((s) => s.activePaintTarget)
  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(null)
  const expandedSectionRef = useRef<HTMLElement | null>(null)
  const pendingScrollCategoryRef = useRef<string | null>(null)

  const basicsSection = buildSections.find((section) => section.id === 'basics')
  const categorySections = useMemo<BuildCategory[]>(() => {
    const categories: BuildCategory[] = []
    const fenceVariants: BuildVariant[] = []

    for (const section of buildSections) {
      if (section.id === 'basics' || !section.variants?.length) continue

      if (section.id.startsWith('fences-')) {
        fenceVariants.push(...section.variants)
        continue
      }

      const firstVariant = section.variants[0]
      const iconSrc =
        section.id === 'roof-accessories'
          ? getStructureToolConfig('roof').iconSrc
          : firstVariant
            ? getStructureToolConfig(firstVariant.tool as StructureToolConfig['id'])?.iconSrc ??
              firstVariant.iconSrc
            : '/icons/build.webp'

      categories.push({
        id: section.id,
        title: section.title,
        iconSrc,
        variants: section.variants,
      })
    }

    if (fenceVariants.length > 0) {
      categories.push({
        id: 'fences',
        title: 'Fences',
        iconSrc: getStructureToolConfig('fence').iconSrc,
        variants: fenceVariants,
      })
    }

    return categories
  }, [])

  const expandedCategory = categorySections.find((category) => category.id === expandedCategoryId)

  useEffect(() => {
    if (!expandedCategory || pendingScrollCategoryRef.current !== expandedCategory.id) return

    pendingScrollCategoryRef.current = null
    requestAnimationFrame(() => {
      expandedSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    })
  }, [expandedCategory])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <p className="px-4 pt-1 pb-1 text-muted-foreground text-xs leading-relaxed">
        Pick a tool or category, then click or draw in the 3D view. Select a level in the Scene tree first if
        nothing happens.
      </p>
      <p className="px-4 pb-3 text-[11px] text-muted-foreground/90 leading-relaxed">
        Doors, Windows, Stairs, Roofs, Columns, Fences, and Site open their options below.
      </p>

      <BuildSectionBlock title="Build">
        {basicsSection?.toolIds?.map((toolId) => {
          const config = getStructureToolConfig(toolId)
          const isActive =
            mode === 'build' &&
            activeTool === toolId &&
            toolDefaultsMatch(allDefaults[toolId], undefined)
          return (
            <BuildToolTile
              config={config}
              isActive={isActive}
              key={toolId}
              onActivate={() => activateBuildVariant(toolId)}
            />
          )
        })}
        {categorySections.map((category) => {
          const isActive = category.variants.some((variant) => {
            const toolDefaults = allDefaults[variant.tool]
            return (
              activeTool === variant.tool &&
              toolDefaultsMatch(toolDefaults, variant.toolDefaults) &&
              (variant.tool === 'property-line'
                ? mode === 'build'
                : mode === 'build' && activeTool !== null)
            )
          })
          return (
            <BuildCategoryTile
              category={category}
              isActive={isActive}
              isExpanded={expandedCategoryId === category.id}
              key={category.id}
              onSelect={() => {
                setExpandedCategoryId((current) => {
                  if (current === category.id) return null
                  pendingScrollCategoryRef.current = category.id
                  return category.id
                })
              }}
            />
          )
        })}
        <MaterialPaintTile />
      </BuildSectionBlock>

      {expandedCategory ? (
        <section className="scroll-mt-3 pb-4" data-testid="expanded-build-category" ref={expandedSectionRef}>
          <h3 className="px-4 pb-2 font-semibold text-foreground/90 text-xs tracking-wide">
            {expandedCategory.title}
          </h3>
          <div className="grid grid-cols-4 gap-2 px-3">
            {expandedCategory.variants.map((variant) => (
              <BuildVariantTile key={variant.id} variant={variant} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Keep materials settings close to the main Paint tile once paint mode is active. */}
      {isPaintMode ? (
        <section className="border-border/50 border-t px-3 pt-3 pb-4">
          <p className="text-muted-foreground text-xs leading-relaxed">
            Paint mode — click surfaces in the 3D view (
            <span className="text-foreground">{activePaintTarget}</span>). Pick another swatch or a
            tool above anytime.
          </p>
          <div className="mt-3">
            <MaterialPaintPanel />
          </div>
        </section>
      ) : null}
    </div>
  )
}
