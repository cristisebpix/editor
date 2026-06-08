import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { generateImage, isImageConfigured } from '@/lib/ai/fal-image'
import { planHome } from '@/lib/ai/home-layout'
import { getStarterProject } from '@/lib/starter-projects'

export const runtime = 'nodejs'
export const maxDuration = 120

const THUMB_DIR = path.join(process.cwd(), 'public', 'demos', 'thumbnails')

function thumbFile(id: string): string {
  return path.join(THUMB_DIR, `${id}.jpg`)
}

// Stable seed per project keeps re-renders consistent and on-brand.
function seedFor(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return Math.abs(h) % 100000
}

function buildPrompt(id: string): string {
  const spec = getStarterProject(id)
  if (!spec) return ''
  const plan = planHome(spec.rooms, { garden: spec.garden, shape: spec.shape })
  const roomList = plan.rooms
    .map((r) => `${r.name} (${Math.round(r.w)}×${Math.round(r.d)}m)`)
    .join(', ')

  return [
    'A clean, modern architectural FLOOR PLAN seen from directly above (top-down orthographic bird\'s-eye view).',
    `It depicts a ${spec.shape === 'l' ? 'L-shaped' : 'single-storey'} home, roughly ${Math.round(plan.houseWidth)} by ${Math.round(plan.houseDepth)} metres.`,
    `Rooms, drawn to scale and clearly separated by walls: ${roomList}.`,
    spec.garden
      ? 'A fenced rear garden with lawn and a few plants sits behind the house.'
      : 'No outdoor area.',
    'Each room is furnished with simple top-down furniture icons appropriate to its function (beds, sofas, kitchen counters, dining table, desk).',
    'Style: soft pastel colour fills per room, crisp dark wall outlines, subtle drop shadows, light wood and warm neutral palette, white background.',
    'Looks like a polished real-estate floor plan illustration. No text, no labels, no dimension lines, no numbers, no people.',
  ].join(' ')
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const spec = getStarterProject(id)
  if (!spec) {
    return NextResponse.json({ error: 'Unknown starter project.' }, { status: 404 })
  }

  // Serve the cached render if we already made one.
  const file = thumbFile(id)
  try {
    const cached = await readFile(file)
    return new NextResponse(new Uint8Array(cached), {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'public, max-age=86400',
      },
    })
  } catch {
    // not cached yet — fall through to generation
  }

  if (!isImageConfigured()) {
    return NextResponse.json(
      { error: 'FAL_KEY is not configured; thumbnail unavailable.' },
      { status: 503 },
    )
  }

  try {
    const result = await generateImage(buildPrompt(id), {
      outputFormat: 'jpeg',
      aspectRatio: '4:3',
      seed: seedFor(id),
    })
    const imageRes = await fetch(result.url)
    if (!imageRes.ok) {
      throw new Error(`Could not download generated image (${imageRes.status}).`)
    }
    const bytes = new Uint8Array(await imageRes.arrayBuffer())

    await mkdir(THUMB_DIR, { recursive: true })
    await writeFile(file, bytes)

    return new NextResponse(bytes, {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'public, max-age=86400',
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Thumbnail generation failed.'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
