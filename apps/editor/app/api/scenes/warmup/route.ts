import { getSceneOperations } from '@/lib/scene-store-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Warms the SQLite scene store + compiles scene API modules (used by Chat prewarm). */
export async function GET() {
  await getSceneOperations()
  return new Response(null, { status: 204 })
}
