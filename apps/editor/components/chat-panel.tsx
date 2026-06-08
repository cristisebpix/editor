'use client'

import { useScene } from '@pascal-app/editor'
import {
  AlertTriangle,
  ArrowUp,
  Check,
  Loader2,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useActiveSceneId } from '@/lib/ai/use-ai-session'

type ChatRole = 'user' | 'assistant'

interface AgentStep {
  kind: 'thinking' | 'tool'
  text: string
  toolName?: string
  ok?: boolean
}

interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  steps: AgentStep[]
  error?: string
  streaming?: boolean
}

const SUGGESTIONS = [
  'Furnish the living room',
  'Add a 4×4 m bedroom and furnish it',
  'Add a window to the longest wall',
  'Build a small two-room apartment',
]

function uid(): string {
  return Math.random().toString(36).slice(2)
}

export function ChatPanel() {
  const sceneId = useActiveSceneId()
  const router = useRouter()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [starting, setStarting] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const warmedRef = useRef(false)

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior })
  }, [])

  // Instant scroll while the agent streams thinking/tool steps; smooth when idle.
  useLayoutEffect(() => {
    scrollToBottom(busy ? 'auto' : 'smooth')
  }, [messages, busy, scrollToBottom])

  // Catch height changes inside the active bubble (thinking lines growing) even between renders.
  useEffect(() => {
    const content = contentRef.current
    const scroll = scrollRef.current
    if (!content || !scroll) return
    const observer = new ResizeObserver(() => {
      if (busy) scroll.scrollTop = scroll.scrollHeight
    })
    observer.observe(content)
    return () => observer.disconnect()
  }, [busy])

  useEffect(() => () => abortRef.current?.abort(), [])

  // Pre-compile the heavy /scene/[id] route + its API routes in the background
  // while the user is reading the start card. In dev these compile on first hit
  // (~10s cold); warming them makes "Start AI session" feel near-instant.
  useEffect(() => {
    if (sceneId || warmedRef.current) return
    warmedRef.current = true
    try {
      router.prefetch('/scene/warmup')
    } catch {
      // prefetch is best-effort
    }
    const controllers = [new AbortController(), new AbortController()]
    // Warm SQLite + compile scene API routes before the user starts a session.
    fetch('/api/scenes/warmup', { signal: controllers[0]!.signal }).catch(() => {})
    fetch('/api/scenes/warmup/events', { signal: controllers[1]!.signal }).catch(() => {})
    const timer = setTimeout(() => controllers[1]!.abort(), 1500)
    return () => {
      clearTimeout(timer)
      for (const c of controllers) c.abort()
    }
  }, [sceneId, router])

  const startSession = useCallback(async () => {
    setStarting(true)
    try {
      const state = useScene.getState() as {
        nodes: Record<string, unknown>
        rootNodeIds: string[]
        collections?: Record<string, unknown>
      }
      const graph = {
        nodes: state.nodes,
        rootNodeIds: state.rootNodeIds,
        collections: state.collections ?? {},
      }
      const response = await fetch('/api/scenes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'AI session', graph }),
      })
      if (!response.ok) throw new Error(`Could not create scene (${response.status})`)
      const meta = (await response.json()) as { id: string }
      // Keep `starting` true so the overlay stays up through navigation — the
      // new route may still be compiling/mounting the 3D editor for a moment.
      router.push(`/scene/${meta.id}`)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Failed to start AI session')
      setStarting(false)
    }
  }, [router])

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim()
      if (!trimmed || busy || !sceneId) return

      const userMsg: ChatMessage = { id: uid(), role: 'user', content: trimmed, steps: [] }
      const assistantMsg: ChatMessage = {
        id: uid(),
        role: 'assistant',
        content: '',
        steps: [],
        streaming: true,
      }
      const history = [...messages, userMsg]
      setMessages([...history, assistantMsg])
      setInput('')
      setBusy(true)

      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      const patch = (fn: (m: ChatMessage) => ChatMessage) =>
        setMessages((prev) => prev.map((m) => (m.id === assistantMsg.id ? fn(m) : m)))

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            sceneId,
            messages: history.map((m) => ({ role: m.role, content: m.content })),
          }),
        })

        if (!response.ok || !response.body) {
          let message = `Request failed (${response.status})`
          try {
            const data = await response.json()
            if (data?.message) message = data.message
          } catch {
            // ignore
          }
          patch((m) => ({ ...m, streaming: false, error: message }))
          return
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const chunks = buffer.split('\n\n')
          buffer = chunks.pop() ?? ''
          for (const chunk of chunks) {
            const line = chunk.split('\n').find((l) => l.startsWith('data:'))
            if (!line) continue
            const json = line.slice(5).trim()
            if (!json) continue
            let event: Record<string, unknown>
            try {
              event = JSON.parse(json)
            } catch {
              continue
            }
            switch (event.type) {
              case 'thinking':
                patch((m) => ({
                  ...m,
                  steps: [...m.steps, { kind: 'thinking', text: String(event.text ?? '') }],
                }))
                break
              case 'tool':
                patch((m) => ({
                  ...m,
                  steps: [
                    ...m.steps,
                    {
                      kind: 'tool',
                      toolName: String(event.name ?? 'tool'),
                      text: String(event.summary ?? ''),
                      ok: Boolean(event.ok),
                    },
                  ],
                }))
                break
              case 'final':
                patch((m) => ({ ...m, content: String(event.text ?? '') }))
                break
              case 'error':
                patch((m) => ({ ...m, error: String(event.message ?? 'Something went wrong.') }))
                break
              default:
                break
            }
          }
        }
        patch((m) => ({ ...m, streaming: false }))
      } catch (error) {
        if ((error as Error)?.name === 'AbortError') {
          patch((m) => ({ ...m, streaming: false }))
        } else {
          const raw = error instanceof Error ? error.message : 'Network error.'
          const hint =
            /failed to fetch|network error|load failed/i.test(raw)
              ? ' Could not reach the editor API — make sure the dev server is running (npm run dev in frontend/pascal-editor, port 3002) and refresh the page.'
              : ''
          patch((m) => ({
            ...m,
            streaming: false,
            error: `${raw}${hint}`,
          }))
        }
      } finally {
        setBusy(false)
        abortRef.current = null
      }
    },
    [busy, messages, sceneId],
  )

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    void send(input)
  }

  if (!sceneId) {
    return (
      <>
        {starting && (
          <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-sm">
            <Loader2 aria-hidden className="h-6 w-6 animate-spin" />
            <p className="font-medium text-sm">Opening your live AI session…</p>
            <p className="text-muted-foreground text-xs">Preparing the editor — this only takes a moment.</p>
          </div>
        )}
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        <div className="rounded-xl border border-border/70 bg-card/40 p-4">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-accent">
            <Sparkles aria-hidden className="h-5 w-5" />
          </div>
          <h2 className="font-semibold text-sm">AI design assistant</h2>
          <p className="mt-2 text-muted-foreground text-xs leading-relaxed">
            Describe what you want and the assistant builds it directly in the scene — create rooms,
            furnish them, add doors and windows, place items. To edit live, start an AI session for
            this project.
          </p>
          <button
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-foreground px-3 py-2 font-medium text-background text-xs hover:bg-foreground/90 disabled:opacity-60"
            disabled={starting}
            onClick={startSession}
            type="button"
          >
            {starting ? (
              <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles aria-hidden className="h-3.5 w-3.5" />
            )}
            Start AI session
          </button>
        </div>
        </div>
      </>
    )
  }

  const isEmpty = messages.length === 0

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4" ref={scrollRef}>
        <div className="space-y-4" ref={contentRef}>
        {isEmpty ? (
          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-border/70 bg-card/40 p-4">
              <div className="mb-2 flex items-center gap-2">
                <Sparkles aria-hidden className="h-4 w-4" />
                <h2 className="font-semibold text-sm">AI design assistant</h2>
              </div>
              <p className="text-muted-foreground text-xs leading-relaxed">
                Tell me what to build. I&apos;ll plan it out and edit the scene in real time.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  className="rounded-lg border border-border/70 bg-card/30 px-3 py-2 text-left text-xs hover:bg-accent/40"
                  key={suggestion}
                  onClick={() => void send(suggestion)}
                  type="button"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message) => <MessageBubble key={message.id} message={message} />)
        )}
        </div>
      </div>

      <form
        className="border-border/60 border-t bg-background/80 p-3 backdrop-blur"
        onSubmit={onSubmit}
      >
        <div className="flex items-end gap-2 rounded-xl border border-border/70 bg-card/40 px-3 py-2 focus-within:border-foreground/40">
          <textarea
            className="max-h-32 min-h-[20px] flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            disabled={busy}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void send(input)
              }
            }}
            placeholder="Ask me to build something…"
            rows={1}
            value={input}
          />
          <button
            aria-label="Send"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-foreground text-background disabled:opacity-40"
            disabled={busy || !input.trim()}
            type="submit"
          >
            {busy ? (
              <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ArrowUp aria-hidden className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </form>
    </div>
  )
}

function MessageBubble({ message }: { message: ChatMessage }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-foreground px-3 py-2 text-background text-sm">
          {message.content}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {message.steps.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-border/60 bg-card/30 px-3 py-2">
          {message.steps.map((step, index) => (
            <StepRow key={index} step={step} />
          ))}
        </div>
      )}

      {message.content && (
        <div className="max-w-[92%] whitespace-pre-wrap text-sm leading-relaxed">
          {message.content}
        </div>
      )}

      {message.streaming && !message.content && (
        <div className="flex items-center gap-2 text-muted-foreground text-xs">
          <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />
          Working…
        </div>
      )}

      {message.error && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive text-xs">
          <AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{message.error}</span>
        </div>
      )}
    </div>
  )
}

function StepRow({ step }: { step: AgentStep }) {
  if (step.kind === 'thinking') {
    return (
      <div className="flex items-start gap-2 text-muted-foreground text-xs">
        <Sparkles aria-hidden className="mt-0.5 h-3 w-3 shrink-0 opacity-70" />
        <span className="italic">{step.text}</span>
      </div>
    )
  }
  return (
    <div className="flex items-start gap-2 text-xs">
      <Wrench aria-hidden className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
      <span className="font-mono text-[11px] text-foreground/80">{step.toolName}</span>
      {step.ok ? (
        <Check aria-hidden className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
      ) : (
        <X aria-hidden className="mt-0.5 h-3 w-3 shrink-0 text-destructive" />
      )}
    </div>
  )
}
