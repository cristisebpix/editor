/**
 * Derive deterministic-but-varied layout choices from the user prompt.
 */
import type { PlanOptions } from './design-quality'

const PUBLIC_ORDERS: string[][] = [
  ['living', 'dining', 'kitchen', 'garage'],
  ['kitchen', 'dining', 'living', 'garage'],
  ['living', 'kitchen', 'dining', 'laundry', 'garage'],
  ['dining', 'living', 'kitchen', 'garage'],
  ['living', 'dining', 'kitchen', 'laundry'],
]

export function hashString(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function deriveLayoutSeed(
  messages: Array<{ role: string; content: string }>,
  options?: { varyPerCall?: boolean },
): number {
  const user = messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n')
  const salt = options?.varyPerCall ? `:${Date.now()}` : ''
  return hashString(`${user}${salt}`) || 1
}

/** Apply seed-based defaults so identical prompts are stable but different prompts vary. */
export function applyLayoutVariety(options: PlanOptions, seed: number): PlanOptions {
  const next = { ...options }
  if (!next.publicRoomOrder?.length) {
    next.publicRoomOrder = PUBLIC_ORDERS[seed % PUBLIC_ORDERS.length]
  }
  if (!next.shape || next.shape === 'auto') {
    const pick = seed % 3
    next.shape = pick === 0 ? 'rect' : 'l'
  }
  next.layoutSeed = seed
  return next
}
