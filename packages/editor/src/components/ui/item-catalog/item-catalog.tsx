'use client'

import type { AssetInput } from '@pascal-app/core'
import { resolveCdnUrl } from '@pascal-app/viewer'
import Image from 'next/image'
import { useEffect } from 'react'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from './../../../components/ui/primitives/tooltip'
import { cn } from './../../../lib/utils'
import useEditor, { type CatalogCategory } from './../../../store/use-editor'
import { CATALOG_ITEMS } from './catalog-items'
import { catalogSearchText, getCatalogSubcategory } from './catalog-taxonomy'

export function ItemCatalog({
  category,
  items: itemsOverride,
  activePlacementTag = null,
  activeFunctionalTag = null,
  activeSubcategoryId = null,
  search = '',
  overrideItems,
  leadingTile,
  emptyState,
}: {
  category: CatalogCategory
  items?: AssetInput[]
  activePlacementTag?: string | null
  activeFunctionalTag?: string | null
  activeSubcategoryId?: string | null
  search?: string
  /** When set, bypasses all filtering and displays these items directly (used for server search results) */
  overrideItems?: AssetInput[]
  /** Rendered as the first grid cell, always visible when there are items. */
  leadingTile?: React.ReactNode
  /** Rendered when there are no items to show. Replaces the empty grid. */
  emptyState?: React.ReactNode
}) {
  const selectedItem = useEditor((state) => state.selectedItem)
  const setSelectedItem = useEditor((state) => state.setSelectedItem)
  const setMode = useEditor((state) => state.setMode)
  const setTool = useEditor((state) => state.setTool)

  const sourceItems = itemsOverride ?? CATALOG_ITEMS
  // Server-provided results bypass all local filtering; otherwise filter by category/search/tags
  const filteredItems =
    overrideItems ??
    (() => {
      const categoryItems = search
        ? sourceItems
        : sourceItems.filter((item) => item.category === category)
      return categoryItems.filter((item) => {
        const tags = item.tags ?? []
        if (activePlacementTag && !tags.includes(activePlacementTag)) return false
        if (activeFunctionalTag && !tags.includes(activeFunctionalTag)) return false
        if (activeSubcategoryId && getCatalogSubcategory(item)?.id !== activeSubcategoryId) {
          return false
        }
        if (search) {
          const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
          if (!terms.every((term) => catalogSearchText(item).includes(term))) return false
        }
        return true
      })
    })()

  const categoryItems = filteredItems

  // Auto-select first item if current selection is not in the filtered list
  useEffect(() => {
    const isCurrentItemInCategory = categoryItems.some((item) => item.src === selectedItem?.src)
    if (!isCurrentItemInCategory && categoryItems.length > 0) {
      setSelectedItem(categoryItems[0] as AssetInput)
    }
  }, [categoryItems, selectedItem?.src, setSelectedItem])

  const getAttachmentIcon = (attachTo: AssetInput['attachTo']) => {
    if (attachTo === 'wall' || attachTo === 'wall-side') return '/icons/wall.webp'
    if (attachTo === 'ceiling') return '/icons/ceiling.webp'
    return null
  }

  if (filteredItems.length === 0 && emptyState) {
    return <>{emptyState}</>
  }

  return (
    <div
      className="grid gap-2"
      style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(90px, 1fr))' }}
    >
      {leadingTile}
      {filteredItems.map((item, index) => {
        const isSelected = selectedItem?.src === item?.src
        const attachmentIcon = getAttachmentIcon(item?.attachTo)
        return (
          <button
            className={cn(
              'group relative flex flex-col gap-1.5 rounded-xl p-1.5 transition-colors hover:cursor-pointer hover:bg-sidebar-accent',
              isSelected && 'bg-sidebar-accent ring-2 ring-primary-foreground',
            )}
            key={index}
            onClick={() => {
              setSelectedItem(item)
              setTool('item')
              setMode('build')
            }}
            type="button"
          >
            <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-gradient-to-br from-zinc-100 to-zinc-300/80 ring-1 ring-black/5 dark:from-zinc-800 dark:to-zinc-900 dark:ring-white/10">
              <img
                alt={item.name}
                className="h-full w-full object-cover"
                loading="lazy"
                src={resolveCdnUrl(item.thumbnail) || ''}
              />
              {attachmentIcon && (
                <div className="absolute right-1 bottom-1 flex h-4 w-4 items-center justify-center rounded bg-black/60">
                  <img
                    alt={item.attachTo === 'ceiling' ? 'Ceiling attachment' : 'Wall attachment'}
                    className="h-4 w-4"
                    src={attachmentIcon}
                  />
                </div>
              )}
            </div>
            <span className="truncate px-0.5 text-left font-medium text-[11px] text-muted-foreground group-hover:text-foreground">
              {item.name}
            </span>
          </button>
        )
      })}
    </div>
  )
}
