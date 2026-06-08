import { z } from 'zod'
import { runChatTurn } from '@/lib/ai/agent'
import { isLlmConfigured } from '@/lib/ai/llm'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 300

const chatRequestSchema = z.object({
  sceneId: z.string().min(1).max(64),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(8000),
      }),
    )
    .min(1)
    .max(50),
})

export async function POST(request: Request) {
  if (!isLlmConfigured()) {
    return Response.json(
      {
        error: 'llm_not_configured',
        message: 'FAL_KEY is not set. Add it to apps/editor .env.local and restart the dev server.',
      },
      { status: 503 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 })
  }

  const parsed = chatRequestSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: 'invalid_request', details: parsed.error.issues }, { status: 400 })
  }

  const { sceneId, messages } = parsed.data
  const encoder = new TextEncoder()

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false
      const send = (event: unknown) => {
        if (closed) return
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      }
      const close = () => {
        if (closed) return
        closed = true
        try {
          controller.close()
        } catch {
          // already closed
        }
      }

      request.signal.addEventListener('abort', close, { once: true })

      try {
        await runChatTurn({ sceneId, messages, signal: request.signal }, (event) => send(event))
      } catch (error) {
        send({
          type: 'error',
          message: error instanceof Error ? error.message : 'Unexpected agent error.',
        })
      } finally {
        send({ type: 'done' })
        close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Content-Type': 'text/event-stream; charset=utf-8',
      'X-Accel-Buffering': 'no',
    },
  })
}
