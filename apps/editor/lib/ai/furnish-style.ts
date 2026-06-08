/**
 * Style hints extracted from user language — shifts catalog variant picks.
 */
export type FurnishStyle = 'modern' | 'rustic' | 'minimal' | 'luxury' | 'cozy' | 'default'

export interface FurnishPreferences {
  style: FurnishStyle
  /** Stable offset for pickVariant / scatter variety. */
  variantSeed: number
}

export function extractFurnishStyle(text: string): FurnishStyle {
  const t = text.toLowerCase()
  if (/\b(minimal|minimalist|scandinavian|clean|sparse)\b/.test(t)) return 'minimal'
  if (/\b(rustic|farmhouse|country|cottage|wooden)\b/.test(t)) return 'rustic'
  if (/\b(luxury|luxurious|high[\s-]?end|premium|designer)\b/.test(t)) return 'luxury'
  if (/\b(cozy|cosy|warm|comfortable|homey)\b/.test(t)) return 'cozy'
  if (/\b(modern|contemporary|sleek|mid[\s-]?century)\b/.test(t)) return 'modern'
  return 'default'
}

function hashStyle(style: FurnishStyle, seed: number): number {
  const base = style.charCodeAt(0) * 17 + seed
  return Math.abs(base) % 997
}

export function furnishPreferencesFromText(text: string, layoutSeed = 0): FurnishPreferences {
  const style = extractFurnishStyle(text)
  return { style, variantSeed: hashStyle(style, layoutSeed) }
}

/**
 * Keywords (catalog id/name/tag tokens) that read as each style. Used to bias
 * catalog selection toward style-matching pieces, not just rotate variants.
 */
export const STYLE_KEYWORDS: Record<FurnishStyle, string[]> = {
  modern: ['modern', 'contemporary', 'sleek', 'minimalist', 'glass', 'metal', 'chrome'],
  rustic: ['rustic', 'wood', 'wooden', 'farmhouse', 'oak', 'reclaimed', 'timber', 'country'],
  minimal: ['minimal', 'simple', 'clean', 'scandinavian', 'white', 'light'],
  luxury: ['luxury', 'leather', 'velvet', 'marble', 'gold', 'brass', 'designer', 'premium'],
  cozy: ['cozy', 'cosy', 'fabric', 'soft', 'upholstered', 'knit', 'warm', 'plush'],
  default: [],
}

/** Score a catalog-ish text blob by how strongly it matches the style (0 = none). */
export function styleMatchScore(style: FurnishStyle, text: string): number {
  const kws = STYLE_KEYWORDS[style]
  if (!kws || kws.length === 0) return 0
  const hay = text.toLowerCase()
  let score = 0
  for (const kw of kws) if (hay.includes(kw)) score++
  return score
}

/** Nudge variant index per style so the same room type feels different. */
export function styleVariantOffset(style: FurnishStyle, roomIndex: number): number {
  switch (style) {
    case 'modern':
      return roomIndex * 2
    case 'rustic':
      return roomIndex * 3 + 1
    case 'minimal':
      return roomIndex
    case 'luxury':
      return roomIndex * 4 + 2
    case 'cozy':
      return roomIndex * 2 + 3
    default:
      return roomIndex
  }
}
