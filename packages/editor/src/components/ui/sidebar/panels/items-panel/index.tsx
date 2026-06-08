'use client'

import type { AssetInput } from '@pascal-app/core'
import { SlidersHorizontal, X, RotateCcw } from 'lucide-react'
import NextImage from 'next/image'
import { useEffect, useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from './../../../../../components/ui/primitives/popover'
import { cn } from '../../../../../lib/utils'
import type { CatalogCategory } from '../../../../../store/use-editor'
import useEditor from '../../../../../store/use-editor'
import { furnishTools } from '../../../action-menu/furnish-tools'
import { CATALOG_ITEMS } from '../../../item-catalog/catalog-items'
import {
  CATALOG_SUBCATEGORIES,
  PLACEMENT_TAGS,
  getCatalogSubcategory,
} from '../../../item-catalog/catalog-taxonomy'
import { ItemCatalog } from '../../../item-catalog/item-catalog'
import { type FunctionTreeNode, FunctionTreePanel } from './function-tree-panel'

function isLibraryItem(item: AssetInput): boolean {
  return (item.source ?? 'library') === 'library'
}

export function ItemsPanel({
  items,
  onSearchChange,
  searchResults,
  leadingTile,
  emptyState,
  functionTree,
}: {
  items?: AssetInput[]
  /** Called when the search query changes (community edition uses this for server-side search) */
  onSearchChange?: (query: string) => void
  /** When non-null and search is active, these results bypass local filtering (server search results) */
  searchResults?: AssetInput[] | null
  /**
   * Optional node rendered as the first grid cell, always visible. Used by the
   * community edition to inject a "+ Generate with AI" tile.
   */
  leadingTile?: React.ReactNode
  /**
   * Optional node rendered when the grid has no items to show (empty category
   * or no search results). Replaces the default "No results" message.
   */
  emptyState?: React.ReactNode
  /**
   * DB-driven function taxonomy. When provided, the panel renders the
   * hierarchical tree browse instead of the legacy hardcoded category tabs.
   */
  functionTree?: FunctionTreeNode[]
}) {
  // When the embedder supplies a function taxonomy, the hierarchical browse
  // replaces the legacy `furnishTools` category tabs entirely.
  if (functionTree && functionTree.length > 0) {
    return (
      <FunctionTreePanel
        emptyState={emptyState}
        functionTree={functionTree}
        items={items}
        leadingTile={leadingTile}
        onSearchChange={onSearchChange}
        searchResults={searchResults}
      />
    )
  }

  return <LegacyItemsPanel
    emptyState={emptyState}
    items={items}
    leadingTile={leadingTile}
    onSearchChange={onSearchChange}
    searchResults={searchResults}
  />
}

function LegacyItemsPanel({
  items,
  onSearchChange,
  searchResults,
  leadingTile,
  emptyState,
}: {
  items?: AssetInput[]
  onSearchChange?: (query: string) => void
  searchResults?: AssetInput[] | null
  leadingTile?: React.ReactNode
  emptyState?: React.ReactNode
}) {
  const mode = useEditor((s) => s.mode)
  const catalogCategory = useEditor((s) => s.catalogCategory)
  const setMode = useEditor((s) => s.setMode)
  const setTool = useEditor((s) => s.setTool)
  const setCatalogCategory = useEditor((s) => s.setCatalogCategory)

  const [activePlacementTag, setActivePlacementTag] = useState<string | null>(null)
  const [activeFunctionalTag, setActiveFunctionalTag] = useState<string | null>(null)
  const [activeSubcategoryId, setActiveSubcategoryId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const isServerSearch = onSearchChange !== undefined
  // True when server search is active but results haven't come back yet
  const isSearchPending = isServerSearch && search.length > 0 && searchResults === null

  // Auto-select the first category when the panel mounts without one
  useEffect(() => {
    if (!(catalogCategory && furnishTools.some((c) => c.catalogCategory === catalogCategory))) {
      setCatalogCategory(furnishTools[0]!.catalogCategory)
    }
  }, [catalogCategory, setCatalogCategory])

  const activeCategory =
    furnishTools.find((c) => c.catalogCategory === catalogCategory) ?? furnishTools[0]!

  function selectCategory(categoryId: CatalogCategory) {
    setCatalogCategory(categoryId)
    setTool('item')
    setActivePlacementTag(null)
    setActiveFunctionalTag(null)
    setActiveSubcategoryId(null)
    setSearch('')
    if (mode !== 'build') setMode('build')
  }

  // Built-in catalog only (items without a source count as library).
  const baseItems = (items ?? CATALOG_ITEMS).filter(isLibraryItem)
  const categoryItems = baseItems.filter(
    (item) => item.category === activeCategory.catalogCategory,
  )
  const subcategories = CATALOG_SUBCATEGORIES[activeCategory.catalogCategory] ?? []
  const subcategoryCounts = new Map<string, number>()
  for (const item of categoryItems) {
    const subcategory = getCatalogSubcategory(item)
    if (subcategory) subcategoryCounts.set(subcategory.id, (subcategoryCounts.get(subcategory.id) ?? 0) + 1)
  }
  const activeCategoryItems = activeSubcategoryId
    ? categoryItems.filter((item) => getCatalogSubcategory(item)?.id === activeSubcategoryId)
    : categoryItems
  const visibleItemCount = activeCategoryItems.filter((item) => {
    const tags = item.tags ?? []
    if (activePlacementTag && !tags.includes(activePlacementTag)) return false
    if (activeFunctionalTag && !tags.includes(activeFunctionalTag)) return false
    return true
  }).length
  const allTags = Array.from(new Set(activeCategoryItems.flatMap((item) => item.tags ?? [])))
  const placementTags = allTags.filter((t) => PLACEMENT_TAGS.has(t))
  const functionalTags = allTags.filter((t) => !PLACEMENT_TAGS.has(t))

  const placementCount = (tag: string | null) =>
    activeCategoryItems.filter((item) => {
      const tags = item.tags ?? []
      if (tag !== null && !tags.includes(tag)) return false
      if (activeFunctionalTag && !tags.includes(activeFunctionalTag)) return false
      return true
    }).length

  const functionalCount = (tag: string) =>
    activeCategoryItems.filter((item) => {
      const tags = item.tags ?? []
      if (!tags.includes(tag)) return false
      if (activePlacementTag && !tags.includes(activePlacementTag)) return false
      return true
    }).length

  return (
    <div className="flex h-full flex-col">
      {/* Category tabs */}
      <div className="flex shrink-0 flex-wrap gap-1 border-border/70 border-b p-2">
        {furnishTools.map((cat) => {
          const isActive = activeCategory.catalogCategory === cat.catalogCategory
          return (
            <button
              className={cn(
                'flex shrink-0 flex-col items-center gap-1 rounded-xl px-3 py-2 transition-colors',
                isActive
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                  : 'text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground',
              )}
              key={cat.catalogCategory}
              onClick={() => selectCategory(cat.catalogCategory)}
              type="button"
            >
              <NextImage
                alt={cat.label}
                className={cn('size-7 object-contain', !isActive && 'opacity-60 grayscale')}
                height={28}
                src={cat.iconSrc}
                width={28}
              />
              <span className="font-medium text-[10px] leading-none">{cat.label}</span>
            </button>
          )
        })}
      </div>

      {/* Search + filters (non-scrollable) */}
      <div className="flex shrink-0 flex-col gap-2 border-border/70 border-b p-2">
        <div className="flex items-center gap-1.5">
          <input
            className="flex-1 rounded-lg bg-muted px-2.5 py-1.5 text-xs placeholder:text-muted-foreground focus:outline-none"
            onChange={(e) => {
              setSearch(e.target.value)
              onSearchChange?.(e.target.value)
            }}
            placeholder="Search..."
            type="text"
            value={search}
          />
          {functionalTags.length > 0 && !search && !isServerSearch && (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-lg border border-border/50 bg-secondary transition-colors',
                    activeFunctionalTag
                      ? 'bg-violet-500/10 text-violet-500 border-violet-500/20'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )}
                  title="Filter by style/material"
                  type="button"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 p-3 shadow-lg" side="bottom">
                <div className="flex items-center justify-between border-border/50 border-b pb-2 mb-2">
                  <span className="font-semibold text-xs text-foreground">Filter by tag</span>
                  {activeFunctionalTag && (
                    <button
                      className="text-[10px] text-muted-foreground hover:text-foreground flex items-center gap-1"
                      onClick={() => setActiveFunctionalTag(null)}
                      type="button"
                    >
                      <RotateCcw className="h-2.5 w-2.5" /> Reset
                    </button>
                  )}
                </div>
                <div className="flex max-h-48 flex-wrap gap-1 overflow-y-auto no-scrollbar pr-0.5">
                  {functionalTags.map((tag) => {
                    const count = functionalCount(tag)
                    const isActive = activeFunctionalTag === tag
                    const isEmpty = count === 0 && !isActive
                    return (
                      <button
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1 rounded-md py-0.5 pr-1.5 pl-2 font-medium text-[11px] capitalize transition-colors',
                          isActive
                            ? 'bg-violet-500 text-white'
                            : isEmpty
                              ? 'cursor-not-allowed bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500'
                              : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground',
                        )}
                        disabled={isEmpty}
                        key={tag}
                        onClick={() => setActiveFunctionalTag(isActive ? null : tag)}
                        type="button"
                      >
                        {tag}
                        <span
                          className={cn(
                            'text-[10px]',
                            isActive
                              ? 'text-violet-200'
                              : isEmpty
                                ? 'text-zinc-400 dark:text-zinc-600'
                                : 'text-zinc-500/70',
                          )}
                        >
                          {count}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </PopoverContent>
            </Popover>
          )}
        </div>

        {subcategories.length > 0 && !search && !isServerSearch && (
          <div className="flex flex-wrap gap-1 pt-1">
            <button
              className={cn(
                'cursor-pointer rounded-md px-2 py-0.5 font-medium text-xs transition-colors',
                activeSubcategoryId === null
                  ? 'bg-violet-500 text-white'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground',
              )}
              onClick={() => {
                setActiveSubcategoryId(null)
                setActiveFunctionalTag(null)
              }}
              type="button"
            >
              All
              <span className="ml-1 text-[10px] opacity-75">{categoryItems.length}</span>
            </button>
            {subcategories.map((subcategory) => {
              const count = subcategoryCounts.get(subcategory.id) ?? 0
              const isActive = activeSubcategoryId === subcategory.id
              const isEmpty = count === 0 && !isActive
              return (
                <button
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded-md py-0.5 pr-1.5 pl-2 font-medium text-xs transition-colors',
                    isActive
                      ? 'bg-violet-500 text-white'
                      : isEmpty
                        ? 'cursor-not-allowed bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500'
                        : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground',
                  )}
                  disabled={isEmpty}
                  key={subcategory.id}
                  onClick={() => {
                    setActiveSubcategoryId(isActive ? null : subcategory.id)
                    setActiveFunctionalTag(null)
                  }}
                  type="button"
                >
                  {subcategory.label}
                  <span className={cn('text-[10px]', isActive ? 'text-violet-200' : 'text-zinc-500/70')}>
                    {count}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        {/* Display selected filters if active */}
        {(activeSubcategoryId || activeFunctionalTag) && !search && !isServerSearch && (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">Active:</span>
            {activeSubcategoryId && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-600 dark:text-violet-400 pr-1 pl-2.5 py-0.5 text-xs">
                {subcategories.find((s) => s.id === activeSubcategoryId)?.label ?? activeSubcategoryId}
                <button
                  className="rounded-full p-0.5 hover:bg-violet-500/20 text-violet-500 transition-colors"
                  onClick={() => setActiveSubcategoryId(null)}
                  type="button"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            {activeFunctionalTag && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-600 dark:text-violet-400 pr-1 pl-2.5 py-0.5 text-xs capitalize">
                {activeFunctionalTag}
                <button
                  className="rounded-full p-0.5 hover:bg-violet-500/20 text-violet-500 transition-colors"
                  onClick={() => setActiveFunctionalTag(null)}
                  type="button"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        )}

        {placementTags.length > 0 && !search && !isServerSearch && (
          <div className="flex flex-wrap gap-1 pt-1">
            <button
              className={cn(
                'cursor-pointer rounded-md px-2 py-0.5 font-medium text-xs transition-colors',
                activePlacementTag === null
                  ? 'bg-blue-500 text-white'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground',
              )}
              onClick={() => setActivePlacementTag(null)}
              type="button"
            >
              All
            </button>
            {placementTags.map((tag) => {
              const count = placementCount(tag)
              const isActive = activePlacementTag === tag
              const isEmpty = count === 0 && !isActive
              return (
                <button
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded-md py-0.5 pr-1.5 pl-2 font-medium text-xs capitalize transition-colors',
                    isActive
                      ? 'bg-blue-500 text-white'
                      : isEmpty
                        ? 'cursor-not-allowed bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500'
                        : 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 hover:text-blue-700 dark:hover:text-blue-200',
                  )}
                  disabled={isEmpty}
                  key={tag}
                  onClick={() => setActivePlacementTag(isActive ? null : tag)}
                  type="button"
                >
                  {tag}
                  <span
                    className={cn(
                      'text-[10px]',
                      isActive
                        ? 'text-blue-200'
                        : isEmpty
                          ? 'text-zinc-400 dark:text-zinc-600'
                          : 'text-blue-500/70',
                    )}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* Item grid — always keep room below tag filters (tags can be very long) */}
      <div className="flex min-h-0 flex-1 flex-col border-border/70 border-t">
        <div className="shrink-0 px-3 pt-2 font-medium text-[10px] text-muted-foreground uppercase tracking-wide">
          Items
          {!isSearchPending && !isServerSearch && (
            <span className="ml-1 normal-case tracking-normal">
              ({visibleItemCount})
            </span>
          )}
        </div>
        <div className="min-h-48 flex-1 overflow-y-auto p-3 pt-1">
        {isSearchPending ? (
          <div className="flex h-full items-center justify-center">
            <div className="size-5 animate-spin rounded-full border-2 border-muted-foreground/20 border-t-muted-foreground" />
          </div>
        ) : isServerSearch && search && searchResults?.length === 0 ? (
          (emptyState ?? (
            <div className="flex h-full items-center justify-center text-muted-foreground text-xs">
              No results for &ldquo;{search}&rdquo;
            </div>
          ))
        ) : (
          <ItemCatalog
            activeFunctionalTag={isServerSearch ? null : activeFunctionalTag}
            activePlacementTag={isServerSearch ? null : activePlacementTag}
            activeSubcategoryId={isServerSearch ? null : activeSubcategoryId}
            category={activeCategory.catalogCategory}
            emptyState={emptyState}
            items={items ? items.filter(isLibraryItem) : undefined}
            key={`${activeCategory.catalogCategory}:${activeSubcategoryId ?? 'all'}`}
            leadingTile={leadingTile}
            overrideItems={
              isServerSearch && search
                ? searchResults?.filter(isLibraryItem)
                : undefined
            }
            search={isServerSearch ? '' : search}
          />
        )}
        </div>
      </div>
    </div>
  )
}
