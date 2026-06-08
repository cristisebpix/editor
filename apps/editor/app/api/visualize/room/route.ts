import { NextResponse } from 'next/server'
import { editImage, generateImage, isImageConfigured } from '@/lib/ai/fal-image'
import { getStyle } from '@/lib/visualize/styles'
import type { RoomInfo } from '@/lib/visualize/plan-render'

export const runtime = 'nodejs'
export const maxDuration = 120

interface Body {
  styleId: string
  room: RoomInfo
  /** Styled floor-plan render reused as a palette/material reference for consistency. */
  anchorImageUrl?: string
}

/** Sensible furniture defaults when a room has no items placed yet. */
function defaultFurniture(roomType: string): string {
  const t = roomType.toLowerCase()
  if (t.includes('bed'))
    return 'a bed with nightstands, a wardrobe, soft rug and a window with curtains'
  if (t.includes('bath'))
    return 'a vanity with mirror, a shower or bathtub, toilet and tiled surfaces'
  if (t.includes('kitchen'))
    return 'cabinetry, countertops, a cooktop, sink, fridge and an island or table'
  if (t.includes('living'))
    return 'a sofa, coffee table, media unit, accent chairs, rug and decor'
  if (t.includes('dining')) return 'a dining table with chairs, a sideboard and a pendant light'
  if (t.includes('office') || t.includes('study'))
    return 'a desk, office chair, shelving and task lighting'
  if (t.includes('garage')) return 'storage shelving, tool wall and a parked car'
  if (t.includes('hall') || t.includes('corridor'))
    return 'a console table, a runner rug and wall art'
  if (t.includes('garden') || t.includes('yard') || t.includes('patio'))
    return 'outdoor seating, planters and greenery'
  return 'furniture appropriate to the room'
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

  const { styleId, room, anchorImageUrl } = body
  const style = getStyle(styleId)
  if (!style) return NextResponse.json({ error: 'Unknown style.' }, { status: 400 })
  if (!room?.name) return NextResponse.json({ error: 'Missing room.' }, { status: 400 })

  const furniture =
    room.furniture && room.furniture.length > 0
      ? room.furniture.join(', ')
      : defaultFurniture(room.roomType)

  const prompt = [
    `Render a photorealistic, wide-angle interior real-estate photograph of a ${room.roomType} (called "${room.name}"), approximately ${room.widthM}×${room.depthM} metres, decorated in ${style.name} interior design style.`,
    `Style direction — ${style.prompt}.`,
    `Include well-arranged furniture and decor: ${furniture}.`,
    'Eye-level perspective, natural daylight from windows, realistic materials, textures and soft shadows. No people, no text, no watermarks.',
    anchorImageUrl
      ? 'IMPORTANT: use the SAME colour palette, flooring, wall finishes and material language as the reference image so this room is visually consistent with the rest of the home. Do not copy the top-down layout — produce a new eye-level interior view.'
      : '',
  ]
    .filter(Boolean)
    .join(' ')

  try {
    const result = anchorImageUrl
      ? await editImage(prompt, [anchorImageUrl], {
          outputFormat: 'jpeg',
          aspectRatio: '4:3',
          signal: req.signal,
        })
      : await generateImage(prompt, {
          outputFormat: 'jpeg',
          aspectRatio: '4:3',
          signal: req.signal,
        })
    return NextResponse.json({ url: result.url, description: result.description })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Image generation failed.'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
