/**
 * Deterministic floor-plan tracer (browser, no dependencies).
 *
 * Reads the raster pixels of an uploaded floor plan and vectorizes the actual
 * drawing — instead of asking an LLM to guess coordinates. This is the reliable
 * path to "perfectly replicate" the walls.
 *
 * Pipeline:
 *  1. Grayscale + Otsu threshold → binary wall mask (dark strokes = wall).
 *  2. Run-length "directionality" test → separate horizontal-wall and
 *     vertical-wall pixels (filters thin text / dimension ticks / furniture).
 *  3. Connected components → raw axis-aligned wall segments.
 *  4. Cluster collinear segments onto shared lines, merge noise gaps, and emit
 *     real gaps as OPENINGS (doors / windows).
 *  5. Flood-fill enclosed background regions → ROOMS (with the door gaps closed
 *     by a wall dilation so rooms stay enclosed).
 *
 * All coordinates are in the pixel space of the supplied ImageData; absolute
 * scale is irrelevant (the server normalises the footprint).
 */

export interface TracedWall {
  x1: number
  y1: number
  x2: number
  y2: number
  /** Pixel thickness of the source stroke (for exterior/interior heuristics). */
  thickness: number
}

export interface TracedOpening {
  /** Centre of the opening in pixels. */
  x: number
  y: number
  /** Gap width in pixels. */
  width: number
  orientation: 'horizontal' | 'vertical'
  /** True when the host wall sits on the building's outer boundary. */
  exterior: boolean
}

export interface TracedRoom {
  /** Closed rectangle polygon (inner wall faces) in pixels. */
  polygon: Array<[number, number]>
  centroid: [number, number]
  areaPx: number
}

export interface TracedFloorplan {
  width: number
  height: number
  walls: TracedWall[]
  openings: TracedOpening[]
  rooms: TracedRoom[]
}

export interface TraceOptions {
  /** Override the auto Otsu threshold (0–255). */
  threshold?: number
}

interface Segment {
  /** Position along the perpendicular axis (y for horizontal, x for vertical). */
  line: number
  /** Start along the parallel axis. */
  a: number
  /** End along the parallel axis. */
  b: number
  thickness: number
}

function otsuThreshold(gray: Uint8Array): number {
  const hist = new Array(256).fill(0)
  for (let i = 0; i < gray.length; i++) hist[gray[i]!]++
  const total = gray.length
  let sum = 0
  for (let t = 0; t < 256; t++) sum += t * hist[t]
  let sumB = 0
  let wB = 0
  let maxVar = -1
  let threshold = 127
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (wB === 0) continue
    const wF = total - wB
    if (wF === 0) break
    sumB += t * hist[t]
    const mB = sumB / wB
    const mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) * (mB - mF)
    if (between > maxVar) {
      maxVar = between
      threshold = t
    }
  }
  return threshold
}

/** Build a binary wall mask (1 = wall). Auto-inverts if walls are light-on-dark. */
function buildMask(data: ImageData, threshold?: number): Uint8Array {
  const { width, height, data: px } = data
  const n = width * height
  const gray = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const r = px[i * 4]!
    const g = px[i * 4 + 1]!
    const b = px[i * 4 + 2]!
    const a = px[i * 4 + 3]!
    // Transparent pixels read as background (white).
    const lum = a < 128 ? 255 : (r * 299 + g * 587 + b * 114) / 1000
    gray[i] = lum
  }
  const t = threshold ?? otsuThreshold(gray)
  const mask = new Uint8Array(n)
  let darkCount = 0
  for (let i = 0; i < n; i++) {
    if (gray[i]! < t) {
      mask[i] = 1
      darkCount++
    }
  }
  // If "dark" is the majority, the drawing is inverted → flip so walls = 1.
  if (darkCount > n / 2) {
    for (let i = 0; i < n; i++) mask[i] = mask[i] ? 0 : 1
  }
  return mask
}

/** Run length of consecutive mask pixels through each pixel, horizontally. */
function horizontalRuns(mask: Uint8Array, width: number, height: number): Int32Array {
  const run = new Int32Array(mask.length)
  for (let y = 0; y < height; y++) {
    let x = 0
    while (x < width) {
      const base = y * width
      if (!mask[base + x]) {
        x++
        continue
      }
      let end = x
      while (end < width && mask[base + end]) end++
      const len = end - x
      for (let k = x; k < end; k++) run[base + k] = len
      x = end
    }
  }
  return run
}

/** Run length of consecutive mask pixels through each pixel, vertically. */
function verticalRuns(mask: Uint8Array, width: number, height: number): Int32Array {
  const run = new Int32Array(mask.length)
  for (let x = 0; x < width; x++) {
    let y = 0
    while (y < height) {
      if (!mask[y * width + x]) {
        y++
        continue
      }
      let end = y
      while (end < height && mask[end * width + x]) end++
      const len = end - y
      for (let k = y; k < end; k++) run[k * width + x] = len
      y = end
    }
  }
  return run
}

/**
 * Extract axis-aligned segments from a directional wall mask via connected
 * components. `axis = 'h'` walks rows, `axis = 'v'` walks columns.
 */
function extractSegments(
  wall: Uint8Array,
  width: number,
  height: number,
  axis: 'h' | 'v',
  minLen: number,
): Segment[] {
  const visited = new Uint8Array(wall.length)
  const segments: Segment[] = []
  const stack: number[] = []

  for (let start = 0; start < wall.length; start++) {
    if (!wall[start] || visited[start]) continue
    // Flood the component (4-connectivity).
    stack.length = 0
    stack.push(start)
    visited[start] = 1
    let minX = width
    let maxX = -1
    let minY = height
    let maxY = -1
    let count = 0
    while (stack.length) {
      const idx = stack.pop()!
      const x = idx % width
      const y = (idx - x) / width
      count++
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      if (x > 0 && wall[idx - 1] && !visited[idx - 1]) {
        visited[idx - 1] = 1
        stack.push(idx - 1)
      }
      if (x < width - 1 && wall[idx + 1] && !visited[idx + 1]) {
        visited[idx + 1] = 1
        stack.push(idx + 1)
      }
      if (y > 0 && wall[idx - width] && !visited[idx - width]) {
        visited[idx - width] = 1
        stack.push(idx - width)
      }
      if (y < height - 1 && wall[idx + width] && !visited[idx + width]) {
        visited[idx + width] = 1
        stack.push(idx + width)
      }
    }
    if (axis === 'h') {
      const len = maxX - minX
      if (len >= minLen) {
        segments.push({
          line: (minY + maxY) / 2,
          a: minX,
          b: maxX,
          thickness: maxY - minY + 1,
        })
      }
    } else {
      const len = maxY - minY
      if (len >= minLen) {
        segments.push({
          line: (minX + maxX) / 2,
          a: minY,
          b: maxY,
          thickness: maxX - minX + 1,
        })
      }
    }
  }
  return segments
}

/**
 * Cluster segments onto shared lines, merge tiny (noise) gaps, and report the
 * remaining gaps as openings.
 */
function clusterAndMerge(
  segments: Segment[],
  lineTolerance: number,
  noiseGap: number,
  openingMin: number,
  openingMax: number,
): { merged: Segment[]; gaps: Array<{ line: number; center: number; width: number }> } {
  const merged: Segment[] = []
  const gaps: Array<{ line: number; center: number; width: number }> = []
  if (segments.length === 0) return { merged, gaps }

  // Group by perpendicular line position.
  const byLine = [...segments].sort((s1, s2) => s1.line - s2.line)
  const groups: Segment[][] = []
  let current: Segment[] = []
  for (const seg of byLine) {
    const last = current[current.length - 1]
    if (last && seg.line - last.line > lineTolerance) {
      groups.push(current)
      current = []
    }
    current.push(seg)
  }
  if (current.length) groups.push(current)

  for (const group of groups) {
    const line = group.reduce((s, g) => s + g.line, 0) / group.length
    const ordered = [...group].sort((s1, s2) => s1.a - s2.a)
    let ca = ordered[0]!.a
    let cb = ordered[0]!.b
    let thick = ordered[0]!.thickness
    for (let i = 1; i < ordered.length; i++) {
      const seg = ordered[i]!
      const gap = seg.a - cb
      if (gap <= noiseGap) {
        cb = Math.max(cb, seg.b)
        thick = Math.max(thick, seg.thickness)
      } else {
        merged.push({ line, a: ca, b: cb, thickness: thick })
        if (gap >= openingMin && gap <= openingMax) {
          gaps.push({ line, center: (cb + seg.a) / 2, width: gap })
        }
        ca = seg.a
        cb = seg.b
        thick = seg.thickness
      }
    }
    merged.push({ line, a: ca, b: cb, thickness: thick })
  }
  return { merged, gaps }
}

function dilate(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) return mask
  // Separable square dilation (horizontal then vertical pass).
  const tmp = new Uint8Array(mask.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let on = 0
      for (let dx = -radius; dx <= radius && !on; dx++) {
        const nx = x + dx
        if (nx >= 0 && nx < width && mask[y * width + nx]) on = 1
      }
      tmp[y * width + x] = on
    }
  }
  const out = new Uint8Array(mask.length)
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let on = 0
      for (let dy = -radius; dy <= radius && !on; dy++) {
        const ny = y + dy
        if (ny >= 0 && ny < height && tmp[ny * width + x]) on = 1
      }
      out[y * width + x] = on
    }
  }
  return out
}

function erode(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) return mask
  const tmp = new Uint8Array(mask.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let on = 1
      for (let dx = -radius; dx <= radius && on; dx++) {
        const nx = x + dx
        if (nx < 0 || nx >= width || !mask[y * width + nx]) on = 0
      }
      tmp[y * width + x] = on
    }
  }
  const out = new Uint8Array(mask.length)
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let on = 1
      for (let dy = -radius; dy <= radius && on; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= height || !tmp[ny * width + x]) on = 0
      }
      out[y * width + x] = on
    }
  }
  return out
}

/** Mark cells reachable from the image border across non-barrier pixels. */
function floodOutside(barrier: Uint8Array, width: number, height: number): Uint8Array {
  const outside = new Uint8Array(barrier.length)
  const stack: number[] = []
  const push = (i: number) => {
    if (!barrier[i] && !outside[i]) {
      outside[i] = 1
      stack.push(i)
    }
  }
  for (let x = 0; x < width; x++) {
    push(x)
    push((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    push(y * width)
    push(y * width + width - 1)
  }
  while (stack.length) {
    const idx = stack.pop()!
    const x = idx % width
    const y = (idx - x) / width
    if (x > 0) push(idx - 1)
    if (x < width - 1) push(idx + 1)
    if (y > 0) push(idx - width)
    if (y < height - 1) push(idx + width)
  }
  return outside
}

/** Label connected components of `region` into rooms (bbox + centroid). */
function componentsToRooms(
  region: Uint8Array,
  width: number,
  height: number,
  minArea: number,
  grow: number,
): TracedRoom[] {
  const visited = new Uint8Array(region.length)
  const rooms: TracedRoom[] = []
  const stack: number[] = []
  for (let seed = 0; seed < region.length; seed++) {
    if (!region[seed] || visited[seed]) continue
    stack.length = 0
    stack.push(seed)
    visited[seed] = 1
    let minX = width
    let maxX = -1
    let minY = height
    let maxY = -1
    let sx = 0
    let sy = 0
    let count = 0
    while (stack.length) {
      const idx = stack.pop()!
      const x = idx % width
      const y = (idx - x) / width
      count++
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      sx += x
      sy += y
      if (x > 0 && region[idx - 1] && !visited[idx - 1]) {
        visited[idx - 1] = 1
        stack.push(idx - 1)
      }
      if (x < width - 1 && region[idx + 1] && !visited[idx + 1]) {
        visited[idx + 1] = 1
        stack.push(idx + 1)
      }
      if (y > 0 && region[idx - width] && !visited[idx - width]) {
        visited[idx - width] = 1
        stack.push(idx - width)
      }
      if (y < height - 1 && region[idx + width] && !visited[idx + width]) {
        visited[idx + width] = 1
        stack.push(idx + width)
      }
    }
    if (count < minArea) continue
    const x0 = Math.max(0, minX - grow)
    const y0 = Math.max(0, minY - grow)
    const x1 = Math.min(width, maxX + grow)
    const y1 = Math.min(height, maxY + grow)
    rooms.push({
      polygon: [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      centroid: [sx / count, sy / count],
      areaPx: count,
    })
  }
  return rooms
}

/**
 * Median stroke thickness of the longest segments (most likely real walls).
 * Used both to reject thin lines and to size the wall bridges over openings.
 */
function typicalThickness(segments: Segment[]): number {
  if (segments.length === 0) return 4
  const byLenDesc = [...segments].sort((a, b) => b.b - b.a - (a.b - a.a))
  const topCount = Math.max(1, Math.round(byLenDesc.length * 0.4))
  const thicks = byLenDesc
    .slice(0, topCount)
    .map((s) => s.thickness)
    .sort((a, b) => a - b)
  return thicks[Math.floor(thicks.length / 2)] ?? 4
}

/**
 * Fill a wall stub across a detected opening so the room flood-fill treats the
 * room as enclosed (sealing both interior doorways and exterior windows).
 */
function bridgeOpening(
  mask: Uint8Array,
  width: number,
  height: number,
  o: TracedOpening,
  thick: number,
): void {
  const half = Math.max(2, Math.round(thick / 2))
  const halfLen = Math.round(o.width / 2) + half
  const clampX = (x: number) => Math.max(0, Math.min(width - 1, x))
  const clampY = (y: number) => Math.max(0, Math.min(height - 1, y))
  let xa: number
  let xb: number
  let ya: number
  let yb: number
  if (o.orientation === 'horizontal') {
    xa = clampX(Math.round(o.x - halfLen))
    xb = clampX(Math.round(o.x + halfLen))
    ya = clampY(Math.round(o.y - half))
    yb = clampY(Math.round(o.y + half))
  } else {
    xa = clampX(Math.round(o.x - half))
    xb = clampX(Math.round(o.x + half))
    ya = clampY(Math.round(o.y - halfLen))
    yb = clampY(Math.round(o.y + halfLen))
  }
  for (let y = ya; y <= yb; y++) {
    const base = y * width
    for (let x = xa; x <= xb; x++) mask[base + x] = 1
  }
}

/** Rasterise axis-aligned wall segments into a binary mask. */
function rasterizeWalls(
  walls: TracedWall[],
  width: number,
  height: number,
): Uint8Array {
  const mask = new Uint8Array(width * height)
  for (const w of walls) {
    const half = Math.max(1, Math.round(w.thickness / 2))
    const x0 = Math.min(w.x1, w.x2)
    const x1 = Math.max(w.x1, w.x2)
    const y0 = Math.min(w.y1, w.y2)
    const y1 = Math.max(w.y1, w.y2)
    const xa = Math.max(0, Math.round(x0 - half))
    const xb = Math.min(width - 1, Math.round(x1 + half))
    const ya = Math.max(0, Math.round(y0 - half))
    const yb = Math.min(height - 1, Math.round(y1 + half))
    for (let y = ya; y <= yb; y++) {
      const base = y * width
      for (let x = xa; x <= xb; x++) mask[base + x] = 1
    }
  }
  return mask
}

export function traceFloorplan(data: ImageData, options: TraceOptions = {}): TracedFloorplan {
  const { width, height } = data
  const maxDim = Math.max(width, height)

  // Scale-relative tuning constants.
  const MIN_WALL_LEN = Math.max(12, Math.round(maxDim * 0.035))
  // Upper bound on stroke thickness so big filled blocks aren't read as walls.
  const MAX_WALL_THICK = Math.max(6, Math.round(maxDim * 0.045))
  const LINE_TOL = Math.max(4, Math.round(maxDim * 0.02))
  const NOISE_GAP = Math.max(2, Math.round(maxDim * 0.004))
  const OPENING_MIN = Math.max(4, Math.round(maxDim * 0.006))
  const OPENING_MAX = Math.round(maxDim * 0.12)
  const MIN_ROOM_AREA = Math.round(width * height * 0.0015)

  const mask = buildMask(data, options.threshold)
  const hRun = horizontalRuns(mask, width, height)
  const vRun = verticalRuns(mask, width, height)

  const hWall = new Uint8Array(mask.length)
  const vWall = new Uint8Array(mask.length)
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    if (hRun[i]! >= MIN_WALL_LEN && vRun[i]! <= MAX_WALL_THICK) hWall[i] = 1
    if (vRun[i]! >= MIN_WALL_LEN && hRun[i]! <= MAX_WALL_THICK) vWall[i] = 1
  }

  const hSegsRaw = extractSegments(hWall, width, height, 'h', MIN_WALL_LEN)
  const vSegsRaw = extractSegments(vWall, width, height, 'v', MIN_WALL_LEN)

  // Real walls are THICK. Thin runs (dimension lines, stair treads, furniture
  // and fixture outlines, text underlines) are the main source of "random
  // internal walls" — drop anything much thinner than the typical wall stroke.
  const wallStroke = typicalThickness([...hSegsRaw, ...vSegsRaw])
  const minThick = Math.max(2, wallStroke * 0.45)
  const hSegs = hSegsRaw.filter((s) => s.thickness >= minThick)
  const vSegs = vSegsRaw.filter((s) => s.thickness >= minThick)

  const h = clusterAndMerge(hSegs, LINE_TOL, NOISE_GAP, OPENING_MIN, OPENING_MAX)
  const v = clusterAndMerge(vSegs, LINE_TOL, NOISE_GAP, OPENING_MIN, OPENING_MAX)

  const walls: TracedWall[] = []
  for (const s of h.merged) {
    walls.push({ x1: s.a, y1: s.line, x2: s.b, y2: s.line, thickness: s.thickness })
  }
  for (const s of v.merged) {
    walls.push({ x1: s.line, y1: s.a, x2: s.line, y2: s.b, thickness: s.thickness })
  }

  // Footprint bbox (from walls) for the exterior heuristic.
  let fxMin = width
  let fxMax = 0
  let fyMin = height
  let fyMax = 0
  for (const w of walls) {
    fxMin = Math.min(fxMin, w.x1, w.x2)
    fxMax = Math.max(fxMax, w.x1, w.x2)
    fyMin = Math.min(fyMin, w.y1, w.y2)
    fyMax = Math.max(fyMax, w.y1, w.y2)
  }
  const border = MAX_WALL_THICK * 2

  const openings: TracedOpening[] = []
  for (const g of h.gaps) {
    const exterior = g.line - fyMin < border || fyMax - g.line < border
    openings.push({ x: g.center, y: g.line, width: g.width, orientation: 'horizontal', exterior })
  }
  for (const g of v.gaps) {
    const exterior = g.line - fxMin < border || fxMax - g.line < border
    openings.push({ x: g.line, y: g.center, width: g.width, orientation: 'vertical', exterior })
  }

  // Rooms — two masks from the thick walls only (so drawing margins, title
  // blocks and dimension lines never participate):
  //
  // 1. FOOTPRINT: heavily dilate the walls to bridge every perimeter gap
  //    (windows, doors, widely-spaced pillars), flood the true outside, then
  //    erode back. This is the solid building outline — it seals the perimeter
  //    so rooms can't leak out, regardless of whether an opening was detected.
  // 2. BARRIER: the walls plus sealed openings, lightly dilated to close
  //    interior doorways so adjacent rooms stay separate.
  //
  // Rooms = footprint minus barrier, as connected components.
  const wallThick = rasterizeWalls(walls, width, height)
  const bigR = Math.max(6, Math.round(maxDim * 0.1))
  const wallBig = dilate(wallThick, width, height, bigR)
  const outsideBig = floodOutside(wallBig, width, height)
  const filled = new Uint8Array(mask.length)
  for (let i = 0; i < mask.length; i++) filled[i] = outsideBig[i] ? 0 : 1
  const footprint = erode(filled, width, height, bigR)

  const roomBarrier = rasterizeWalls(walls, width, height)
  for (const o of openings) bridgeOpening(roomBarrier, width, height, o, wallStroke + 2)
  const roomDilate = Math.max(3, Math.round(maxDim * 0.025))
  const barrier = dilate(roomBarrier, width, height, roomDilate)

  const region = new Uint8Array(mask.length)
  for (let i = 0; i < mask.length; i++) region[i] = footprint[i] && !barrier[i] ? 1 : 0
  const rooms = componentsToRooms(region, width, height, MIN_ROOM_AREA, roomDilate)

  // Clamp rooms to the building footprint so the grow-back can't bleed past the
  // exterior walls.
  let pMinX = width
  let pMinY = height
  let pMaxX = 0
  let pMaxY = 0
  for (let i = 0; i < footprint.length; i++) {
    if (!footprint[i]) continue
    const x = i % width
    const y = (i - x) / width
    if (x < pMinX) pMinX = x
    if (x > pMaxX) pMaxX = x
    if (y < pMinY) pMinY = y
    if (y > pMaxY) pMaxY = y
  }
  for (const room of rooms) {
    const x0 = Math.max(pMinX, room.polygon[0]![0])
    const y0 = Math.max(pMinY, room.polygon[0]![1])
    const x1 = Math.min(pMaxX, room.polygon[2]![0])
    const y1 = Math.min(pMaxY, room.polygon[2]![1])
    room.polygon = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ]
  }

  return { width, height, walls, openings, rooms }
}
