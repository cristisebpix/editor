import { spawn } from 'node:child_process'
import { mkdir, writeFile, readdir } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { THUMBNAIL_FILENAME } from './lib/catalog-glb-pipeline.mjs'

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..')
const EDITOR_APP_ROOT = path.join(WORKSPACE_ROOT, 'apps', 'editor')
const ITEMS_DIR = path.join(WORKSPACE_ROOT, 'apps', 'editor', 'public', 'items')
const TEMP_DIR = path.join(WORKSPACE_ROOT, '.tmp', 'thumbnail-renderer')
const HTML_PATH = path.join(TEMP_DIR, 'render-thumbnail.html')
const STATIC_PORT = 9231
const CDP_PORT = 9229
const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
]

const THUMBNAIL_QUALITY = Number(process.env.THUMBNAIL_QUALITY ?? 78)

const ITEM_IDS = process.argv.slice(2).length
  ? process.argv.slice(2)
  : []

function fileUrl(filePath) {
  return `file:///${filePath.replace(/\\/g, '/')}`
}

function publicUrl(filePath) {
  return `http://127.0.0.1:${STATIC_PORT}/${filePath.replace(/\\/g, '/')}`
}

async function pathExists(filePath) {
  try {
    await import('node:fs/promises').then(({ access }) => access(filePath))
    return true
  } catch {
    return false
  }
}

async function findChrome() {
  for (const chromePath of CHROME_PATHS) {
    if (await pathExists(chromePath)) return chromePath
  }
  throw new Error('Chrome or Edge was not found in the standard Windows install paths.')
}

async function writeRendererHtml() {
  await mkdir(TEMP_DIR, { recursive: true })
  await writeFile(
    HTML_PATH,
    `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body {
        width: 512px;
        height: 512px;
        margin: 0;
        overflow: hidden;
        background: #f3f2f0;
      }
      canvas {
        display: block;
      }
    </style>
    <script type="importmap">
      {
        "imports": {
          "three": "${publicUrl(path.relative(WORKSPACE_ROOT, path.join(EDITOR_APP_ROOT, 'node_modules', 'three', 'build', 'three.module.js')))}",
          "three/addons/": "${publicUrl(path.relative(WORKSPACE_ROOT, path.join(EDITOR_APP_ROOT, 'node_modules', 'three', 'examples', 'jsm')))}/",
          "meshoptimizer": "${publicUrl(path.relative(WORKSPACE_ROOT, path.join(WORKSPACE_ROOT, 'node_modules', 'meshoptimizer', 'meshopt_decoder.mjs')))}"
        }
      }
    </script>
  </head>
  <body>
    <script type="module">
      import * as THREE from 'three'
      import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
      import { MeshoptDecoder } from 'meshoptimizer'

      const params = new URLSearchParams(location.search)
      const modelUrl = params.get('model')
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
      renderer.setPixelRatio(2)
      renderer.setSize(512, 512)
      renderer.setClearColor(0xf3f2f0, 1)
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFSoftShadowMap
      document.body.appendChild(renderer.domElement)

      const scene = new THREE.Scene()
      scene.background = new THREE.Color(0xf3f2f0)
      scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d2c8, 1.8))
      const key = new THREE.DirectionalLight(0xffffff, 2.8)
      key.position.set(4, 5, 6)
      scene.add(key)
      const fill = new THREE.DirectionalLight(0xffffff, 1.2)
      fill.position.set(-5, 3, -4)
      scene.add(fill)
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(20, 20),
        new THREE.ShadowMaterial({ color: 0xc9c6bf, opacity: 0.18 })
      )
      floor.rotation.x = -Math.PI / 2
      floor.position.y = -0.01
      floor.receiveShadow = true
      scene.add(floor)

      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100)
      const loader = new GLTFLoader()
      loader.setMeshoptDecoder(MeshoptDecoder)

      function frameObject(object) {
        const box = new THREE.Box3().setFromObject(object)
        const size = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        object.position.sub(center)
        object.position.y += size.y / 2

        const radius = Math.max(size.x, size.y, size.z) * 0.5
        const distance = Math.max(radius * 4.2, 3)
        camera.position.set(distance * 0.85, distance * 0.55, distance)
        camera.lookAt(0, size.y * 0.36, 0)

        const framedBox = new THREE.Box3().setFromObject(object)
        const framedSize = framedBox.getSize(new THREE.Vector3())
        const maxDim = Math.max(framedSize.x, framedSize.y, framedSize.z)
        const viewSize = Math.max(maxDim * 1.45, 1)
        camera.left = -viewSize / 2
        camera.right = viewSize / 2
        camera.top = viewSize / 2
        camera.bottom = -viewSize / 2
        camera.near = 0.01
        camera.far = distance * 4
        camera.updateProjectionMatrix()
      }

      try {
        const gltf = await loader.loadAsync(modelUrl)
        const object = gltf.scene
        object.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true
            child.receiveShadow = true
          }
        })
        scene.add(object)
        frameObject(object)
        renderer.render(scene, camera)
        await new Promise((resolve) => requestAnimationFrame(resolve))
        renderer.render(scene, camera)
        document.title = 'ready'
      } catch (error) {
        document.body.dataset.error = error?.stack || String(error)
        document.title = 'error'
      }
    </script>
  </body>
</html>
`,
  )
}

async function getJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
  return response.json()
}

async function startStaticServer() {
  const server = createServer(async (request, response) => {
    const requestUrl = new URL(request.url ?? '/', `http://127.0.0.1:${STATIC_PORT}`)
    const relativePath = decodeURIComponent(requestUrl.pathname.slice(1))
    if (relativePath === 'favicon.ico') {
      response.writeHead(204)
      response.end()
      return
    }
    const filePath = path.resolve(WORKSPACE_ROOT, relativePath)
    if (!filePath.startsWith(WORKSPACE_ROOT)) {
      response.writeHead(403)
      response.end('Forbidden')
      return
    }

    const ext = path.extname(filePath).toLowerCase()
    try {
      const fileStat = await stat(filePath)
      if (!fileStat.isFile()) {
        console.warn(`thumbnail static 404: ${relativePath}`)
        response.writeHead(404)
        response.end('Not found')
        return
      }
    } catch {
      console.warn(`thumbnail static 404: ${relativePath}`)
      response.writeHead(404)
      response.end('Not found')
      return
    }

    const contentType =
      ext === '.js' || ext === '.mjs'
        ? 'text/javascript'
        : ext === '.html'
          ? 'text/html'
          : ext === '.glb'
            ? 'model/gltf-binary'
            : ext === '.webp'
              ? 'image/webp'
              : ext === '.png'
                ? 'image/png'
                : 'application/octet-stream'

    response.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Content-Type': contentType,
    })
    createReadStream(filePath).pipe(response)
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(STATIC_PORT, '127.0.0.1', resolve)
  })
  return server
}

async function cdp(method, params = {}, sessionId) {
  const id = ++cdp.nextId
  cdp.socket.send(JSON.stringify({ id, method, params, sessionId }))
  return new Promise((resolve, reject) => {
    cdp.pending.set(id, { resolve, reject })
  })
}
cdp.nextId = 0
cdp.pending = new Map()
cdp.socket = null
cdp.events = []

async function connectChrome(chromePath, port) {
  const userDataDir = path.join(TEMP_DIR, 'chrome-profile')
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--allow-file-access-from-files',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ])

  chrome.stderr.on('data', () => {})
  chrome.stdout.on('data', () => {})

  let websocketUrl
  for (let i = 0; i < 50; i++) {
    try {
      const version = await getJson(`http://127.0.0.1:${port}/json/version`)
      websocketUrl = version.webSocketDebuggerUrl
      break
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  if (!websocketUrl) throw new Error('Chrome DevTools endpoint did not start.')

  cdp.socket = new WebSocket(websocketUrl)
  cdp.socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id && cdp.pending.has(message.id)) {
      const pending = cdp.pending.get(message.id)
      cdp.pending.delete(message.id)
      if (message.error) pending.reject(new Error(message.error.message))
      else pending.resolve(message.result)
    } else if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params?.exceptionDetails
      cdp.events.push(
        details?.exception?.description ??
          details?.exception?.value ??
          details?.text ??
          JSON.stringify(message.params),
      )
    } else if (message.method === 'Runtime.consoleAPICalled') {
      cdp.events.push(
        (message.params?.args ?? [])
          .map((arg) => arg.value ?? arg.description ?? arg.type)
          .join(' '),
      )
    } else if (message.method === 'Log.entryAdded') {
      cdp.events.push(message.params?.entry?.text ?? JSON.stringify(message.params))
    }
  })
  await new Promise((resolve, reject) => {
    cdp.socket.addEventListener('open', resolve, { once: true })
    cdp.socket.addEventListener('error', reject, { once: true })
  })

  return chrome
}

async function waitForReady(sessionId) {
  let lastState = 'unknown'
  for (let i = 0; i < 100; i++) {
    const { result } = await cdp('Runtime.evaluate', { expression: 'document.title', returnByValue: true }, sessionId)
    lastState = String(result.value)
    if (result.value === 'ready') return
    if (result.value === 'error') {
      const error = await cdp(
        'Runtime.evaluate',
        { expression: 'document.body.dataset.error', returnByValue: true },
        sessionId,
      )
      throw new Error(error.result.value || 'Thumbnail renderer failed.')
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  const debug = await cdp(
    'Runtime.evaluate',
    {
      expression: `JSON.stringify({
        title: document.title,
        readyState: document.readyState,
        error: document.body?.dataset?.error || null,
        text: document.body?.innerText || null,
        scripts: [...document.scripts].map((script) => script.type || 'classic')
      })`,
      returnByValue: true,
    },
    sessionId,
  )
  throw new Error(
    `Timed out waiting for thumbnail render. Last title: ${lastState}. ${debug.result.value}. Events: ${cdp.events.join(' | ')}`,
  )
}

async function renderThumbnail(itemId) {
  const modelPath = path.join(ITEMS_DIR, itemId, 'model.glb')
  const outputPath = path.join(ITEMS_DIR, itemId, THUMBNAIL_FILENAME)
  const legacyPng = path.join(ITEMS_DIR, itemId, 'thumbnail.png')
  const rendererPath = path.relative(WORKSPACE_ROOT, HTML_PATH)
  const modelPublicPath = path.relative(WORKSPACE_ROOT, modelPath)
  const target = await cdp('Target.createTarget', {
    url: 'about:blank',
  })
  const { sessionId } = await cdp('Target.attachToTarget', { targetId: target.targetId, flatten: true })
  await cdp('Page.enable', {}, sessionId)
  await cdp('Runtime.enable', {}, sessionId)
  await cdp('Log.enable', {}, sessionId)
  await cdp(
    'Emulation.setDeviceMetricsOverride',
    {
      width: 512,
      height: 512,
      deviceScaleFactor: 1,
      mobile: false,
    },
    sessionId,
  )
  await cdp(
    'Page.navigate',
    {
      url: `${publicUrl(rendererPath)}?model=${encodeURIComponent(publicUrl(modelPublicPath))}`,
    },
    sessionId,
  )
  await waitForReady(sessionId)
  const screenshot = await cdp(
    'Page.captureScreenshot',
    {
      format: 'webp',
      quality: THUMBNAIL_QUALITY,
      fromSurface: true,
      captureBeyondViewport: false,
    },
    sessionId,
  )
  await writeFile(outputPath, Buffer.from(screenshot.data, 'base64'))
  try {
    const { unlink } = await import('node:fs/promises')
    await unlink(legacyPng)
  } catch {}
  await cdp('Target.closeTarget', { targetId: target.targetId })
  console.log(`Rendered ${outputPath}`)
}

async function main() {
  await writeRendererHtml()
  const staticServer = await startStaticServer()
  const chromePath = await findChrome()
  const chrome = await connectChrome(chromePath, 9229)
  const itemIds =
    ITEM_IDS.length > 0
      ? ITEM_IDS
      : (await readdir(ITEMS_DIR, { withFileTypes: true }))
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
  try {
    for (const itemId of itemIds) {
      try {
        await renderThumbnail(itemId)
      } catch (error) {
        console.warn(`Skipped ${itemId}: ${error.message}`)
      }
    }
  } finally {
    cdp.socket?.close()
    chrome.kill()
    staticServer.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
