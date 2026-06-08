import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { center, getBounds, meshopt, prune, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import {
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..')
const REPO_ROOT = path.resolve(WORKSPACE_ROOT, '..', '..')
const CATALOG_PATH = path.join(
  WORKSPACE_ROOT,
  'packages',
  'editor',
  'src',
  'components',
  'ui',
  'item-catalog',
  'catalog-items.tsx',
)
const PUBLIC_ITEMS_DIR = path.join(WORKSPACE_ROOT, 'apps', 'editor', 'public', 'items')
const TEMP_DIR = path.join(WORKSPACE_ROOT, '.tmp', 'sketchfab-furniture')
const CATALOG_OUTPUT = path.join(TEMP_DIR, 'catalog-entries.ts')
const RUN_LOG = path.join(TEMP_DIR, 'run-log.json')
const MANUAL_URLS_FILE = process.env.SKETCHFAB_MANUAL_FILE
  ? path.resolve(process.env.SKETCHFAB_MANUAL_FILE)
  : path.join(TEMP_DIR, 'manual-urls.txt')
const VALID_CATALOG_CATEGORIES = new Set([
  'furniture',
  'appliance',
  'bathroom',
  'kitchen',
  'outdoor',
  'lighting',
  'decor',
  'window',
  'door',
])
const LOCAL_ASSET_BASE_URL = 'http://localhost:3002'
const MAX_CANDIDATES_PER_ITEM = Number(process.env.SKETCHFAB_MAX_CANDIDATES ?? 6)
const MAX_SEARCH_RESULTS = Number(process.env.SKETCHFAB_MAX_SEARCH_RESULTS ?? 12)
const ONLY_IDS = new Set(
  (process.env.SKETCHFAB_ONLY_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean),
)
const TARGET_CATEGORIES = new Set(
  (process.env.SKETCHFAB_CATEGORIES ?? 'furniture,appliance,kitchen,bathroom,outdoor')
    .split(',')
    .map((category) => category.trim())
    .filter(Boolean),
)
const ITEM_DELAY_MS = Number(process.env.SKETCHFAB_ITEM_DELAY_MS ?? 8000)
const API_MIN_INTERVAL_MS = Number(process.env.SKETCHFAB_API_MIN_INTERVAL_MS ?? 2500)
const API_MAX_RETRIES = Number(process.env.SKETCHFAB_API_MAX_RETRIES ?? 8)
const API_429_BASE_DELAY_MS = Number(process.env.SKETCHFAB_429_BASE_DELAY_MS ?? 15000)
const CANDIDATE_DELAY_MS = Number(process.env.SKETCHFAB_CANDIDATE_DELAY_MS ?? 3500)
const DOWNLOAD_DELAY_MS = Number(process.env.SKETCHFAB_DOWNLOAD_DELAY_MS ?? 2000)
const SKIP_LOCAL = process.env.SKETCHFAB_FORCE !== '1'

let lastApiRequestAt = 0

const PERMISSIVE_LICENSES = new Set(['CC0', 'CC Attribution'])
const BUNDLE_WORDS = [
  'asset pack',
  'bedroom',
  'bundle',
  'collection',
  'decor set',
  'furniture set',
  'living room',
  'pack',
  'room',
  'scene',
  'set',
  'sofa +',
  'table +',
]
const DATED_WORDS = ['antique', 'baroque', 'classic', 'old', 'retro', 'rustic', 'vintage']
const QUERY_OVERRIDES = {
  cactus: 'modern potted cactus plant',
  'small-indoor-plant': 'modern potted plant',
  column: 'modern decorative column pedestal',
  barbell: 'modern barbell',
  toy: 'modern wooden toy',
  'barbell-stand': 'modern barbell rack',
  books: 'stack of modern books',
  stool: 'modern stool',
  'pool-table': 'modern pool table',
  bookshelf: 'modern bookshelf',
  'coat-rack': 'modern coat rack',
  'car-toy': 'modern toy car',
  'bedside-table': 'modern nightstand',
  sofa: 'modern sofa',
  bunkbed: 'modern bunk bed',
  'my-leather-couch-modp80ha': 'modern leather sofa',
  'office-table': 'modern office desk',
  'dining-table': 'modern dining table',
  guitar: 'modern acoustic guitar',
  'trash-bin': 'modern trash bin',
  'recessed-light': 'modern recessed ceiling light',
  shelf: 'modern wall shelf',
  'table-lamp': 'modern table lamp',
  'ceiling-lamp': 'modern ceiling pendant lamp',
  closet: 'modern wardrobe closet',
  'coffee-table': 'modern coffee table',
  'dining-chair': 'modern dining chair',
  dresser: 'modern dresser',
  'ikea-kallax-1x4-moa2y49n': 'modern cube shelf',
  'indoor-plant': 'modern potted plant',
  'ironing-board': 'modern ironing board',
  'double-bed': 'modern double bed',
  'floor-lamp': 'modern floor lamp',
  'herman-miller-aeron-mo8x36k9': 'modern ergonomic office chair',
  easel: 'modern wooden easel',
  'lounge-chair': 'modern lounge chair',
  'office-chair': 'modern office chair',
  piano: 'modern upright piano',
  picture: 'modern wall picture frame',
  'rectangular-carpet': 'modern rectangular rug',
  'round-mirror': 'modern round mirror',
  'round-carpet': 'modern round rug',
  threadmill: 'modern treadmill',
  'standing-desk-mo8wgz95': 'modern standing desk',
  'fireplace-movn1fnn': 'modern fireplace',
  sprinkler: 'modern fire sprinkler ceiling',
  'exit-sign': 'modern exit sign wall',
  'sewing-machine': 'modern sewing machine',
  television: 'modern flat screen television',
  'power-outlet-moa09g0o': 'modern wall power outlet socket',
  'ac-block': 'modern outdoor air conditioner unit',
  'stereo-speaker': 'modern floor standing speaker',
  thermostat: 'modern wall thermostat',
  toaster: 'modern toaster appliance',
  kettle: 'modern electric kettle',
  hydrant: 'modern fire hydrant',
  'fire-detector': 'modern fire alarm detector',
  'smoke-detector': 'modern smoke detector ceiling',
  'coffee-machine': 'modern espresso coffee machine',
  'ceiling-fan': 'modern ceiling fan',
  iron: 'modern clothes iron',
  'air-conditioning': 'modern wall air conditioner',
  computer: 'modern desktop computer monitor',
  'alarm-keypad': 'modern wall alarm keypad',
  'ev-wall-charger': 'modern ev wall charger',
  'electric-panel': 'modern electrical breaker panel',
  'dishwasher-movn72ls': 'modern built-in dishwasher',
  'bathroom-sink': 'modern bathroom vanity sink',
  'shower-angle': 'modern corner shower enclosure',
  'toilet-paper': 'modern toilet paper holder',
  'washing-machine': 'modern front load washing machine',
  'shower-rug': 'modern bath mat rug',
  bathtub: 'modern freestanding bathtub',
  'laundry-bag': 'modern laundry hamper bag',
  'shower-square': 'modern square shower enclosure',
  'drying-rack': 'modern clothes drying rack',
  toilet: 'modern toilet',
  microwave: 'modern microwave oven',
  'cutting-board': 'modern wooden cutting board',
  'kitchen-utensils': 'modern kitchen utensils',
  'kitchen-counter': 'modern kitchen counter',
  hood: 'modern kitchen range hood',
  'wooden-kitchen-bar-moa2hhh4': 'modern kitchen bar counter',
  'kitchen-cabinet': 'modern kitchen base cabinet',
  kitchen: 'modern kitchen module',
  'frying-pan': 'modern frying pan skillet',
  fruits: 'modern fruit bowl',
  fridge: 'modern refrigerator',
  'kitchen-shelf': 'modern kitchen wall shelf',
  'wine-bottle': 'modern wine bottle',
  stove: 'modern kitchen stove range',
  ball: 'modern decorative garden sphere',
  bush: 'modern garden bush shrub',
  'basket-hoop': 'modern basketball hoop',
  'parking-spot': 'modern parking spot',
  palm: 'modern palm tree',
  sunbed: 'modern outdoor sunbed lounger',
  'fir-tree': 'modern fir tree',
  tree: 'modern outdoor tree',
  skate: 'modern skateboard',
  '1967-chevrolet-camaro-moa24wsf': 'modern sports car',
  'outdoor-playhouse': 'modern outdoor playhouse',
  'patio-umbrella': 'modern patio umbrella',
  pillar: 'modern outdoor pillar column',
  scooter: 'modern electric scooter',
  tesla: 'modern electric car',
}

const SCALE_MODE_OVERRIDES = {}

const REJECT_UIDS_BY_ITEM = {
  'pool-table': ['0f2ae181a2dd4b00a6ec25073692037f'],
}

const SOFA_IDS = new Set([
  'sofa',
  'my-leather-couch-modp80ha',
  'sketchfab-couch-victorberdugo1',
  'sketchfab-couch-sofa-pixion',
  'sketchfab-basic-couch-shivansh-singh',
  'sketchfab-pbr-couch-donnichols',
  'sketchfab-leather-couch-bretzel44',
  'sketchfab-home-couch-archviz',
  'sketchfab-sofa-couch-jimbogies',
  'sketchfab-pillow-couch-spatialneglect',
])

function inferScaleMode(item) {
  if (SCALE_MODE_OVERRIDES[item.id]) return SCALE_MODE_OVERRIDES[item.id]
  const dimensions = item.dimensions ?? item.targetDimensions ?? [1, 1, 1]
  const [width, height, depth] = dimensions
  const attachTo = item.preserve?.attachTo ?? item.attachTo
  if (attachTo === 'wall-side' || attachTo === 'wall') return 'wall'
  if (attachTo === 'ceiling') return 'fit-box'
  if (SOFA_IDS.has(item.id)) return 'width'
  if (height >= Math.max(width, depth) * 1.45) return 'height'
  return 'footprint'
}

const REQUIRED_TERMS = {
  cactus: ['cactus'],
  'tv-stand': ['tv stand', 'media console', 'entertainment center', 'television stand'],
  'dining-table-mo9ms5yh': ['table', 'dining'],
  'single-bed': ['bed'],
  'livingroom-chair': ['chair', 'armchair'],
  'small-indoor-plant': ['plant', 'potted'],
  column: ['column', 'pedestal'],
  barbell: ['barbell'],
  toy: ['toy'],
  'barbell-stand': ['barbell rack', 'rack'],
  books: ['book'],
  stool: ['stool'],
  'pool-table': ['pool table', 'billiards'],
  bookshelf: ['bookshelf', 'bookcase'],
  'coat-rack': ['coat rack', 'hanger'],
  'car-toy': ['toy car', 'car toy'],
  'bedside-table': ['nightstand', 'bedside table'],
  sofa: ['sofa', 'couch'],
  'sketchfab-couch-victorberdugo1': ['sofa', 'couch'],
  'sketchfab-couch-sofa-pixion': ['sofa', 'couch'],
  'sketchfab-basic-couch-shivansh-singh': ['sofa', 'couch'],
  'sketchfab-pbr-couch-donnichols': ['sofa', 'couch'],
  'sketchfab-leather-couch-bretzel44': ['sofa', 'couch'],
  'sketchfab-home-couch-archviz': ['sofa', 'couch'],
  'sketchfab-sofa-couch-jimbogies': ['sofa', 'couch'],
  'sketchfab-pillow-couch-spatialneglect': ['sofa', 'couch'],
  bunkbed: ['bunk bed', 'bunkbed'],
  'my-leather-couch-modp80ha': ['sofa', 'couch'],
  'office-table': ['desk', 'office table'],
  'dining-table': ['table', 'dining'],
  guitar: ['guitar'],
  'trash-bin': ['trash', 'bin'],
  'recessed-light': ['recessed', 'downlight', 'ceiling light'],
  shelf: ['shelf'],
  'table-lamp': ['table lamp', 'lamp'],
  'ceiling-lamp': ['ceiling lamp', 'pendant', 'chandelier'],
  closet: ['closet', 'wardrobe'],
  'coffee-table': ['coffee table'],
  'dining-chair': ['dining chair'],
  dresser: ['dresser', 'chest of drawers'],
  'ikea-kallax-1x4-moa2y49n': ['shelf', 'bookcase'],
  'indoor-plant': ['plant', 'potted'],
  'ironing-board': ['ironing board'],
  'double-bed': ['bed'],
  'floor-lamp': ['floor lamp', 'lamp'],
  'herman-miller-aeron-mo8x36k9': ['office chair', 'ergonomic chair'],
  easel: ['easel'],
  'lounge-chair': ['lounge chair', 'armchair'],
  'office-chair': ['office chair', 'task chair'],
  piano: ['piano'],
  picture: ['picture frame', 'frame', 'painting'],
  'rectangular-carpet': ['rug', 'carpet', 'area rug'],
  'round-mirror': ['mirror'],
  'round-carpet': ['rug', 'carpet'],
  threadmill: ['treadmill'],
  'standing-desk-mo8wgz95': ['standing desk', 'desk'],
  'fireplace-movn1fnn': ['fireplace'],
  sprinkler: ['sprinkler', 'fire sprinkler'],
  'exit-sign': ['exit sign', 'exit'],
  'sewing-machine': ['sewing machine', 'sewing'],
  television: ['television', 'tv', 'flat screen'],
  'power-outlet-moa09g0o': ['outlet', 'socket', 'power outlet'],
  'ac-block': ['air conditioner', 'ac unit', 'hvac'],
  'stereo-speaker': ['speaker', 'stereo'],
  thermostat: ['thermostat'],
  toaster: ['toaster'],
  kettle: ['kettle'],
  hydrant: ['hydrant', 'fire hydrant'],
  'fire-detector': ['fire detector', 'fire alarm'],
  'smoke-detector': ['smoke detector'],
  'coffee-machine': ['coffee machine', 'espresso'],
  'ceiling-fan': ['ceiling fan', 'fan'],
  iron: ['iron', 'clothes iron'],
  'air-conditioning': ['air conditioner', 'air conditioning'],
  computer: ['computer', 'desktop', 'monitor'],
  'alarm-keypad': ['alarm keypad', 'keypad'],
  'ev-wall-charger': ['ev charger', 'wall charger', 'charging station'],
  'electric-panel': ['electrical panel', 'breaker panel'],
  'dishwasher-movn72ls': ['dishwasher'],
  'bathroom-sink': ['sink', 'vanity', 'bathroom sink'],
  'shower-angle': ['shower', 'shower enclosure'],
  'toilet-paper': ['toilet paper', 'paper holder'],
  'washing-machine': ['washing machine', 'washer'],
  'shower-rug': ['bath mat', 'rug', 'mat'],
  bathtub: ['bathtub', 'bath tub'],
  'laundry-bag': ['laundry bag', 'hamper'],
  'shower-square': ['shower', 'shower enclosure'],
  'drying-rack': ['drying rack', 'clothes rack'],
  toilet: ['toilet'],
  microwave: ['microwave'],
  'cutting-board': ['cutting board'],
  'kitchen-utensils': ['utensil', 'kitchen tool'],
  'kitchen-counter': ['kitchen counter', 'countertop'],
  hood: ['range hood', 'kitchen hood', 'extractor hood'],
  'wooden-kitchen-bar-moa2hhh4': ['kitchen bar', 'counter'],
  'kitchen-cabinet': ['kitchen cabinet', 'cabinet'],
  kitchen: ['kitchen'],
  'frying-pan': ['frying pan', 'pan', 'skillet'],
  fruits: ['fruit', 'fruits'],
  fridge: ['refrigerator', 'fridge'],
  'kitchen-shelf': ['kitchen shelf', 'shelf'],
  'wine-bottle': ['wine bottle', 'bottle'],
  stove: ['stove', 'range', 'cooktop'],
  ball: ['ball', 'sphere'],
  bush: ['bush', 'shrub'],
  'basket-hoop': ['basketball hoop', 'hoop'],
  'parking-spot': ['parking', 'parking spot'],
  palm: ['palm tree', 'palm'],
  sunbed: ['sunbed', 'lounger', 'chaise'],
  'fir-tree': ['fir tree', 'pine tree', 'tree'],
  tree: ['tree'],
  skate: ['skateboard'],
  '1967-chevrolet-camaro-moa24wsf': ['car', 'automobile', 'camaro'],
  'outdoor-playhouse': ['playhouse'],
  'patio-umbrella': ['umbrella', 'patio umbrella'],
  pillar: ['pillar', 'column'],
  scooter: ['scooter'],
  tesla: ['car', 'tesla', 'electric car'],
}

function staticFurniture(id, name, dimensions, tags = [], preserve = {}) {
  return { id, category: 'furniture', name, dimensions, tags, preserve }
}

const STATIC_FURNITURE_ITEMS = [
  staticFurniture('cactus', 'Cactus', [0.34, 0.39, 0.27], ['cactus', 'coat rack', 'decor']),
  staticFurniture('tv-stand', 'TV Stand', [1.86, 0.35, 0.32], ['tv stand', 'media console', 'storage'], { surface: { height: 0.35 } }),
  staticFurniture('dining-table-mo9ms5yh', 'Dining table', [2, 0.77, 0.91], ['dining', 'table'], { surface: { height: 0.77 } }),
  staticFurniture('single-bed', 'Single Bed', [1.08, 0.6, 2.14], ['bedroom', 'single bed']),
  staticFurniture('livingroom-chair', 'Livingroom Chair', [1.1, 0.75, 1.07], ['chair', 'armchair', 'lounge']),
  staticFurniture('small-indoor-plant', 'Small Plant', [0.4, 0.67, 0.38], ['countertop', 'plant', 'decor']),
  staticFurniture('column', 'Column', [0.5, 2.5, 0.5], ['column', 'pedestal', 'decor']),
  staticFurniture('barbell', 'Barbell', [0.38, 0.38, 1.72], ['barbell', 'fitness', 'gym']),
  staticFurniture('toy', 'Toy', [0.29, 0.49, 0.34], ['toy', 'kids', 'decor']),
  staticFurniture('barbell-stand', 'Barbell Stand', [1.34, 1.22, 1.72], ['barbell rack', 'fitness', 'gym']),
  staticFurniture('books', 'Books', [0.22, 0.22, 0.18], ['books', 'decor']),
  staticFurniture('stool', 'Stool', [0.52, 1.16, 0.55], ['stool', 'seating']),
  staticFurniture('pool-table', 'Pool table', [2.11, 0.98, 3.5], ['pool table', 'billiards']),
  staticFurniture('bookshelf', 'Bookshelf', [0.93, 1.99, 0.33], ['bookshelf', 'bookcase', 'storage']),
  staticFurniture('coat-rack', 'Coat Rack', [0.33, 1.76, 0.33], ['coat rack', 'hanger']),
  staticFurniture('car-toy', 'Car Toy', [0.31, 0.38, 0.6], ['toy car', 'kids']),
  staticFurniture('bedside-table', 'Bedside Table', [0.45, 0.48, 0.46], ['nightstand', 'bedside table'], { surface: { height: 0.48 } }),
  staticFurniture('sofa', 'Sofa', [2.06, 0.74, 1.01], ['sofa', 'couch', 'seating']),
  staticFurniture('sketchfab-couch-victorberdugo1', 'Modern Couch', [2.1, 0.845, 0.845], ['sofa', 'couch', 'seating']),
  staticFurniture('sketchfab-couch-sofa-pixion', 'Couch Sofa', [2.1, 0.757, 0.932], ['sofa', 'couch', 'seating']),
  staticFurniture('sketchfab-basic-couch-shivansh-singh', 'Basic Couch', [2.1, 1.009, 1.05], ['sofa', 'couch', 'seating']),
  staticFurniture('sketchfab-pbr-couch-donnichols', 'PBR Couch', [2.1, 1.07, 0.926], ['sofa', 'couch', 'seating']),
  staticFurniture('sketchfab-leather-couch-bretzel44', 'Leather Couch', [2.1, 0.856, 0.959], ['sofa', 'couch', 'leather']),
  staticFurniture('sketchfab-home-couch-archviz', 'Home Couch', [2.1, 0.615, 0.872], ['sofa', 'couch', 'home']),
  staticFurniture('sketchfab-sofa-couch-jimbogies', 'Sofa Couch', [2.1, 1.085, 1.132], ['sofa', 'couch', 'fabric']),
  staticFurniture('sketchfab-pillow-couch-spatialneglect', 'Pillow Couch', [2.1, 0.898, 2.308], ['sofa', 'couch', 'pillows']),
  staticFurniture('bunkbed', 'Bunkbed', [1.65, 1.55, 0.99], ['bunk bed', 'bedroom']),
  staticFurniture('my-leather-couch-modp80ha', 'My leather couch', [2, 0.67, 0.61], ['leather sofa', 'couch']),
  staticFurniture('office-table', 'Office Table', [1.51, 0.76, 0.62], ['desk', 'office table'], { surface: { height: 0.75 } }),
  staticFurniture('dining-table', 'Dining Table', [2.16, 0.7, 0.95], ['dining table'], { surface: { height: 0.7 } }),
  staticFurniture('guitar', 'Guitar', [0.4, 1.18, 0.09], ['guitar', 'instrument']),
  staticFurniture('trash-bin', 'Trash Bin', [0.35, 0.59, 0.42], ['trash bin']),
  staticFurniture('recessed-light', 'Recessed Light', [0.23, 0.06, 0.23], ['recessed light', 'ceiling light'], {
    attachTo: 'ceiling',
    interactive: {
      controls: [{ kind: 'toggle' }, { kind: 'slider', label: 'Intensity', min: 0, max: 100, unit: '%', displayMode: 'dial', default: 100 }],
      effects: [{ kind: 'light', intensityRange: [0, 2], color: '#ffffff', offset: [0, -0.1, 0] }],
    },
  }),
  staticFurniture('shelf', 'Shelf', [0.74, 0.04, 0.32], ['wall shelf', 'shelf'], { attachTo: 'wall-side', surface: { height: 0.04 } }),
  staticFurniture('table-lamp', 'Table Lamp', [0.29, 0.74, 0.67], ['table lamp', 'lighting']),
  staticFurniture('ceiling-lamp', 'Ceiling Lamp', [0.55, 0.86, 0.55], ['ceiling lamp', 'pendant light'], {
    attachTo: 'ceiling',
    interactive: {
      controls: [{ kind: 'toggle' }, { kind: 'slider', label: 'Intensity', min: 0, max: 100, unit: '%', displayMode: 'dial', default: 100 }],
      effects: [{ kind: 'light', intensityRange: [0, 2], color: '#ffffff', offset: [0, -0.3, 0] }],
    },
  }),
  staticFurniture('closet', 'Closet', [1.95, 2.26, 0.6], ['wardrobe', 'closet']),
  staticFurniture('coffee-table', 'Coffee Table', [1.72, 0.3, 1.04], ['coffee table'], { surface: { height: 0.3 } }),
  staticFurniture('dining-chair', 'Dining Chair', [0.47, 0.87, 0.5], ['dining chair']),
  staticFurniture('dresser', 'Dresser', [1.23, 0.73, 0.61], ['dresser', 'chest of drawers'], { surface: { height: 0.73 } }),
  staticFurniture('ikea-kallax-1x4-moa2y49n', 'Ikea Kallax 2x4', [1.09, 2.06, 0.55], ['cube shelf', 'bookcase']),
  staticFurniture('indoor-plant', 'Indoor Plant', [0.69, 1.63, 0.83], ['potted plant', 'indoor plant']),
  staticFurniture('ironing-board', 'Ironing Board', [1.31, 0.96, 0.48], ['ironing board']),
  staticFurniture('double-bed', 'Double Bed', [1.52, 0.71, 2], ['double bed', 'bedroom']),
  staticFurniture('floor-lamp', 'Floor Lamp', [0.7, 1.86, 0.69], ['floor lamp', 'lighting'], {
    interactive: {
      controls: [{ kind: 'toggle' }, { kind: 'slider', label: 'Intensity', min: 0, max: 100, unit: '%', displayMode: 'dial', default: 100 }],
      effects: [{ kind: 'light', intensityRange: [0, 2], color: '#ffffff', offset: [0, 1.4, 0] }],
    },
  }),
  staticFurniture('herman-miller-aeron-mo8x36k9', 'Herman Miller Aeron', [0.67, 1.06, 0.66], ['ergonomic office chair']),
  staticFurniture('easel', 'Easel', [0.99, 2.32, 0.55], ['easel', 'art stand']),
  staticFurniture('lounge-chair', 'Lounge Chair', [0.68, 1.03, 1.26], ['lounge chair', 'armchair']),
  staticFurniture('office-chair', 'Office Chair', [0.66, 1.16, 0.69], ['office chair', 'task chair']),
  staticFurniture('piano', 'Piano', [1.54, 1.44, 0.69], ['piano', 'instrument']),
  staticFurniture('picture', 'Picture', [1.47, 0.82, 0.06], ['wall picture', 'frame', 'art'], { attachTo: 'wall-side' }),
  staticFurniture('rectangular-carpet', 'Rectangular Carpet', [2.78, 0.04, 1.81], ['rectangular rug', 'carpet'], { surface: { height: 0.03 } }),
  staticFurniture('round-mirror', 'Rounded Mirror', [0.57, 0.57, 0.05], ['round mirror'], { attachTo: 'wall-side' }),
  staticFurniture('round-carpet', 'Round Carpet', [1.99, 0.05, 1.99], ['round rug', 'carpet'], { surface: { height: 0.04 } }),
  staticFurniture('threadmill', 'Threadmill', [2.1, 1.45, 0.9], ['treadmill', 'fitness']),
  staticFurniture('standing-desk-mo8wgz95', 'Standing Desk', [1.41, 0.85, 0.68], ['standing desk', 'office desk'], { surface: { height: 0.85 } }),
  staticFurniture('fireplace-movn1fnn', 'Fireplace', [1, 0.83, 0.18], ['fireplace', 'hearth', 'mantel', 'wall']),
]

async function pathExists(filePath) {
  try {
    await stat(filePath)
    return true
  } catch {
    return false
  }
}

async function ensureDir(dir) {
  await mkdir(dir, { recursive: true })
}

async function loadEnvToken() {
  const env = await readFile(path.join(REPO_ROOT, '.env'), 'utf8')
  const match = env.match(/^SKETCHFAB_API_TOKEN=(.+)$/m)
  if (!match?.[1]) {
    throw new Error('SKETCHFAB_API_TOKEN is missing from root .env')
  }
  return match[1].trim()
}

async function waitForApiSlot() {
  const now = Date.now()
  const waitMs = Math.max(0, lastApiRequestAt + API_MIN_INTERVAL_MS - now)
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs))
  }
  lastApiRequestAt = Date.now()
}

function parseRetryAfterMs(response) {
  const header = response.headers.get('Retry-After')
  if (!header) return null
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000
  const date = Date.parse(header)
  if (Number.isFinite(date)) return Math.max(0, date - Date.now())
  return null
}

function isRateLimitError(error) {
  return String(error?.message ?? error).includes('429')
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchJson(url, token) {
  let lastError
  for (let attempt = 1; attempt <= API_MAX_RETRIES; attempt++) {
    await waitForApiSlot()
    let response
    try {
      response = await fetch(url, {
        headers: { Authorization: `Token ${token}` },
      })
      if (response.ok) return response.json()
      const text = await response.text()
      lastError = new Error(`Sketchfab API failed ${response.status}: ${text}`)
      if (response.status === 429) {
        const retryAfter = parseRetryAfterMs(response)
        const cooldown = Math.min(retryAfter ?? API_429_BASE_DELAY_MS * attempt, 180000)
        console.warn(
          `  Sketchfab rate limit (429), waiting ${Math.round(cooldown / 1000)}s (attempt ${attempt}/${API_MAX_RETRIES})`,
        )
        await sleep(cooldown)
        continue
      }
      if (![408, 500, 502, 503, 504].includes(response.status)) throw lastError
      await sleep(attempt * 2000)
    } catch (error) {
      lastError = error
      if (response === undefined || isRateLimitError(error)) {
        await sleep(API_429_BASE_DELAY_MS * attempt)
      } else if (attempt < API_MAX_RETRIES) {
        await sleep(attempt * 2000)
      }
    }
  }
  throw lastError
}

async function downloadFile(url, outputPath) {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Download failed ${response.status}: ${url}`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  await writeFile(outputPath, buffer)
}

function splitTopLevelObjects(arraySource) {
  const objects = []
  let depth = 0
  let start = -1
  let inString = false
  let quote = ''
  let escaped = false
  for (let i = 0; i < arraySource.length; i++) {
    const char = arraySource[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === quote) {
        inString = false
      }
      continue
    }
    if (char === '"' || char === "'" || char === '`') {
      inString = true
      quote = char
      continue
    }
    if (char === '{') {
      if (depth === 0) start = i
      depth++
    } else if (char === '}') {
      depth--
      if (depth === 0 && start >= 0) {
        objects.push(arraySource.slice(start, i + 1))
        start = -1
      }
    }
  }
  return objects
}

function extractCatalogArray(source) {
  const marker = 'export const CATALOG_ITEMS: AssetInput[] = ['
  const start = source.indexOf(marker)
  if (start < 0) throw new Error('Could not find CATALOG_ITEMS array')
  const arrayStart = source.indexOf('[', start + marker.length - 1)
  let depth = 0
  let inString = false
  let quote = ''
  let escaped = false
  for (let i = arrayStart; i < source.length; i++) {
    const char = source[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === quote) {
        inString = false
      }
      continue
    }
    if (char === '"' || char === "'" || char === '`') {
      inString = true
      quote = char
      continue
    }
    if (char === '[') depth++
    if (char === ']') {
      depth--
      if (depth === 0) {
        return {
          before: source.slice(0, arrayStart + 1),
          arraySource: source.slice(arrayStart + 1, i),
          after: source.slice(i),
        }
      }
    }
  }
  throw new Error('Could not parse CATALOG_ITEMS array')
}

function evalCatalogObject(objectSource) {
  return Function('Math', `return (${objectSource})`)(Math)
}

function normalizeTag(tag) {
  return String(tag).trim().toLowerCase()
}

function unique(values) {
  return Array.from(new Set(values.filter(Boolean)))
}

function searchTermsForItem(item) {
  if (QUERY_OVERRIDES[item.id]) return QUERY_OVERRIDES[item.id]
  const name = item.name.replace(/\b(my|grey|gray|pbr|basic)\b/gi, '').trim()
  const tags = (item.tags ?? [])
    .filter((tag) => !['floor', 'countertop', 'furniture', 'neutral', 'grey', 'gray'].includes(tag))
    .slice(0, 3)
  return unique(['modern', name, ...tags]).join(' ')
}

function preserveFromCatalogItem(catalogItem) {
  const preserve = {}
  for (const key of ['attachTo', 'surface', 'interactive', 'offset', 'rotation', 'scale']) {
    if (catalogItem[key] !== undefined) preserve[key] = catalogItem[key]
  }
  return preserve
}

function manifestItemFromStatic(staticItem, current) {
  const preserve = { ...(staticItem.preserve ?? {}) }
  if (current) {
    for (const key of ['offset', 'rotation', 'scale']) {
      if (current[key] !== undefined && preserve[key] === undefined) {
        preserve[key] = current[key]
      }
    }
  }
  const manifestItem = {
    id: staticItem.id,
    name: staticItem.name,
    category: 'furniture',
    tags: staticItem.tags ?? [],
    targetDimensions: staticItem.dimensions,
    preserve,
  }
  return {
    ...manifestItem,
    query: searchTermsForItem({ ...manifestItem, name: staticItem.name, tags: staticItem.tags }),
    scaleMode: inferScaleMode({ ...manifestItem, dimensions: staticItem.dimensions }),
    previous: current ?? staticItem,
  }
}

function manifestItemFromCatalog(catalogItem) {
  const preserve = preserveFromCatalogItem(catalogItem)
  const manifestItem = {
    id: catalogItem.id,
    name: catalogItem.name,
    category: catalogItem.category,
    tags: catalogItem.tags ?? [],
    targetDimensions: catalogItem.dimensions,
    preserve,
  }
  return {
    ...manifestItem,
    query: searchTermsForItem(catalogItem),
    scaleMode: inferScaleMode({ ...catalogItem, preserve }),
    previous: catalogItem,
  }
}

function allManagedCatalogItems(items) {
  const currentById = new Map(items.map((item) => [item.id, item]))
  const furnitureIds = new Set(STATIC_FURNITURE_ITEMS.map((item) => item.id))
  const furniture = STATIC_FURNITURE_ITEMS.filter(() => TARGET_CATEGORIES.has('furniture')).map((item) =>
    manifestItemFromStatic(item, currentById.get(item.id)),
  )
  const other = items
    .filter((item) => TARGET_CATEGORIES.has(item.category) && !furnitureIds.has(item.id))
    .map(manifestItemFromCatalog)
  return [...furniture, ...other]
}

function isDracoModel(itemId) {
  const modelPath = path.join(PUBLIC_ITEMS_DIR, itemId, 'model.glb')
  if (!existsSync(modelPath)) return false
  try {
    return readFileSync(modelPath).toString('utf8').includes('KHR_draco_mesh_compression')
  } catch {
    return false
  }
}

function hasSketchfabAttribution(itemId) {
  return existsSync(path.join(PUBLIC_ITEMS_DIR, itemId, 'ATTRIBUTION.md'))
}

function needsSketchfabImport(itemId) {
  const modelPath = path.join(PUBLIC_ITEMS_DIR, itemId, 'model.glb')
  if (!existsSync(modelPath)) return true
  if (isDracoModel(itemId)) return true
  if (!hasSketchfabAttribution(itemId)) return true
  return false
}

function shouldProcessManifestItem(item) {
  if (ONLY_IDS.size > 0) return ONLY_IDS.has(item.id)
  if (!SKIP_LOCAL) return true
  return needsSketchfabImport(item.id)
}

function catalogManifest(items) {
  return allManagedCatalogItems(items).filter(shouldProcessManifestItem)
}

function furnitureManifest(items) {
  return catalogManifest(items)
}

function candidateText(candidate) {
  return [candidate.name, candidate.description, ...(candidate.tags ?? []).map((tag) => tag.name ?? tag)]
    .join(' ')
    .toLowerCase()
}

function rejectCandidate(candidate, manifestItem) {
  const text = candidateText(candidate)
  const name = String(candidate.name ?? '').toLowerCase()
  const license = candidate.license?.label
  if (!candidate.isDownloadable) return `not downloadable`
  if (!PERMISSIVE_LICENSES.has(license)) return `license ${license || 'unknown'}`
  const required = REQUIRED_TERMS[manifestItem.id] ?? []
  if (
    required.length > 0 &&
    !required.some((term) => text.includes(term) || term.split(/\s+/).every((part) => text.includes(part)))
  ) {
    return `does not match required role (${required.join(' / ')})`
  }
  for (const word of BUNDLE_WORDS) {
    const regex = new RegExp(`(^|[^a-z])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`)
    if (regex.test(text)) return `bundle word "${word}"`
  }
  for (const word of DATED_WORDS) {
    if (text.includes(word) && !manifestItem.query.toLowerCase().includes(word)) {
      return `dated word "${word}"`
    }
  }
  if (/[+&]/.test(name)) return 'combined asset name'
  if (/\b(set|pack|collection|bundle)\b/.test(name)) return 'set/pack name'
  return null
}

async function searchCandidates(item, token) {
  const params = new URLSearchParams({
    type: 'models',
    downloadable: 'true',
    q: item.query,
    sort_by: '-likeCount',
    count: String(MAX_SEARCH_RESULTS),
  })
  const url = `https://api.sketchfab.com/v3/search?${params.toString()}`
  const json = await fetchJson(url, token)
  return json.results ?? []
}

function hasUsableMaterials(document) {
  const root = document.getRoot()
  const materials = root.listMaterials()
  if (materials.length === 0) return false
  const textured = root.listTextures().length > 0
  const colored = materials.some((material) => {
    const color = material.getBaseColorFactor()
    return color && color.slice(0, 3).some((channel) => channel < 0.92)
  })
  return textured || colored
}

function primitiveCount(document) {
  return document
    .getRoot()
    .listMeshes()
    .reduce((count, mesh) => count + mesh.listPrimitives().length, 0)
}

function scaleRootNodes(scene, factor) {
  for (const child of scene.listChildren()) {
    const scale = child.getScale()
    child.setScale([scale[0] * factor, scale[1] * factor, scale[2] * factor])
  }
}

function scaleFactorForMode(beforeDimensions, targetDimensions, mode) {
  const [mw, mh, md] = beforeDimensions
  const [tw, th, td] = targetDimensions
  const safe = (target, model) => (model > 0 && target > 0 ? target / model : Number.POSITIVE_INFINITY)
  switch (mode) {
    case 'width':
      return safe(tw, mw)
    case 'height':
      return safe(th, mh)
    case 'depth':
      return safe(td, md)
    case 'footprint':
      return safe(Math.max(tw, td), Math.max(mw, md))
    case 'wall':
      return Math.min(safe(tw, mw), safe(th, mh), safe(td, md))
    case 'fit-box':
      return Math.min(safe(tw, mw), safe(th, mh), safe(td, md))
    default:
      return safe(tw, mw)
  }
}

function computeUniformScaleFactor(beforeDimensions, targetDimensions, mode) {
  let factor = scaleFactorForMode(beforeDimensions, targetDimensions, mode)
  if (!Number.isFinite(factor) || factor <= 0) {
    throw new Error('invalid scale factor')
  }
  const scaled = beforeDimensions.map((value) => value * factor)
  if (scaled.some((value, index) => value > targetDimensions[index] * 1.05)) {
    factor = scaleFactorForMode(beforeDimensions, targetDimensions, 'fit-box')
  }
  if (!Number.isFinite(factor) || factor <= 0) {
    throw new Error('invalid scale factor')
  }
  return factor
}

function validateScaledDimensions(scaledDimensions, targetDimensions, scaleMode) {
  for (let index = 0; index < 3; index++) {
    const scaled = scaledDimensions[index]
    const target = targetDimensions[index]
    if (scaled > target * 1.08) {
      return `scaled ${['width', 'height', 'depth'][index]} ${formatValue(scaled)}m exceeds target ${formatValue(target)}m`
    }
  }
  const fitsInsideEnvelope = scaledDimensions.every(
    (value, index) => value <= targetDimensions[index] * 1.02,
  )
  if (fitsInsideEnvelope) {
    if (scaledDimensions.some((value, index) => value >= targetDimensions[index] * 0.78)) {
      return null
    }
  }
  if (scaleMode === 'width') {
    if (scaledDimensions[0] < targetDimensions[0] * 0.9) {
      return `scaled width ${formatValue(scaledDimensions[0])}m is too small vs target ${formatValue(targetDimensions[0])}m`
    }
    return null
  }
  if (scaleMode === 'height') {
    if (scaledDimensions[1] < targetDimensions[1] * 0.78) {
      return `scaled height ${formatValue(scaledDimensions[1])}m is too small vs target ${formatValue(targetDimensions[1])}m`
    }
    return null
  }
  if (scaleMode === 'depth') {
    if (scaledDimensions[2] < targetDimensions[2] * 0.78) {
      return `scaled depth ${formatValue(scaledDimensions[2])}m is too small vs target ${formatValue(targetDimensions[2])}m`
    }
    if (scaledDimensions[0] > targetDimensions[0] * 1.08 || scaledDimensions[1] > targetDimensions[1] * 1.08) {
      return 'scaled depth item exceeds target width or height'
    }
    return null
  }
  if (scaleMode === 'wall') {
    if (scaledDimensions[0] < targetDimensions[0] * 0.72 || scaledDimensions[1] < targetDimensions[1] * 0.72) {
      return 'scaled wall item is too small vs target'
    }
    return null
  }
  const targetFootprint = Math.max(targetDimensions[0], targetDimensions[2])
  const scaledFootprint = Math.max(scaledDimensions[0], scaledDimensions[2])
  if (scaledFootprint < targetFootprint * 0.78) {
    return `scaled footprint ${formatValue(scaledFootprint)}m is too small vs target ${formatValue(targetFootprint)}m`
  }
  if (scaledDimensions[1] < targetDimensions[1] * 0.55) {
    return `scaled height ${formatValue(scaledDimensions[1])}m is too small vs target ${formatValue(targetDimensions[1])}m`
  }
  return null
}

async function ensureFloorPlan(itemId, dimensions) {
  const itemDir = path.join(PUBLIC_ITEMS_DIR, itemId)
  const svgPath = path.join(itemDir, 'floor-plan.svg')
  if (existsSync(svgPath)) return
  await ensureDir(itemDir)
  await writeFile(svgPath, createFloorPlanSvg(dimensions[0], dimensions[2]))
}

function localFloorPlanUrl(itemId) {
  const svgPath = path.join(PUBLIC_ITEMS_DIR, itemId, 'floor-plan.svg')
  const pngPath = path.join(PUBLIC_ITEMS_DIR, itemId, 'floor-plan.png')
  if (existsSync(svgPath)) return `${LOCAL_ASSET_BASE_URL}/items/${itemId}/floor-plan.svg`
  if (existsSync(pngPath)) return `${LOCAL_ASSET_BASE_URL}/items/${itemId}/floor-plan.png`
  return `${LOCAL_ASSET_BASE_URL}/items/${itemId}/floor-plan.svg`
}

function createFloorPlanSvg(width, depth) {
  const aspect = width / Math.max(depth, 0.001)
  const rectW = aspect >= 1 ? 420 : 420 * aspect
  const rectH = aspect >= 1 ? 420 / aspect : 420
  const x = (512 - rectW) / 2
  const y = (512 - rectH) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="none"/>
  <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${rectW.toFixed(1)}" height="${rectH.toFixed(1)}" rx="28" fill="#d5d2ca" stroke="#8f8a82" stroke-width="18"/>
</svg>`
}

function formatValue(value) {
  return Number(value.toFixed(4))
}

function stableStringify(value, indent = 4) {
  return JSON.stringify(value, null, 2)
    .replace(/"([^"]+)":/g, '$1:')
    .split('\n')
    .map((line, index) => (index === 0 ? line : `${' '.repeat(indent)}${line}`))
    .join('\n')
}

function formatTuple(values) {
  return `[${values.map((value) => formatValue(value)).join(', ')}]`
}

function quoteString(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

function formatArray(values) {
  if (!values?.length) return '[]'
  return `[${values.map(quoteString).join(', ')}]`
}

function formatAxisValue(value) {
  const piRatio = value / Math.PI
  if (Math.abs(piRatio - Math.round(piRatio)) < 0.0001) {
    const rounded = Math.round(piRatio)
    if (rounded === 0) return '0'
    if (rounded === 1) return 'Math.PI'
    if (rounded === -1) return '-Math.PI'
    return `${rounded} * Math.PI`
  }
  return String(formatValue(value))
}

function formatAxisTuple(values) {
  return `[${values.map((value) => formatAxisValue(value)).join(', ')}]`
}

function catalogEntry(item, dimensions, source) {
  const hasLocalModel = existsSync(path.join(PUBLIC_ITEMS_DIR, item.id, 'model.glb'))
  const effectiveSource = source?.synthetic ? null : source
  const useLocal = Boolean(effectiveSource) || hasLocalModel
  const tags = unique([
    item.category,
    ...(item.previous?.tags ?? []),
    ...item.tags,
    'sketchfab',
    'modern',
  ])
    .map(normalizeTag)
    .filter((tag) => !['grey', 'gray', 'neutral'].includes(tag))
  const fallbackBaseUrl = `https://byrpxoiotywskoojsrzd.supabase.co/storage/v1/object/public/items/system/${item.id}`
  const thumbnail = useLocal
    ? `${LOCAL_ASSET_BASE_URL}/items/${item.id}/thumbnail.png`
    : `${fallbackBaseUrl}/thumbnail.png`
  const src = useLocal
    ? `${LOCAL_ASSET_BASE_URL}/items/${item.id}/model.glb`
    : `${fallbackBaseUrl}/model.glb`
  const floorPlanUrl = useLocal ? localFloorPlanUrl(item.id) : `${fallbackBaseUrl}/floor-plan.png`
  const offset = item.preserve?.offset ?? [0, 0, 0]
  const rotation = item.preserve?.rotation ?? [0, 0, 0]
  const scale = item.preserve?.scale ?? [1, 1, 1]
  const lines = [
    '  {',
    `    id: ${quoteString(item.id)},`,
    `    category: ${quoteString(item.category ?? 'furniture')},`,
    `    name: ${quoteString(item.name)},`,
    `    tags: ${formatArray(tags)},`,
    `    thumbnail: ${quoteString(thumbnail)},`,
    `    src: ${quoteString(src)},`,
    `    floorPlanUrl: ${quoteString(floorPlanUrl)},`,
    `    dimensions: ${formatTuple(dimensions)},`,
    `    offset: ${formatAxisTuple(offset)},`,
    `    rotation: ${formatAxisTuple(rotation)},`,
    `    scale: ${formatAxisTuple(scale)},`,
  ]
  for (const key of ['attachTo', 'surface', 'interactive']) {
    if (item.preserve?.[key] !== undefined) {
      const value =
        key === 'surface' && item.preserve.surface?.height !== undefined
          ? { ...item.preserve.surface, height: formatValue(dimensions[1]) }
          : item.preserve[key]
      lines.push(`    ${key}: ${stableStringify(value)},`)
    }
  }
  lines.push('  },')
  if (!effectiveSource) return lines.join('\n')
  return `${lines.join('\n')} // ${effectiveSource.name}${effectiveSource.author ? ` by ${effectiveSource.author}` : ''}`
}

async function finalizeScaledDocument(document, scene, item, io, modelPath, itemDir, source) {
  const beforeScale = getBounds(scene)
  const beforeDimensions = [
    beforeScale.max[0] - beforeScale.min[0],
    beforeScale.max[1] - beforeScale.min[1],
    beforeScale.max[2] - beforeScale.min[2],
  ]
  if (!item.preserveNativeScale) {
    const factor = computeUniformScaleFactor(beforeDimensions, item.targetDimensions, item.scaleMode)
    scaleRootNodes(scene, factor)
  }
  await document.transform(
    center({ pivot: 'below' }),
    weld({}),
    prune(),
    meshopt({
      encoder: MeshoptEncoder,
      level: 'medium',
    }),
  )

  const bounds = getBounds(scene)
  const dimensions = [
    bounds.max[0] - bounds.min[0],
    bounds.max[1] - bounds.min[1],
    bounds.max[2] - bounds.min[2],
  ]
  if (!item.preserveNativeScale) {
    const dimensionError = validateScaledDimensions(dimensions, item.targetDimensions, item.scaleMode)
    if (dimensionError) throw new Error(dimensionError)
  }
  await io.write(modelPath, document)
  await writeFile(path.join(itemDir, 'floor-plan.svg'), createFloorPlanSvg(dimensions[0], dimensions[2]))
  if (source) {
    const scaleNote = item.preserveNativeScale
      ? 'centered floor origin, kept native model scale, preserved original materials, Meshopt-compressed geometry.'
      : `centered floor origin, scaled to fit Pascal target dimensions ${formatTuple(item.targetDimensions)} (${item.scaleMode} mode), preserved original materials, Meshopt-compressed geometry.`
    await writeFile(
      path.join(itemDir, 'ATTRIBUTION.md'),
      `# ${item.name}

- Source: [${source.name}](${source.url ?? source.viewerUrl}) on Sketchfab
- Author: ${source.author ?? source.user?.displayName ?? 'Unknown'}
- License: ${source.license?.label ?? source.license ?? 'Unknown'}
- Sketchfab UID: ${source.uid}
- Local changes: ${scaleNote}
`,
    )
  }
  return dimensions
}

async function processExistingLocalModel(item, io, source) {
  const itemDir = path.join(PUBLIC_ITEMS_DIR, item.id)
  const modelPath = path.join(itemDir, 'model.glb')
  if (!(await pathExists(modelPath))) throw new Error('no local model')
  const document = await io.read(modelPath)
  const scene = document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0]
  if (!scene) throw new Error('no default scene')
  return finalizeScaledDocument(document, scene, item, io, modelPath, itemDir, source)
}

const RESCALE_LOCAL = process.env.SKETCHFAB_RESCALE_LOCAL === '1'

async function processCandidate(item, candidate, token, io) {
  const itemDir = path.join(PUBLIC_ITEMS_DIR, item.id)
  const rawPath = path.join(TEMP_DIR, `${item.id}.raw.glb`)
  const modelPath = path.join(itemDir, 'model.glb')
  await ensureDir(itemDir)

  const download = await fetchJson(`https://api.sketchfab.com/v3/models/${candidate.uid}/download`, token)
  if (!download.glb?.url) throw new Error('no GLB download available')
  await downloadFile(download.glb.url, rawPath)
  await sleep(DOWNLOAD_DELAY_MS)

  const document = await io.read(rawPath)
  if (!hasUsableMaterials(document)) throw new Error('model has no usable original materials')
  if (primitiveCount(document) > 900) throw new Error('model has too many primitives')

  await document.transform(prune(), center({ pivot: 'below' }))
  const scene = document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0]
  if (!scene) throw new Error('no default scene')

  return finalizeScaledDocument(document, scene, item, io, modelPath, itemDir, {
    uid: candidate.uid,
    name: candidate.name,
    author: candidate.user?.displayName ?? candidate.user?.username ?? 'Unknown',
    license: candidate.license?.label ?? 'Unknown',
    url: candidate.viewerUrl,
  })
}

async function prepareItem(item, token, io) {
  console.log(`\nPreparing ${item.id}: ${item.query}`)
  let candidates
  try {
    candidates = await searchCandidates(item, token)
  } catch (error) {
    console.warn(`  fallback to existing catalog asset for ${item.id}: ${error.message}`)
    return {
      item,
      dimensions: item.previous.dimensions,
      source: null,
      attempts: [{ rejected: error.message }],
      status: 'fallback',
    }
  }
  const attempts = []
  let checked = 0
  for (const candidate of candidates) {
    if (checked >= MAX_CANDIDATES_PER_ITEM) break
    checked++
    if (REJECT_UIDS_BY_ITEM[item.id]?.includes(candidate.uid)) {
      attempts.push({ uid: candidate.uid, name: candidate.name, rejected: 'previously rejected uid' })
      continue
    }
    const rejected = rejectCandidate(candidate, item)
    if (rejected) {
      attempts.push({ uid: candidate.uid, name: candidate.name, rejected })
      continue
    }
    try {
      const dimensions = await processCandidate(item, candidate, token, io)
      const source = {
        uid: candidate.uid,
        name: candidate.name,
        author: candidate.user?.displayName ?? candidate.user?.username ?? 'Unknown',
        license: candidate.license?.label ?? 'Unknown',
        url: candidate.viewerUrl,
      }
      console.log(`  accepted ${candidate.name} (${candidate.uid})`)
      return { item, dimensions, source, attempts, status: 'accepted' }
    } catch (error) {
      attempts.push({ uid: candidate.uid, name: candidate.name, rejected: error.message })
      console.log(`  rejected ${candidate.name}: ${error.message}`)
      await sleep(isRateLimitError(error) ? CANDIDATE_DELAY_MS * 3 : CANDIDATE_DELAY_MS)
    }
  }
  console.warn(`  fallback to existing catalog asset for ${item.id}`)
  return {
    item,
    dimensions: item.previous.dimensions,
    source: null,
    attempts,
    status: 'fallback',
  }
}

async function attributionSourceForItem(itemId) {
  const attribution = await parseAttribution(itemId)
  if (!attribution) return null
  return {
    uid: attribution.uid,
    name: attribution.name,
    author: attribution.author,
    license: attribution.license,
    url: attribution.url,
  }
}

async function buildRewriteResults(allManaged, results, io) {
  const resultById = new Map(results.map((result) => [result.item.id, result]))
  const rewriteResults = []
  for (const item of allManaged) {
    const prepared = resultById.get(item.id)
    if (prepared) {
      rewriteResults.push(prepared)
      continue
    }
    const hasLocalModel = existsSync(path.join(PUBLIC_ITEMS_DIR, item.id, 'model.glb'))
    if (hasLocalModel) {
      const dimensions = (await measureLocalDimensions(item.id, io)) ?? item.targetDimensions
      await ensureFloorPlan(item.id, dimensions)
      const sourceInfo = await attributionSourceForItem(item.id)
      rewriteResults.push({
        item,
        dimensions,
        source: sourceInfo ?? { synthetic: true },
        status: sourceInfo ? 'accepted' : 'local',
      })
      continue
    }
    rewriteResults.push({
      item,
      dimensions: item.previous?.dimensions ?? item.targetDimensions,
      source: null,
      status: 'fallback',
    })
  }
  return rewriteResults
}

function rewriteCatalog(source, rewriteResults, allManaged) {
  const parsed = extractCatalogArray(source)
  const objectSources = splitTopLevelObjects(parsed.arraySource)
  const objects = objectSources.map((objectSource) => ({
    source: objectSource,
    item: evalCatalogObject(objectSource),
  }))
  const managedIds = new Set(allManaged.map((item) => item.id))
  const resultById = new Map(rewriteResults.map((result) => [result.item.id, result]))
  const entries = objects.map((object) => {
    if (!managedIds.has(object.item.id)) {
      return (
        object.source
          .split('\n')
          .map((line) => `  ${line.trimEnd()}`)
          .join('\n') + ','
      )
    }
    const result = resultById.get(object.item.id)
    if (!result) {
      return (
        object.source
          .split('\n')
          .map((line) => `  ${line.trimEnd()}`)
          .join('\n') + ','
      )
    }
    return catalogEntry(result.item, result.dimensions, result.source)
  })
  const existingIds = new Set(objects.map((object) => object.item.id))
  for (const result of rewriteResults) {
    if (!existingIds.has(result.item.id)) {
      entries.push(catalogEntry(result.item, result.dimensions, result.source))
    }
  }
  return `${parsed.before}\n${entries.join('\n')}\n${parsed.after}`
}

async function parseAttribution(itemId) {
  const attributionPath = path.join(PUBLIC_ITEMS_DIR, itemId, 'ATTRIBUTION.md')
  if (!(await pathExists(attributionPath))) return null
  const markdown = await readFile(attributionPath, 'utf8')
  const uid = markdown.match(/Sketchfab UID:\s*([a-f0-9]+)/i)?.[1]
  if (!uid) return null
  const name = markdown.match(/Source:\s*\[([^\]]+)\]/)?.[1] ?? itemId
  const author = markdown.match(/Author:\s*(.+)/)?.[1]?.trim() ?? 'Unknown'
  const license = markdown.match(/License:\s*(.+)/)?.[1]?.trim() ?? 'Unknown'
  const url = markdown.match(/\]\((https:\/\/sketchfab\.com[^)]+)\)/)?.[1]
  return { uid, name, author, license, url }
}

async function measureLocalDimensions(itemId, io) {
  const modelPath = path.join(PUBLIC_ITEMS_DIR, itemId, 'model.glb')
  if (!existsSync(modelPath)) return null
  try {
    const document = await io.read(modelPath)
    const scene = document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0]
    if (!scene) return null
    const bounds = getBounds(scene)
    return [
      bounds.max[0] - bounds.min[0],
      bounds.max[1] - bounds.min[1],
      bounds.max[2] - bounds.min[2],
    ]
  } catch (error) {
    console.warn(`  could not measure ${itemId}: ${error.message}`)
    return null
  }
}

async function rewriteCatalogFile(source, catalogItems, results, io, allManagedOverride = null) {
  const allManaged = allManagedOverride ?? allManagedCatalogItems(catalogItems)
  const rewriteResults = await buildRewriteResults(allManaged, results, io)
  await writeFile(CATALOG_PATH, rewriteCatalog(source, rewriteResults, allManaged))
  return rewriteResults
}

async function syncCatalogFromLocalFiles(source, catalogItems, io) {
  const allManaged = allManagedCatalogItems(catalogItems)
  const results = []
  for (const item of allManaged) {
    const hasLocalModel = existsSync(path.join(PUBLIC_ITEMS_DIR, item.id, 'model.glb'))
    const dimensions = hasLocalModel
      ? ((await measureLocalDimensions(item.id, io)) ?? item.targetDimensions)
      : item.targetDimensions
    if (hasLocalModel) await ensureFloorPlan(item.id, dimensions)
    const sourceInfo = hasLocalModel ? await attributionSourceForItem(item.id) : null
    results.push({
      item,
      dimensions,
      source: sourceInfo ?? (hasLocalModel ? { synthetic: true } : null),
      status: sourceInfo ? 'accepted' : hasLocalModel ? 'local' : 'fallback',
    })
  }
  await rewriteCatalogFile(source, catalogItems, results, io)
  console.log(`Synced catalog for ${results.filter((result) => result.source && !result.source.synthetic).length} local Sketchfab assets.`)
}

async function rescaleFromAttributionDirs(source, manifest, catalogItems, token, io) {
  let existing = []
  if (await pathExists(RUN_LOG)) {
    existing = JSON.parse(await readFile(RUN_LOG, 'utf8'))
  }
  const existingById = new Map(existing.map((entry) => [entry.item?.id, entry]))
  const results = []
  for (const item of manifest) {
    if (ONLY_IDS.size > 0 && !ONLY_IDS.has(item.id)) {
      const preserved = existingById.get(item.id)
      if (preserved) results.push(preserved)
      continue
    }
    const attribution = await parseAttribution(item.id)
    if (!attribution) {
      results.push({
        item,
        dimensions: item.previous.dimensions,
        source: null,
        attempts: [],
        status: 'fallback',
      })
      continue
    }
    console.log(`\nRescaling ${item.id} (${attribution.uid})`)
    try {
      const source = {
        uid: attribution.uid,
        name: attribution.name,
        author: attribution.author,
        license: attribution.license,
        url: attribution.url,
      }
      const dimensions =
        RESCALE_LOCAL && (await pathExists(path.join(PUBLIC_ITEMS_DIR, item.id, 'model.glb')))
          ? await processExistingLocalModel(item, io, source)
          : await processCandidate(
              item,
              {
                uid: attribution.uid,
                name: attribution.name,
                viewerUrl: attribution.url,
                license: { label: attribution.license },
                user: { displayName: attribution.author },
              },
              token,
              io,
            )
      results.push({
        item,
        dimensions,
        source: {
          uid: attribution.uid,
          name: attribution.name,
          author: attribution.author,
          license: attribution.license,
          url: attribution.url,
        },
        attempts: [],
        status: 'accepted',
      })
      console.log(`  rescale ok -> ${formatTuple(dimensions)}`)
    } catch (error) {
      console.warn(`  rescale failed: ${error.message}`)
      results.push({
        item,
        dimensions: item.previous.dimensions,
        source: {
          uid: attribution.uid,
          name: attribution.name,
          author: attribution.author,
          license: attribution.license,
          url: attribution.url,
        },
        attempts: [{ rejected: error.message }],
        status: 'accepted',
      })
    }
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  await rewriteCatalogFile(source, catalogItems, results, io)
  await writeFile(RUN_LOG, `${JSON.stringify(results, null, 2)}\n`)
  const accepted = results.filter((result) => result.status === 'accepted').length
  console.log(`\nRescaled ${accepted} local Sketchfab assets from attribution files.`)
}

async function fetchModelByUid(uid, token) {
  const json = await fetchJson(`https://api.sketchfab.com/v3/models/${uid}`, token)
  return {
    ...json,
    uid,
    viewerUrl: json.viewerUrl ?? `https://sketchfab.com/3d-models/${uid}`,
  }
}

function extractUidFromUrl(url) {
  const trimmed = String(url).trim()
  const match =
    trimmed.match(/sketchfab\.com\/(?:3d-models|models)\/[^/?#]*-([a-f0-9]{32})/i) ??
    trimmed.match(/sketchfab\.com\/(?:3d-models|models)\/([a-f0-9]{32})/i)
  if (match) return match[1]
  if (/^[a-f0-9]{32}$/i.test(trimmed)) return trimmed
  throw new Error(`Could not extract Sketchfab UID from ${url}`)
}

function slugifyCatalogId(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}

function uniqueSketchfabId(name, uid, takenIds) {
  const base = slugifyCatalogId(name) || 'sketchfab-item'
  const suffix = uid.slice(0, 8)
  let candidate = `${base}-${suffix}`
  if (!takenIds.has(candidate)) return candidate
  for (let i = 2; i < 100; i++) {
    candidate = `${base}-${suffix}-${i}`
    if (!takenIds.has(candidate)) return candidate
  }
  return `${base}-${uid}`
}

function inferTagsForNewItem(name, category) {
  const words = name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 2 && !['the', 'and', 'with', 'for', 'model', 'pbr'].includes(word))
  return unique([category, ...words.slice(0, 6), 'sketchfab', 'modern', 'floor'])
}

function parseManualUrlLine(line, lineNo) {
  const raw = line.trim()
  if (!raw || raw.startsWith('#')) return null

  if (raw.startsWith('+')) {
    const parts = raw
      .slice(1)
      .trim()
      .split('|')
      .map((part) => part.trim())
    const url = parts.at(-1)
    if (!url?.includes('sketchfab.com')) {
      throw new Error(`Line ${lineNo}: expected Sketchfab URL as last segment`)
    }
    const category = (parts[0] ?? 'furniture').toLowerCase()
    const name = parts.length >= 3 ? parts[1] : undefined
    return { raw, catalogId: null, category, name, url, isNew: true }
  }

  const labeled = raw.match(/^([a-z0-9-]+)\s*[:|]\s*(https?:\/\/.+)$/i)
  if (labeled) {
    return { raw, catalogId: labeled[1], url: labeled[2].trim(), isNew: false }
  }

  if (raw.startsWith('http')) {
    return { raw, catalogId: null, url: raw, category: 'furniture', isNew: true }
  }

  throw new Error(`Line ${lineNo}: could not parse manual URL entry`)
}

async function readManualUrlEntries() {
  if (!(await pathExists(MANUAL_URLS_FILE))) {
    throw new Error(`Missing manual URL file: ${MANUAL_URLS_FILE}`)
  }
  const text = await readFile(MANUAL_URLS_FILE, 'utf8')
  return text
    .split(/\r?\n/)
    .map((line, index) => parseManualUrlLine(line, index + 1))
    .filter(Boolean)
}

async function prepareManualEntry(entry, catalogItems, token, io) {
  const uid = extractUidFromUrl(entry.url)
  console.log(`\nManual import ${entry.catalogId ?? 'NEW'}: ${entry.url}`)
  const modelJson = await fetchModelByUid(uid, token)
  const license = modelJson.license?.label
  if (!modelJson.isDownloadable) throw new Error('model is not downloadable')
  if (!PERMISSIVE_LICENSES.has(license)) throw new Error(`unsupported license ${license ?? 'unknown'}`)

  const catalogById = new Map(catalogItems.map((item) => [item.id, item]))
  const takenIds = new Set(catalogItems.map((item) => item.id))
  const candidate = {
    uid,
    name: modelJson.name,
    description: modelJson.description,
    tags: modelJson.tags,
    user: modelJson.user,
    license: modelJson.license,
    viewerUrl: modelJson.viewerUrl ?? entry.url,
  }

  let item
  if (entry.catalogId && catalogById.has(entry.catalogId)) {
    item = manifestItemFromCatalog(catalogById.get(entry.catalogId))
  } else {
    const category = VALID_CATALOG_CATEGORIES.has(entry.category) ? entry.category : 'furniture'
    const name = entry.name ?? modelJson.name?.trim() ?? `Item ${uid.slice(0, 8)}`
    const id = entry.catalogId ?? uniqueSketchfabId(name, uid, takenIds)
    item = {
      id,
      name,
      category,
      tags: inferTagsForNewItem(name, category),
      targetDimensions: [1, 1, 1],
      preserveNativeScale: true,
      scaleMode: 'fit-box',
      preserve: {},
      previous: { id, name, category, dimensions: [1, 1, 1], tags: [] },
    }
  }

  const dimensions = await processCandidate(item, candidate, token, io)
  return {
    item,
    dimensions,
    source: {
      uid,
      name: modelJson.name,
      author: modelJson.user?.displayName ?? modelJson.user?.username ?? 'Unknown',
      license,
      url: candidate.viewerUrl,
    },
    status: 'accepted',
  }
}

async function runManualImport(source, catalogItems, token, io) {
  const entries = await readManualUrlEntries()
  console.log(`Manual import: ${entries.length} URL(s) from ${MANUAL_URLS_FILE}`)
  const results = []
  const newManaged = []
  const catalogIds = new Set(catalogItems.map((item) => item.id))

  for (const entry of entries) {
    try {
      const result = await prepareManualEntry(entry, catalogItems, token, io)
      results.push(result)
      if (!catalogIds.has(result.item.id)) {
        newManaged.push(result.item)
        catalogIds.add(result.item.id)
      }
      console.log(`  ok ${result.item.id} -> ${formatTuple(result.dimensions)}`)
    } catch (error) {
      console.warn(`  failed (${entry.raw}): ${error.message}`)
    }
    await sleep(ITEM_DELAY_MS)
  }

  const accepted = results.filter((result) => result.status === 'accepted')
  const allManaged = [...allManagedCatalogItems(catalogItems), ...newManaged]
  await rewriteCatalogFile(source, catalogItems, accepted, io, allManaged)
  await writeFile(RUN_LOG, `${JSON.stringify(results, null, 2)}\n`)
  console.log(`\nManual import complete: ${accepted.length}/${entries.length} accepted, ${newManaged.length} new catalog item(s).`)
}

async function rescaleAcceptedFromRunLog(source, manifest, catalogItems, token, io) {
  if (!(await pathExists(RUN_LOG))) {
    throw new Error(`Missing ${RUN_LOG}. Run the full importer first.`)
  }
  const previous = JSON.parse(await readFile(RUN_LOG, 'utf8'))
  const manifestById = new Map(manifest.map((item) => [item.id, item]))
  const results = []
  for (const entry of previous) {
    const manifestItem = manifestById.get(entry.item?.id)
    if (!manifestItem || entry.status !== 'accepted' || !entry.source?.uid) {
      results.push(entry)
      continue
    }
    console.log(`\nRescaling ${manifestItem.id} (${entry.source.uid})`)
    try {
      const candidate = {
        uid: entry.source.uid,
        name: entry.source.name,
        viewerUrl: entry.source.url,
        license: { label: entry.source.license },
        user: { displayName: entry.source.author },
      }
      const dimensions = await processCandidate(manifestItem, candidate, token, io)
      results.push({
        item: manifestItem,
        dimensions,
        source: entry.source,
        attempts: entry.attempts ?? [],
        status: 'accepted',
      })
      console.log(`  rescale ok -> ${formatTuple(dimensions)}`)
    } catch (error) {
      console.warn(`  rescale failed: ${error.message}`)
      results.push(entry)
    }
  }
  await rewriteCatalogFile(source, catalogItems, results, io)
  await writeFile(RUN_LOG, `${JSON.stringify(results, null, 2)}\n`)
  const rescaleCount = results.filter((result) => result.status === 'accepted').length
  console.log(`\nRescaled ${rescaleCount} local Sketchfab assets.`)
}

async function main() {
  await ensureDir(TEMP_DIR)
  const rescaleOnly = process.env.SKETCHFAB_RESCALE_ONLY === '1'
  const rescaleAttribution = process.env.SKETCHFAB_RESCALE_ATTRIBUTION === '1'
  const syncCatalog = process.env.SKETCHFAB_SYNC_CATALOG === '1'
  if (!rescaleOnly && !rescaleAttribution && !syncCatalog && ONLY_IDS.size === 0) {
    await rm(CATALOG_OUTPUT, { force: true })
    await rm(RUN_LOG, { force: true })
  }
  const source = await readFile(CATALOG_PATH, 'utf8')
  const parsed = extractCatalogArray(source)
  const items = splitTopLevelObjects(parsed.arraySource).map(evalCatalogObject)
  const manifestForRescale = allManagedCatalogItems(items).filter(
    (item) => ONLY_IDS.size === 0 || ONLY_IDS.has(item.id),
  )
  const manifest = catalogManifest(items)
  const token = await loadEnvToken()

  await MeshoptEncoder.ready
  await MeshoptDecoder.ready
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  })

  if (syncCatalog) {
    await syncCatalogFromLocalFiles(source, items, io)
    return
  }

  if (process.env.SKETCHFAB_MANUAL === '1') {
    await runManualImport(source, items, token, io)
    return
  }

  if (rescaleAttribution) {
    await rescaleFromAttributionDirs(source, manifestForRescale, items, token, io)
    return
  }

  if (rescaleOnly) {
    await rescaleAcceptedFromRunLog(source, manifestForRescale, items, token, io)
    return
  }

  console.log(
    `Importing ${manifest.length} catalog items across ${[...TARGET_CATEGORIES].join(', ')} (${allManagedCatalogItems(items).length} managed total).`,
  )
  console.log(
    `Rate limits: ${API_MIN_INTERVAL_MS}ms between API calls, ${ITEM_DELAY_MS}ms between items, ${API_MAX_RETRIES} retries with ${API_429_BASE_DELAY_MS}ms base 429 backoff.`,
  )

  const results = []
  if (ONLY_IDS.size > 0 && (await pathExists(RUN_LOG))) {
    const existing = JSON.parse(await readFile(RUN_LOG, 'utf8'))
    for (const entry of existing) {
      const entryId = entry.item?.id
      if (entryId && !ONLY_IDS.has(entryId)) {
        results.push(entry)
      }
    }
  }
  for (const item of manifest) {
    results.push(await prepareItem(item, token, io))
    await sleep(ITEM_DELAY_MS)
  }

  const entries = results
    .filter((result) => result.status === 'accepted')
    .map((result) => catalogEntry(result.item, result.dimensions, result.source))
    .join('\n')
  await writeFile(CATALOG_OUTPUT, `${entries}\n`)
  await rewriteCatalogFile(source, items, results, io)
  await writeFile(RUN_LOG, `${JSON.stringify(results, null, 2)}\n`)

  const accepted = results.filter((result) => result.status === 'accepted').length
  const fallback = results.filter((result) => result.status === 'fallback').length
  console.log(`\nPrepared ${accepted} Sketchfab assets; ${fallback} fallbacks.`)
  console.log(`Wrote catalog entries to ${CATALOG_OUTPUT}`)
  console.log(`Wrote run log to ${RUN_LOG}`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
