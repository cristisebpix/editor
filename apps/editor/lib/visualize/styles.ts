/**
 * Design-style library for the Visualize feature.
 *
 * Each style supplies a short, vivid `prompt` fragment that is injected into the
 * Nano Banana (FAL) image prompt. Fragments describe palette, materials, finishes
 * and lighting so the model renders a coherent, recognisable interior style.
 *
 * Styles are grouped only for UI presentation; the `id` is the stable key stored
 * with generated results.
 */

export type StyleCategory =
  | 'Modern'
  | 'Classic'
  | 'Warm & Rustic'
  | 'Global'
  | 'Bold & Eclectic'

export interface DesignStyle {
  id: string
  name: string
  category: StyleCategory
  /** Injected into the image prompt. Keep it concrete: palette + materials + light. */
  prompt: string
}

export const DESIGN_STYLES: DesignStyle[] = [
  // ── Modern ────────────────────────────────────────────────────────────────
  {
    id: 'scandinavian',
    name: 'Scandinavian',
    category: 'Modern',
    prompt:
      'Scandinavian style: light oak floors, white walls, pale linen and wool textiles, simple functional furniture, muted greys and soft pastels, abundant natural daylight, airy and uncluttered',
  },
  {
    id: 'modern-minimalist',
    name: 'Modern Minimalist',
    category: 'Modern',
    prompt:
      'Modern minimalist style: clean monochrome palette of white, soft grey and black, sleek flat-front cabinetry, hidden storage, minimal decor, polished concrete or large-format tile, crisp even lighting',
  },
  {
    id: 'mid-century-modern',
    name: 'Mid-Century Modern',
    category: 'Modern',
    prompt:
      'Mid-century modern style: warm walnut and teak wood, tapered legs, mustard, olive and burnt-orange accents, organic curves, geometric patterns, retro 1960s furniture, warm ambient light',
  },
  {
    id: 'contemporary',
    name: 'Contemporary',
    category: 'Modern',
    prompt:
      'Contemporary style: neutral greige palette, mixed textures, statement lighting, clean lines with soft curves, large windows, layered rugs, current on-trend furnishings',
  },
  {
    id: 'industrial',
    name: 'Industrial',
    category: 'Modern',
    prompt:
      'Industrial loft style: exposed brick, raw concrete, black steel framing, reclaimed wood, Edison-bulb fixtures, leather and metal furniture, moody utilitarian atmosphere',
  },
  {
    id: 'urban-loft',
    name: 'Urban Loft',
    category: 'Modern',
    prompt:
      'Urban loft style: open-plan layout, tall industrial windows, polished concrete floors, exposed ductwork, mixed vintage and modern furniture, neutral palette with metal accents',
  },
  {
    id: 'organic-modern',
    name: 'Organic Modern',
    category: 'Modern',
    prompt:
      'Organic modern style: warm neutral palette, natural oak and travertine, bouclé and linen upholstery, rounded sculptural furniture, soft diffuse light, calm earthy sophistication',
  },
  {
    id: 'minimal-monochrome',
    name: 'Monochrome',
    category: 'Modern',
    prompt:
      'Monochrome style: strict black-white-grey palette, high contrast, matte and glossy black accents, sculptural minimal furniture, dramatic directional lighting',
  },
  {
    id: 'biophilic',
    name: 'Biophilic',
    category: 'Modern',
    prompt:
      'Biophilic style: abundant indoor plants and greenery, natural wood and stone, woven natural fibres, large windows with garden views, fresh airy palette of greens and creams',
  },
  {
    id: 'high-tech-smart',
    name: 'Smart Home',
    category: 'Modern',
    prompt:
      'High-tech smart home style: sleek handleless cabinetry, integrated LED lighting, glass and brushed aluminium, cool neutral palette with accent RGB glow, minimalist futuristic finish',
  },

  // ── Classic ───────────────────────────────────────────────────────────────
  {
    id: 'traditional',
    name: 'Traditional',
    category: 'Classic',
    prompt:
      'Traditional style: rich hardwood, crown moulding and wainscoting, symmetrical layouts, classic patterned upholstery, warm jewel tones, antique-inspired furniture, refined and timeless',
  },
  {
    id: 'transitional',
    name: 'Transitional',
    category: 'Classic',
    prompt:
      'Transitional style: blend of traditional comfort and modern simplicity, soft neutral palette, tailored upholstery, subtle classic details, balanced and elegant',
  },
  {
    id: 'art-deco',
    name: 'Art Deco',
    category: 'Classic',
    prompt:
      'Art Deco style: bold geometric patterns, brass and gold accents, lacquered black and emerald green, velvet upholstery, marble surfaces, mirrored and sunburst motifs, glamorous 1920s elegance',
  },
  {
    id: 'parisian-chic',
    name: 'Parisian Chic',
    category: 'Classic',
    prompt:
      'Parisian chic style: herringbone parquet floors, ornate white mouldings, marble fireplace, mix of antique and modern pieces, soft cream and grey palette, refined effortless elegance',
  },
  {
    id: 'french-country',
    name: 'French Country',
    category: 'Classic',
    prompt:
      'French country style: warm cream and soft blue palette, distressed wood, toile and gingham textiles, wrought iron, rustic-elegant furniture, sun-washed Provençal charm',
  },
  {
    id: 'victorian',
    name: 'Victorian',
    category: 'Classic',
    prompt:
      'Victorian style: ornate dark wood, deep burgundy and forest green, damask wallpaper, tufted upholstery, decorative mouldings, chandeliers, opulent layered detail',
  },
  {
    id: 'hamptons',
    name: 'Hamptons Coastal',
    category: 'Classic',
    prompt:
      'Hamptons coastal style: crisp white and navy palette, shiplap walls, light wood floors, relaxed linen upholstery, rattan accents, breezy refined seaside elegance',
  },
  {
    id: 'english-cottage',
    name: 'English Cottage',
    category: 'Classic',
    prompt:
      'English cottage style: floral chintz textiles, painted timber, exposed beams, cosy layered fabrics, warm muted palette, vintage china, snug homely atmosphere',
  },

  // ── Warm & Rustic ─────────────────────────────────────────────────────────
  {
    id: 'farmhouse',
    name: 'Farmhouse',
    category: 'Warm & Rustic',
    prompt:
      'Farmhouse style: white shiplap, reclaimed barn wood, black metal fixtures, apron sinks, neutral palette with warm wood, vintage accents, cosy rural comfort',
  },
  {
    id: 'modern-farmhouse',
    name: 'Modern Farmhouse',
    category: 'Warm & Rustic',
    prompt:
      'Modern farmhouse style: crisp white walls, warm wood floors, black-framed windows, mix of rustic and clean-lined furniture, neutral palette with black accents, bright and inviting',
  },
  {
    id: 'rustic',
    name: 'Rustic',
    category: 'Warm & Rustic',
    prompt:
      'Rustic style: rough-hewn timber, exposed stone, leather and wool, iron hardware, warm earthy palette, handcrafted furniture, rugged natural warmth',
  },
  {
    id: 'mountain-chalet',
    name: 'Mountain Chalet',
    category: 'Warm & Rustic',
    prompt:
      'Alpine chalet style: heavy timber beams, stone fireplace, fur and wool throws, warm amber lighting, cosy cabin furniture, snowy mountain-lodge warmth',
  },
  {
    id: 'wabi-sabi',
    name: 'Wabi-Sabi',
    category: 'Warm & Rustic',
    prompt:
      'Wabi-sabi style: imperfect handmade textures, raw plaster walls, aged wood, muted earthy neutrals, minimal organic objects, calm meditative imperfection',
  },
  {
    id: 'cottagecore',
    name: 'Cottagecore',
    category: 'Warm & Rustic',
    prompt:
      'Cottagecore style: soft florals, vintage wood furniture, dried flowers, gingham and lace, warm pastel palette, nostalgic countryside cosiness',
  },
  {
    id: 'tuscan',
    name: 'Tuscan',
    category: 'Warm & Rustic',
    prompt:
      'Tuscan style: warm terracotta and ochre, textured plaster walls, wrought iron, rustic wood beams, stone floors, Mediterranean countryside warmth',
  },

  // ── Global ────────────────────────────────────────────────────────────────
  {
    id: 'japandi',
    name: 'Japandi',
    category: 'Global',
    prompt:
      'Japandi style: blend of Japanese minimalism and Scandinavian warmth, low natural-wood furniture, muted earthy palette, paper-light fixtures, clean serene uncluttered space',
  },
  {
    id: 'zen-japanese',
    name: 'Zen Japanese',
    category: 'Global',
    prompt:
      'Zen Japanese style: tatami and natural wood, shoji screens, low minimal furniture, neutral palette, indoor plants, calm balanced harmony',
  },
  {
    id: 'mediterranean',
    name: 'Mediterranean',
    category: 'Global',
    prompt:
      'Mediterranean style: whitewashed walls, terracotta tile, blue and warm-earth accents, arched openings, wrought iron, rustic wood, sun-drenched coastal warmth',
  },
  {
    id: 'moroccan',
    name: 'Moroccan',
    category: 'Global',
    prompt:
      'Moroccan style: intricate zellige tile, carved wood, brass lanterns, jewel-tone textiles, layered patterned rugs, arched alcoves, exotic warm ambiance',
  },
  {
    id: 'tropical',
    name: 'Tropical',
    category: 'Global',
    prompt:
      'Tropical style: lush palms and greenery, rattan and bamboo furniture, light breezy fabrics, natural wood, vibrant green accents, resort-like indoor-outdoor feel',
  },
  {
    id: 'southwestern',
    name: 'Southwestern',
    category: 'Global',
    prompt:
      'Southwestern style: adobe-warm palette of terracotta and clay, Navajo-pattern textiles, leather, cactus and desert plants, carved wood, sun-baked desert warmth',
  },
  {
    id: 'coastal-nautical',
    name: 'Coastal Nautical',
    category: 'Global',
    prompt:
      'Coastal nautical style: white and navy palette, weathered driftwood, rope and brass details, striped textiles, light and breezy seaside atmosphere',
  },
  {
    id: 'balinese',
    name: 'Balinese',
    category: 'Global',
    prompt:
      'Balinese style: dark teak wood, natural stone, woven textures, tropical plants, warm earthy palette, carved details, serene spa-like resort feel',
  },

  // ── Bold & Eclectic ───────────────────────────────────────────────────────
  {
    id: 'bohemian',
    name: 'Bohemian',
    category: 'Bold & Eclectic',
    prompt:
      'Bohemian style: layered patterned textiles, macramé and rattan, abundant plants, warm earthy and jewel tones, vintage eclectic furniture, relaxed free-spirited mix',
  },
  {
    id: 'maximalist',
    name: 'Maximalist',
    category: 'Bold & Eclectic',
    prompt:
      'Maximalist style: bold saturated colours, clashing patterns, gallery walls, abundant decor and texture, luxe materials, expressive layered abundance',
  },
  {
    id: 'art-nouveau',
    name: 'Art Nouveau',
    category: 'Bold & Eclectic',
    prompt:
      'Art Nouveau style: flowing organic curves, floral and vine motifs, stained glass, warm muted palette with gold, ornamental craftsmanship, elegant decorative detail',
  },
  {
    id: 'retro-70s',
    name: 'Retro 70s',
    category: 'Bold & Eclectic',
    prompt:
      'Retro 1970s style: avocado green, burnt orange and brown palette, shag rugs, wood paneling, curved modular sofas, funky patterns, warm groovy nostalgia',
  },
  {
    id: 'memphis',
    name: 'Memphis Design',
    category: 'Bold & Eclectic',
    prompt:
      'Memphis design style: bold primary colours, squiggles, geometric shapes, terrazzo, playful asymmetry, 1980s postmodern fun',
  },
  {
    id: 'hollywood-glam',
    name: 'Hollywood Glam',
    category: 'Bold & Eclectic',
    prompt:
      'Hollywood Regency glam style: high-gloss surfaces, velvet and silk, mirrored and gold accents, dramatic black-and-white with bold colour, crystal chandeliers, luxurious theatrical elegance',
  },
  {
    id: 'dark-academia',
    name: 'Dark Academia',
    category: 'Bold & Eclectic',
    prompt:
      'Dark academia style: deep moody palette, rich wood bookshelves, leather armchairs, brass lamps, vintage rugs, scholarly atmospheric warmth',
  },
  {
    id: 'nordic-noir',
    name: 'Nordic Noir',
    category: 'Bold & Eclectic',
    prompt:
      'Nordic noir style: moody charcoal and black walls, pale wood floors, minimal warm-metal accents, soft layered lighting, dramatic but cosy Scandinavian darkness',
  },
]

export const STYLE_CATEGORIES: StyleCategory[] = [
  'Modern',
  'Classic',
  'Warm & Rustic',
  'Global',
  'Bold & Eclectic',
]

export const DEFAULT_STYLE_ID = 'scandinavian'

export function getStyle(id: string): DesignStyle | undefined {
  return DESIGN_STYLES.find((s) => s.id === id)
}
