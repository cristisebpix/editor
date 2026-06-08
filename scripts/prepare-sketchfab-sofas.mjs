import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { center, getBounds, meshopt, prune, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..')
const REPO_ROOT = path.resolve(WORKSPACE_ROOT, '..', '..')
const PUBLIC_ITEMS_DIR = path.join(WORKSPACE_ROOT, 'apps', 'editor', 'public', 'items')
const TEMP_DIR = path.join(WORKSPACE_ROOT, '.tmp', 'sketchfab-sofas')
const CATALOG_OUTPUT = path.join(TEMP_DIR, 'catalog-entries.ts')

const NEUTRAL_GREY = [0.82, 0.81, 0.78, 1]
const TARGET_WIDTH_METERS = 2.1
const LOCAL_ASSET_BASE_URL = 'http://localhost:3002'

const SOFAS = [
  {
    id: 'sketchfab-couch-victorberdugo1',
    name: 'Modern Couch',
    uid: '20865e74c69a4a77b0fa81bc8d852906',
    author: 'victorberdugo1',
    url: 'https://sketchfab.com/3d-models/couch-20865e74c69a4a77b0fa81bc8d852906',
    title: 'Couch',
    tags: ['modern', 'cushion', 'sofa', 'leather', 'armchair', 'sectional', 'living'],
  },
  {
    id: 'sketchfab-couch-sofa-pixion',
    name: 'Couch Sofa',
    uid: '5cc2943b927e4d9a9eef2714797de007',
    author: 'Pixion',
    url: 'https://sketchfab.com/3d-models/couch-sofa-5cc2943b927e4d9a9eef2714797de007',
    title: 'Couch Sofa',
    tags: ['modern', 'sofa', 'couch', 'cushions'],
  },
  {
    id: 'sketchfab-basic-couch-shivansh-singh',
    name: 'Basic Couch',
    uid: 'daa2068b09c348ec84ceee7d33fac3cc',
    author: 'Shivansh Singh',
    url: 'https://sketchfab.com/3d-models/couch-daa2068b09c348ec84ceee7d33fac3cc',
    title: 'Couch',
    tags: ['sofa', 'couch', 'basic'],
  },
  {
    id: 'sketchfab-pbr-couch-donnichols',
    name: 'PBR Couch',
    uid: 'c3787995a9954e1c937dd7bef5c189ad',
    author: 'donnichols',
    url: 'https://sketchfab.com/3d-models/couch-pbr-free-c3787995a9954e1c937dd7bef5c189ad',
    title: 'Couch PBR Free',
    tags: ['office', 'sofa', 'couch', 'household', 'loveseat', 'livingroom'],
  },
  {
    id: 'sketchfab-leather-couch-bretzel44',
    name: 'Leather Couch',
    uid: '7778ddf3af584561800f2e26b1595eba',
    author: 'bretzel44',
    url: 'https://sketchfab.com/3d-models/leather-couch-7778ddf3af584561800f2e26b1595eba',
    title: 'Leather couch',
    tags: ['sofa', 'leather', 'couch', 'leather-sofa'],
  },
  {
    id: 'sketchfab-home-couch-archviz',
    name: 'Home Couch',
    uid: '1c5601b5cd7444be9fbf2f4eb2878b0d',
    author: 'ArchViz',
    url: 'https://sketchfab.com/3d-models/couch-1c5601b5cd7444be9fbf2f4eb2878b0d',
    title: 'Couch',
    tags: ['couch', 'furniture', 'design', 'home', 'gameready'],
  },
  {
    id: 'sketchfab-sofa-couch-jimbogies',
    name: 'Sofa Couch',
    uid: '1485031bb7904bed9590234137a58539',
    author: 'jimbogies',
    url: 'https://sketchfab.com/3d-models/sofa-couch-1485031bb7904bed9590234137a58539',
    title: 'Sofa Couch',
    tags: ['sofa', 'couch', 'grey', 'gray', 'pillow', 'blanket', 'fabric', 'loveseat', 'livingroom'],
  },
  {
    id: 'sketchfab-grey-couch-andrei-alexandrescu',
    name: 'Grey Couch',
    uid: '62500f2d023c45069a70f09c64c87087',
    author: 'Andrei Alexandrescu',
    url: 'https://sketchfab.com/3d-models/couch-62500f2d023c45069a70f09c64c87087',
    title: 'Couch',
    tags: ['couch', 'furniture', '3dscanning', 'pillows', 'photogrammetry'],
  },
]

async function loadEnvToken() {
  const env = await readFile(path.join(REPO_ROOT, '.env'), 'utf8')
  const match = env.match(/^SKETCHFAB_API_TOKEN=(.+)$/m)
  if (!match?.[1]) {
    throw new Error('SKETCHFAB_API_TOKEN is missing from root .env')
  }
  return match[1].trim()
}

async function fetchJson(url, token) {
  const response = await fetch(url, {
    headers: { Authorization: `Token ${token}` },
  })
  if (!response.ok) {
    throw new Error(`Sketchfab API failed ${response.status}: ${await response.text()}`)
  }
  return response.json()
}

async function downloadFile(url, outputPath) {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Download failed ${response.status}: ${url}`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  await writeFile(outputPath, buffer)
}

async function ensureDir(dir) {
  try {
    await mkdir(dir, { recursive: true })
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
  }
}

function normalizeMaterials(document) {
  const root = document.getRoot()
  const originalMaterials = root.listMaterials()
  const neutral = document
    .createMaterial('Pascal Neutral Grey')
    .setBaseColorFactor(NEUTRAL_GREY)
    .setRoughnessFactor(0.88)
    .setMetallicFactor(0)

  for (const material of originalMaterials) {
    material.dispose()
  }

  for (const mesh of root.listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      primitive.setMaterial(neutral)
    }
  }
}

function scaleRootNodes(scene, factor) {
  for (const child of scene.listChildren()) {
    const scale = child.getScale()
    child.setScale([scale[0] * factor, scale[1] * factor, scale[2] * factor])
  }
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
  <line x1="${(x + 44).toFixed(1)}" y1="${(y + rectH / 2).toFixed(1)}" x2="${(x + rectW - 44).toFixed(1)}" y2="${(y + rectH / 2).toFixed(1)}" stroke="#aaa69f" stroke-width="16" stroke-linecap="round"/>
</svg>`
}

function formatTuple(values) {
  return `[${values.map((value) => Number(value.toFixed(3))).join(', ')}]`
}

function catalogEntry(asset, dimensions) {
  const baseTags = [
    'floor',
    'furniture',
    'living',
    'living room',
    'sofa',
    'couch',
    'seating',
    'lounge',
    'loveseat',
    'neutral',
    'grey',
    'gray',
    'sketchfab',
  ]
  const tags = Array.from(new Set([...baseTags, ...asset.tags.map((tag) => tag.toLowerCase())]))
  return `  {
    id: '${asset.id}',
    category: 'furniture',
    name: '${asset.name}',
    tags: ${JSON.stringify(tags)},
    thumbnail: '${LOCAL_ASSET_BASE_URL}/items/${asset.id}/thumbnail.png',
    src: '${LOCAL_ASSET_BASE_URL}/items/${asset.id}/model.glb',
    floorPlanUrl: '${LOCAL_ASSET_BASE_URL}/items/${asset.id}/floor-plan.svg',
    dimensions: ${formatTuple(dimensions)},
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  },`
}

async function prepareSofa(asset, token, io) {
  console.log(`Preparing ${asset.id}`)
  const itemDir = path.join(PUBLIC_ITEMS_DIR, asset.id)
  const rawPath = path.join(TEMP_DIR, `${asset.id}.raw.glb`)
  const modelPath = path.join(itemDir, 'model.glb')

  await ensureDir(itemDir)

  const download = await fetchJson(`https://api.sketchfab.com/v3/models/${asset.uid}/download`, token)
  if (!download.glb?.url) {
    throw new Error(`No GLB download available for ${asset.id}`)
  }

  await downloadFile(download.glb.url, rawPath)

  const document = await io.read(rawPath)
  normalizeMaterials(document)
  await document.transform(prune(), center({ pivot: 'below' }))

  const scene = document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0]
  if (!scene) {
    throw new Error(`No scene found in ${asset.id}`)
  }

  const beforeScale = getBounds(scene)
  const width = beforeScale.max[0] - beforeScale.min[0]
  const factor = width > 0 ? TARGET_WIDTH_METERS / width : 1
  scaleRootNodes(scene, factor)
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

  await io.write(modelPath, document)
  await writeFile(path.join(itemDir, 'floor-plan.svg'), createFloorPlanSvg(dimensions[0], dimensions[2]))
  await writeFile(
    path.join(itemDir, 'ATTRIBUTION.md'),
    `# ${asset.name}

- Source: [${asset.title}](${asset.url}) on Sketchfab
- Author: ${asset.author}
- License: CC Attribution
- Local changes: centered floor origin, scaled to ${TARGET_WIDTH_METERS}m width, neutral grey material pass, Meshopt-compressed geometry.
`,
  )

  return { asset, dimensions }
}

async function main() {
  await ensureDir(TEMP_DIR)
  await rm(CATALOG_OUTPUT, { force: true })

  const token = await loadEnvToken()
  await MeshoptEncoder.ready
  await MeshoptDecoder.ready
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
    })
  const prepared = []

  for (const asset of SOFAS) {
    prepared.push(await prepareSofa(asset, token, io))
  }

  const entries = prepared.map(({ asset, dimensions }) => catalogEntry(asset, dimensions)).join('\n')
  await writeFile(CATALOG_OUTPUT, `${entries}\n`)

  console.log(`Wrote catalog entries to ${CATALOG_OUTPUT}`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
