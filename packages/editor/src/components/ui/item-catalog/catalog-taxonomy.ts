import type { AssetInput } from '@pascal-app/core'

export type CatalogSubcategory = {
  id: string
  label: string
  terms: string[]
  exclude?: string[]
}

export const CATALOG_SUBCATEGORIES: Record<string, CatalogSubcategory[]> = {
  furniture: [
    {
      id: 'seating',
      label: 'Seating',
      terms: ['armchair', 'bench', 'chair', 'couch', 'loveseat', 'ottoman', 'seat', 'sofa', 'stool'],
    },
    {
      id: 'tables',
      label: 'Tables',
      terms: ['coffee table', 'console table', 'dining table', 'end table', 'side table', 'table'],
    },
    {
      id: 'beds',
      label: 'Beds',
      terms: ['bed', 'bed frame', 'bunk bed', 'crib', 'daybed', 'headboard', 'mattress'],
    },
    {
      id: 'storage',
      label: 'Storage',
      terms: [
        'armoire',
        'bookcase',
        'cabinet',
        'chest',
        'closet',
        'cupboard',
        'dresser',
        'drawer',
        'rack',
        'shelf',
        'shelving',
        'storage',
        'wardrobe',
      ],
    },
    {
      id: 'office',
      label: 'Office',
      terms: ['desk', 'office', 'workstation', 'computer table', 'gaming chair'],
    },
    {
      id: 'kitchen-dining',
      label: 'Kitchen & Dining',
      terms: ['bar stool', 'breakfast', 'buffet', 'counter', 'dining', 'island', 'kitchen', 'pantry'],
    },
    {
      id: 'kids',
      label: 'Kids',
      terms: ['baby', 'child', 'crib', 'kids', 'nursery', 'play'],
    },
  ],
  appliance: [
    {
      id: 'large-appliances',
      label: 'Large Appliances',
      terms: ['dishwasher', 'dryer', 'freezer', 'fridge', 'oven', 'range', 'refrigerator', 'stove', 'washer', 'washing machine'],
    },
    {
      id: 'small-appliances',
      label: 'Small Appliances',
      terms: ['blender', 'coffee maker', 'kettle', 'microwave', 'mixer', 'toaster'],
    },
    {
      id: 'electronics',
      label: 'Electronics',
      terms: ['computer', 'console', 'monitor', 'speaker', 'stereo', 'television', 'tv'],
    },
    {
      id: 'laundry',
      label: 'Laundry',
      terms: ['dryer', 'iron', 'laundry', 'washer', 'washing machine'],
    },
    {
      id: 'climate',
      label: 'Climate',
      terms: ['air conditioner', 'fan', 'heater', 'radiator', 'vent'],
    },
  ],
  lighting: [
    {
      id: 'ceiling-lights',
      label: 'Ceiling',
      terms: ['ceiling', 'chandelier', 'pendant'],
    },
    {
      id: 'wall-lights',
      label: 'Wall',
      terms: ['sconce', 'wall light'],
    },
    {
      id: 'floor-lamps',
      label: 'Floor Lamps',
      terms: ['floor lamp', 'standing lamp', 'tripod lamp'],
    },
    {
      id: 'table-lamps',
      label: 'Table Lamps',
      terms: ['desk lamp', 'lamp', 'table lamp'],
      exclude: ['floor lamp', 'standing lamp', 'wall light'],
    },
    {
      id: 'outdoor-lights',
      label: 'Outdoor',
      terms: ['garden light', 'lantern', 'outdoor', 'patio light', 'street light'],
    },
  ],
  decor: [
    {
      id: 'plants',
      label: 'Plants',
      terms: ['bamboo', 'bush', 'fern', 'flower', 'plant', 'planter', 'shrub', 'tree'],
    },
    {
      id: 'vases-bowls',
      label: 'Vases & Bowls',
      terms: ['bowl', 'jar', 'pot', 'vase'],
    },
    {
      id: 'wall-decor',
      label: 'Wall Decor',
      terms: ['art', 'canvas', 'frame', 'painting', 'picture', 'poster', 'wall art'],
    },
    {
      id: 'mirrors',
      label: 'Mirrors',
      terms: ['mirror'],
    },
    {
      id: 'rugs-textiles',
      label: 'Rugs & Textiles',
      terms: ['blanket', 'carpet', 'curtain', 'pillow', 'rug', 'textile', 'throw'],
    },
    {
      id: 'table-decor',
      label: 'Table Decor',
      terms: ['basket', 'book', 'candle', 'clock', 'sculpture', 'statue', 'tray'],
    },
    {
      id: 'aquariums-pets',
      label: 'Aquariums & Pets',
      terms: ['aquarium', 'fish bowl', 'fish tank', 'pet', 'terrarium'],
    },
  ],
  kitchen: [
    {
      id: 'cabinets-counters',
      label: 'Cabinets & Counters',
      terms: ['cabinet', 'counter', 'cupboard', 'island', 'pantry'],
    },
    {
      id: 'sinks-faucets',
      label: 'Sinks & Faucets',
      terms: ['faucet', 'sink', 'tap'],
    },
    {
      id: 'cooking',
      label: 'Cooking',
      terms: ['cooktop', 'hood', 'oven', 'range', 'stove'],
    },
    {
      id: 'refrigeration',
      label: 'Refrigeration',
      terms: ['freezer', 'fridge', 'refrigerator'],
    },
    {
      id: 'dining',
      label: 'Dining',
      terms: ['bar stool', 'dining', 'plate', 'tableware'],
    },
  ],
  bathroom: [
    {
      id: 'toilets',
      label: 'Toilets',
      terms: ['bidet', 'toilet', 'wc'],
    },
    {
      id: 'sinks-vanities',
      label: 'Sinks & Vanities',
      terms: ['basin', 'sink', 'vanity'],
    },
    {
      id: 'showers-tubs',
      label: 'Showers & Tubs',
      terms: ['bath', 'bathtub', 'shower', 'tub'],
    },
    {
      id: 'fixtures',
      label: 'Fixtures',
      terms: ['faucet', 'fixture', 'tap'],
    },
    {
      id: 'bath-storage',
      label: 'Storage',
      terms: ['bath cabinet', 'bath shelf', 'medicine cabinet', 'towel rack'],
    },
  ],
  outdoor: [
    {
      id: 'plants-trees',
      label: 'Plants & Trees',
      terms: ['bush', 'flower', 'garden', 'grass', 'hedge', 'palm', 'plant', 'shrub', 'tree'],
    },
    {
      id: 'patio-furniture',
      label: 'Patio Furniture',
      terms: ['outdoor chair', 'outdoor sofa', 'patio', 'sunbed', 'umbrella'],
    },
    {
      id: 'pool',
      label: 'Pool',
      terms: ['pool', 'spa', 'swimming'],
    },
    {
      id: 'fences-gates',
      label: 'Fences & Gates',
      terms: ['fence', 'gate', 'railing'],
    },
    {
      id: 'garden-decor',
      label: 'Garden Decor',
      terms: ['fountain', 'planter', 'statue', 'water feature'],
    },
    {
      id: 'vehicles-garage',
      label: 'Vehicles & Garage',
      terms: ['bicycle', 'bike', 'car', 'garage', 'tool', 'vehicle'],
    },
  ],
  window: [
    {
      id: 'windows',
      label: 'Windows',
      terms: ['awning', 'casement', 'double hung', 'picture window', 'sliding window', 'window'],
    },
    {
      id: 'skylights',
      label: 'Skylights',
      terms: ['dormer', 'roof window', 'skylight'],
    },
    {
      id: 'window-coverings',
      label: 'Coverings',
      terms: ['blind', 'curtain', 'drape', 'shade', 'shutter'],
    },
  ],
  door: [
    {
      id: 'interior-doors',
      label: 'Interior',
      terms: ['barn door', 'closet door', 'door', 'interior door', 'sliding door'],
    },
    {
      id: 'exterior-doors',
      label: 'Exterior',
      terms: ['entry door', 'exterior door', 'front door', 'garage door', 'patio door'],
    },
    {
      id: 'openings',
      label: 'Openings',
      terms: ['arch', 'opening', 'portal'],
    },
  ],
}

export const PLACEMENT_TAGS = new Set(['floor', 'wall', 'ceiling', 'countertop'])

function searchableText(item: AssetInput): string {
  return [
    item.id,
    item.category,
    item.name,
    ...(item.tags ?? []),
    ...(item.functionTags ?? []),
  ]
    .join(' ')
    .toLowerCase()
}

export function getCatalogSubcategory(item: AssetInput): CatalogSubcategory | null {
  const text = searchableText(item)
  const subcategories = CATALOG_SUBCATEGORIES[item.category] ?? []

  return (
    subcategories.find((subcategory) => {
      if (subcategory.exclude?.some((term) => text.includes(term))) return false
      return subcategory.terms.some((term) => text.includes(term))
    }) ?? null
  )
}

export function catalogSearchText(item: AssetInput): string {
  const subcategory = getCatalogSubcategory(item)
  return [
    item.id,
    item.category,
    item.name,
    subcategory?.id,
    subcategory?.label,
    ...(item.tags ?? []),
    ...(item.functionTags ?? []),
  ]
    .join(' ')
    .toLowerCase()
}
