/**
 * Curated starter projects shown on the projects homepage.
 *
 * Each spec is a room program fed to the deterministic home planner
 * (`planHome` via the `design_home` engine), so every project opens as a fully
 * functional, furnished scene — walls, a hallway spine, doors, windows and
 * furniture — not a static screenshot. The list is intentionally diverse in
 * size, footprint shape and room mix so the gallery shows real variety.
 *
 * This module is isomorphic (no server-only imports) so the projects page can
 * import it directly for card metadata.
 */

export interface StarterProjectRoom {
  type: string
  name?: string
}

export interface StarterProject {
  id: string
  name: string
  description: string
  /** Short footprint summary for the card, e.g. "Open plan · ~45 m²". */
  tag: string
  rooms: StarterProjectRoom[]
  shape: 'rect' | 'l' | 'auto'
  garden: boolean
}

export const STARTER_PROJECTS: StarterProject[] = [
  {
    id: 'studio-loft',
    name: 'Studio Loft',
    description:
      'A bright open-plan studio: living, kitchen and dining flow into one another in a single row — no hallways, no doors between zones.',
    tag: 'Open plan · 1 zone',
    rooms: [{ type: 'living' }, { type: 'kitchen' }, { type: 'dining' }],
    shape: 'rect',
    garden: false,
  },
  {
    id: 'micro-apartment',
    name: 'Micro Apartment',
    description:
      'A compact one-bedroom city flat with a living room, kitchenette, bedroom and bathroom — tight, efficient and fully furnished.',
    tag: 'Compact · 1 bed',
    rooms: [{ type: 'living' }, { type: 'kitchen' }, { type: 'bedroom' }, { type: 'bathroom' }],
    shape: 'rect',
    garden: false,
  },
  {
    id: 'garden-bungalow',
    name: 'Garden Bungalow',
    description:
      'A two-bedroom single-storey bungalow on an L-shaped footprint with a master suite, family bath and a fenced rear garden.',
    tag: 'L-shape · 2 bed · garden',
    rooms: [
      { type: 'living' },
      { type: 'kitchen' },
      { type: 'dining' },
      { type: 'master', name: 'Master Bedroom' },
      { type: 'bedroom' },
      { type: 'bathroom' },
    ],
    shape: 'l',
    garden: true,
  },
  {
    id: 'family-home',
    name: 'Three-Bed Family Home',
    description:
      'A generous family house: open living, kitchen and dining at the front, a private wing with a master, two bedrooms, two baths and a home office.',
    tag: 'Rectangular · 3 bed · garden',
    rooms: [
      { type: 'living' },
      { type: 'kitchen' },
      { type: 'dining' },
      { type: 'master', name: 'Master Bedroom' },
      { type: 'bedroom', name: 'Bedroom 2' },
      { type: 'bedroom', name: 'Bedroom 3' },
      { type: 'bathroom', name: 'Family Bath' },
      { type: 'bathroom', name: 'En-suite' },
      { type: 'office' },
    ],
    shape: 'rect',
    garden: true,
  },
  {
    id: 'courtyard-villa',
    name: 'Courtyard Villa',
    description:
      'An L-shaped villa with an attached garage, master suite, guest bedroom, study and landscaped garden — a step up in footprint and shape.',
    tag: 'L-shape · garage · garden',
    rooms: [
      { type: 'living' },
      { type: 'kitchen' },
      { type: 'dining' },
      { type: 'garage' },
      { type: 'master', name: 'Master Suite' },
      { type: 'bedroom', name: 'Guest Room' },
      { type: 'bathroom' },
      { type: 'office', name: 'Study' },
    ],
    shape: 'l',
    garden: true,
  },
  {
    id: 'garden-cottage',
    name: 'Garden Cottage',
    description:
      'A cosy cottage built around its garden: living, kitchen, one bedroom, bath and a writing studio, with a large planted rear yard.',
    tag: 'Cottage · 1 bed · big garden',
    rooms: [
      { type: 'living' },
      { type: 'kitchen' },
      { type: 'bedroom' },
      { type: 'bathroom' },
      { type: 'office', name: 'Studio' },
    ],
    shape: 'auto',
    garden: true,
  },
]

export function getStarterProject(id: string): StarterProject | undefined {
  return STARTER_PROJECTS.find((p) => p.id === id)
}

/** API path that builds and returns the scene graph for a starter project. */
export function starterGraphPath(id: string): string {
  return `/api/starter-projects/${encodeURIComponent(id)}`
}

/** API path that renders (and caches) the Nano Banana floor-plan thumbnail. */
export function starterThumbnailPath(id: string): string {
  return `/api/starter-projects/${encodeURIComponent(id)}/thumbnail`
}
