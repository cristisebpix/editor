import { NextResponse } from 'next/server'
import { editImage, isImageConfigured } from '@/lib/ai/fal-image'
import { getStyle } from '@/lib/visualize/styles'
import type { RoomInfo } from '@/lib/visualize/plan-render'

export const runtime = 'nodejs'
export const maxDuration = 120

interface Body {
  styleId: string
  planDataUrl: string
  rooms?: RoomInfo[]
  footprint?: { widthM: number; depthM: number }
}

export async function POST(req: Request) {
  if (!isImageConfigured()) {
    return NextResponse.json({ error: 'FAL_KEY is not configured.' }, { status: 503 })
  }

  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const { styleId, planDataUrl } = body
  const style = getStyle(styleId)
  if (!style) return NextResponse.json({ error: 'Unknown style.' }, { status: 400 })
  if (!planDataUrl?.startsWith('data:image')) {
    return NextResponse.json({ error: 'Missing plan image.' }, { status: 400 })
  }

  const roomList =
    (body.rooms ?? [])
      .map((r) => `${r.name} (${r.roomType}, ${r.widthM}×${r.depthM}m)`)
      .join('; ') || 'as drawn'

  const prompt = [
    'You are an architectural visualisation renderer.',
    'The attached image is a precise 2D floor plan of a home.',
    `Re-render it as a beautiful, photorealistic TOP-DOWN bird's-eye view of the fully furnished home in ${style.name} interior design style.`,
    'CRITICAL: keep the EXACT same room layout, wall positions, door and window placements, and proportions as the floor plan. Do not move, add, merge, or remove any walls or rooms.',
    'Furnish every room appropriately for its function with realistic, well-arranged furniture and rugs.',
    `Style direction — ${style.prompt}.`,
    `Rooms in the plan: ${roomList}.`,
    'Use one consistent material and colour palette across the whole home so every room belongs to the same design.',
    'Soft realistic shadows, warm natural daylight, clean edges. No text, no labels, no dimension lines, no measurement annotations.',
  ].join(' ')

  try {
    const result = await editImage(prompt, [planDataUrl], {
      outputFormat: 'jpeg',
      signal: req.signal,
    })
    return NextResponse.json({ url: result.url, description: result.description })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Image generation failed.'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
