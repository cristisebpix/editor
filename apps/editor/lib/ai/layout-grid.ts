/**
 * Row-band grid floor-plan grammar.
 *
 * LLMs are unreliable at weight-based spatial reasoning, but they handle EXPLICIT
 * METRES well. So the model describes the home as horizontal bands (rows) from
 * front (north) to back (south); each row lists its rooms left-to-right with a
 * real width in metres, and the row has a real depth in metres.
 *
 * Tiling is guaranteed: every row is stretched to a common house width (its
 * column widths are scaled to fill), and rows stack with no gaps. This yields
 * well-proportioned rooms (the model controls real sizes) and supports multi-row
 * private wings — exactly what the single-row deterministic planner lacked.
 */
import type { LayoutRoomSpec } from './layout-spec'

export interface GridCell {
  room: string
  name?: string
  /** Desired width in metres (relative within its row; rescaled to fill). */
  width: number
  /** Empty/void cells reserve footprint space without creating a room. */
  empty?: boolean
}

export interface GridRow {
  /** Row depth (north-south) in metres. */
  depth: number
  /** Optional row offset in metres, enabling L/T/U massing. */
  offset?: number
  cols: GridCell[]
}

export interface GridSpec {
  rows: GridRow[]
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

/** Resolve a row-band grid into perfectly-tiling room rectangles. */
export function resolveGrid(spec: GridSpec): LayoutRoomSpec[] {
  const rows = (spec.rows ?? []).filter((r) => r && Array.isArray(r.cols) && r.cols.length > 0)
  if (rows.length === 0) return []

  // Common house width = widest row's total column width (min 6m).
  const rowWidths = rows.map((r) => Math.max(0, num(r.offset)) + r.cols.reduce((s, c) => s + Math.max(num(c.width), 0.5), 0))
  const houseWidth = Math.max(6, ...rowWidths)

  const out: LayoutRoomSpec[] = []
  let z = 0
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!
    const depth = Math.min(Math.max(num(row.depth, 3.5), 1), 8)
    const offset = Math.max(0, num(row.offset))
    const rawCols = row.cols.reduce((s, c) => s + Math.max(num(c.width), 0.5), 0) || 1
    const rawTotal = offset + rawCols
    // Stretch a row to fill the house width, but cap the upscale so a narrow
    // row (e.g. a single bedroom) doesn't balloon — it left-aligns and leaves a
    // notch (a clean L-shape) instead of one absurdly wide room.
    const scale = row.cols.length === 1 ? 1 : Math.min(houseWidth / rawTotal, 1.6)
    const rowWidth = rawTotal * scale
    const fillsRow = rowWidth >= houseWidth - 0.05
    let x = offset * scale
    for (let c = 0; c < row.cols.length; c++) {
      const cell = row.cols[c]!
      const w = Math.max(num(cell.width), 0.5) * scale
      const xe = c === row.cols.length - 1 && fillsRow ? houseWidth : x + w
      if (!cell.empty && !['empty', 'void', 'gap', 'courtyard'].includes(cell.room.toLowerCase())) {
        out.push({ type: cell.room, name: cell.name, x, z, w: xe - x, d: depth })
      }
      x = xe
    }
    z += depth
  }
  return out
}

export function countGridRooms(spec: GridSpec): number {
  return (spec.rows ?? []).reduce((s, r) => s + (Array.isArray(r.cols) ? r.cols.length : 0), 0)
}

export function parseGridSpec(raw: unknown): GridSpec | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const rowsRaw = o.rows
  if (!Array.isArray(rowsRaw)) return null
  const rows: GridRow[] = []
  for (const r of rowsRaw) {
    if (!r || typeof r !== 'object') continue
    const ro = r as Record<string, unknown>
    const colsRaw = ro.cols ?? ro.rooms ?? ro.columns
    if (!Array.isArray(colsRaw)) continue
    const cols: GridCell[] = []
    for (const c of colsRaw) {
      if (!c || typeof c !== 'object') continue
      const co = c as Record<string, unknown>
      const room = typeof co.room === 'string' ? co.room : typeof co.type === 'string' ? co.type : ''
      const empty = Boolean(co.empty) || ['empty', 'void', 'gap', 'courtyard'].includes(room.toLowerCase())
      if (!room && !empty) continue
      cols.push({
        room: room || 'empty',
        name: typeof co.name === 'string' ? co.name : undefined,
        width: num(co.width ?? co.w, 3),
        empty,
      })
    }
    if (cols.length === 0) continue
    rows.push({ depth: num(ro.depth ?? ro.d ?? ro.height ?? ro.h, 3.5), offset: num(ro.offset ?? ro.x ?? ro.startX, 0), cols })
  }
  if (rows.length < 2) return null
  return { rows }
}
