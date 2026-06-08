/**
 * Catalog access for the AI agent.
 *
 * Source of truth is the editor's full `CATALOG_ITEMS` list (the same catalog
 * the Furnish/Items panels use), so any asset added there is automatically
 * available to the chat agent — no separate AI catalog to maintain.
 */
import type { AssetInput } from '@pascal-app/core/schema'
import { CATALOG_ITEMS } from '@pascal-app/editor/catalog'

export type CatalogItem = AssetInput

export function allCatalogItems(): CatalogItem[] {
  return CATALOG_ITEMS
}

export function findCatalogItemById(id: string): CatalogItem | undefined {
  return CATALOG_ITEMS.find((item) => item.id === id)
}

export function searchCatalog(query: string, category?: string): CatalogItem[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return CATALOG_ITEMS.filter((item) => {
    if (category && item.category !== category) return false
    if (terms.length === 0) return true
    const haystack = [item.id, item.name, item.category, ...(item.tags ?? [])]
      .join(' ')
      .toLowerCase()
    return terms.every((term) => haystack.includes(term))
  })
}

export function listCategories(): string[] {
  return Array.from(new Set(CATALOG_ITEMS.map((item) => item.category))).sort()
}

/**
 * Compact, token-efficient catalog summary for the system prompt. Groups item
 * ids by category so the model knows the exact ids it may pass to `place_item`.
 */
export function catalogSummaryForPrompt(maxPerCategory = 40): string {
  const byCategory = new Map<string, string[]>()
  for (const item of CATALOG_ITEMS) {
    const list = byCategory.get(item.category) ?? []
    if (list.length < maxPerCategory) list.push(item.id)
    byCategory.set(item.category, list)
  }
  const lines: string[] = []
  for (const [category, ids] of byCategory) {
    lines.push(`- ${category}: ${ids.join(', ')}`)
  }
  return lines.join('\n')
}

export function dimensionsFor(id: string): [number, number, number] | undefined {
  const item = findCatalogItemById(id)
  return item?.dimensions as [number, number, number] | undefined
}
