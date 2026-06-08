/**
 * Pascal community build tiles use unique preview art per variant. Those PNGs are
 * not in the OSS repo; we try CDN paths first, then local SVG fallbacks in
 * `BuildVariantIcon`.
 */
export function pascalCdnIcon(filename: string): string {
  const base = filename.replace(/\.(png|webp)$/i, '')
  return `/icons/${base}.webp`
}

/** CDN filenames to try (editor.pascal.app) before SVG fallback. */
export const VARIANT_CDN_ICON: Partial<Record<string, string>> = {
  'stair-straight': pascalCdnIcon('stairs-straight.png'),
  'stair-curved': pascalCdnIcon('stairs-curved.png'),
  'stair-spiral': pascalCdnIcon('stairs-spiral.png'),
  'roof-gable': pascalCdnIcon('roof-gable.png'),
  'roof-hip': pascalCdnIcon('roof-hip.png'),
  'roof-shed': pascalCdnIcon('roof-shed.png'),
  'roof-gambrel': pascalCdnIcon('roof-gambrel.png'),
  'roof-dutch': pascalCdnIcon('roof-dutch.png'),
  'roof-mansard': pascalCdnIcon('roof-mansard.png'),
  'roof-flat': pascalCdnIcon('roof-flat.png'),
  'door-hinged': pascalCdnIcon('door-hinged.png'),
  'door-double': pascalCdnIcon('door-double.png'),
  'door-french': pascalCdnIcon('door-french.png'),
  'door-folding': pascalCdnIcon('door-folding.png'),
  'door-pocket': pascalCdnIcon('door-pocket.png'),
  'door-barn': pascalCdnIcon('door-barn.png'),
  'door-sliding': pascalCdnIcon('door-sliding.png'),
  'door-garage-sectional': pascalCdnIcon('door-garage-sectional.png'),
  'door-garage-rollup': pascalCdnIcon('door-garage-rollup.png'),
  'door-garage-tiltup': pascalCdnIcon('door-garage-tiltup.png'),
  'window-fixed': pascalCdnIcon('window-fixed.png'),
  'window-sliding': pascalCdnIcon('window-sliding.png'),
  'window-casement': pascalCdnIcon('window-casement.png'),
  'window-awning': pascalCdnIcon('window-awning.png'),
  'window-single-hung': pascalCdnIcon('window-single-hung.png'),
  'window-double-hung': pascalCdnIcon('window-double-hung.png'),
  'window-bay': pascalCdnIcon('window-bay.png'),
  'window-bow': pascalCdnIcon('window-bow.png'),
  'window-louvered': pascalCdnIcon('window-louvered.png'),
  'roof-chimney': pascalCdnIcon('chimney.png'),
  'roof-dormer': pascalCdnIcon('dormer.png'),
  'roof-skylight': pascalCdnIcon('skylight.png'),
  'roof-solar-panel': pascalCdnIcon('solar-panel.png'),
  'roof-box-vent': pascalCdnIcon('box-vent.png'),
  'roof-ridge-vent': pascalCdnIcon('ridge-vent.png'),
}

export function getVariantCdnIcon(variantId: string): string | undefined {
  return VARIANT_CDN_ICON[variantId]
}
