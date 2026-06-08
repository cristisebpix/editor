import { getSceneOperations } from '@/lib/scene-store-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Compiles the live-events route; returns an empty SSE stream for prewarm probes. */
export async function GET() {
  await getSceneOperations()
  const body = 'event: warmup\ndata: {}\n\n'
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  })
}
