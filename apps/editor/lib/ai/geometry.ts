export type Vec2 = [number, number]
export type Vec3 = [number, number, number]

export function clamp(value: number, min: number, max: number): number {
  if (max < min) return (min + max) / 2
  return Math.max(min, Math.min(max, value))
}

export function distance2D(a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  return Math.sqrt(dx * dx + dz * dz)
}

export function wallLength(start: Vec2, end: Vec2): number {
  return distance2D(start, end)
}

export function wallLocalXFromT(start: Vec2, end: Vec2, t: number, width: number): number {
  const length = wallLength(start, end)
  return clamp(t * length, width / 2, length - width / 2)
}

export function polygonArea(points: Vec2[]): number {
  if (points.length < 3) return 0
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const current = points[i]!
    const next = points[(i + 1) % points.length]!
    area += current[0] * next[1] - next[0] * current[1]
  }
  return Math.abs(area) / 2
}

export interface PolygonBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  width: number
  depth: number
  centerX: number
  centerZ: number
}

export function polygonBounds(points: Vec2[]): PolygonBounds {
  const xs = points.map((p) => p[0])
  const zs = points.map((p) => p[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minZ = Math.min(...zs)
  const maxZ = Math.max(...zs)
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: maxX - minX,
    depth: maxZ - minZ,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
  }
}

export interface Footprint {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export function itemFootprint(
  dimensions: [number, number, number] | undefined,
  x: number,
  z: number,
  rotationDeg = 0,
): Footprint {
  const [w = 1, , d = 1] = dimensions ?? [1, 1, 1]
  const rot = (rotationDeg * Math.PI) / 180
  const cos = Math.abs(Math.cos(rot))
  const sin = Math.abs(Math.sin(rot))
  const halfW = (w * cos + d * sin) / 2
  const halfD = (w * sin + d * cos) / 2
  return { minX: x - halfW, maxX: x + halfW, minZ: z - halfD, maxZ: z + halfD }
}

export function footprintsOverlap(a: Footprint, b: Footprint, gap = 0.08): boolean {
  return (
    a.maxX - gap > b.minX && a.minX + gap < b.maxX && a.maxZ - gap > b.minZ && a.minZ + gap < b.maxZ
  )
}

export function footprintInsideBounds(fp: Footprint, bounds: PolygonBounds, padding = 0.05): boolean {
  // Small epsilon so a footprint that lands exactly on the padding boundary is
  // not rejected by floating-point rounding (e.g. 4.7 vs 4.699999999999999).
  const eps = 1e-6
  return (
    fp.minX >= bounds.minX + padding - eps &&
    fp.maxX <= bounds.maxX - padding + eps &&
    fp.minZ >= bounds.minZ + padding - eps &&
    fp.maxZ <= bounds.maxZ - padding + eps
  )
}

/** Default rectangular room polygon centred at origin, for new rooms. */
export function rectPolygon(
  width: number,
  depth: number,
  offsetX = 0,
  offsetZ = 0,
): Vec2[] {
  const hw = width / 2
  const hd = depth / 2
  return [
    [offsetX - hw, offsetZ - hd],
    [offsetX + hw, offsetZ - hd],
    [offsetX + hw, offsetZ + hd],
    [offsetX - hw, offsetZ + hd],
  ]
}
