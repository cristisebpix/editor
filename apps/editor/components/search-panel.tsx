'use client'

import { useCommandPalette } from '@pascal-app/editor'
import { Search } from 'lucide-react'

const QUICK_COMMANDS = [
  { label: 'Wall tool', hint: 'Draw walls' },
  { label: 'Stair tool', hint: 'Place stairs' },
  { label: 'Door tool', hint: 'Place doors' },
  { label: 'Window tool', hint: 'Place windows' },
  { label: 'Item tool', hint: 'Place furniture' },
  { label: 'Material paint', hint: 'Paint surfaces' },
  { label: 'Zone tool', hint: 'Draw zones' },
  { label: 'Undo', hint: 'Ctrl+Z' },
  { label: 'Enter preview', hint: 'Presentation mode' },
]

export function SearchPanel() {
  const setOpen = useCommandPalette((s) => s.setOpen)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-2">
      <p className="text-muted-foreground text-xs leading-relaxed">
        Search tools, levels, and actions. Same as Pascal&apos;s search rail — powered by the
        built-in command palette.
      </p>
      <button
        className="flex w-full items-center gap-3 rounded-xl border border-border/60 bg-card/80 px-4 py-3 text-left shadow-sm transition-colors hover:bg-accent/50"
        onClick={() => setOpen(true)}
        type="button"
      >
        <Search aria-hidden className="h-5 w-5 text-muted-foreground" />
        <span className="flex-1">
          <span className="block font-medium text-sm">Search commands…</span>
          <span className="text-muted-foreground text-xs">
            <kbd className="rounded border border-border/60 bg-muted px-1">Ctrl</kbd>+
            <kbd className="rounded border border-border/60 bg-muted px-1">K</kbd>
          </span>
        </span>
      </button>
      <div>
        <p className="mb-2 font-medium text-[11px] text-muted-foreground uppercase tracking-wide">
          Try searching for
        </p>
        <ul className="space-y-1.5">
          {QUICK_COMMANDS.map((cmd) => (
            <li key={cmd.label}>
              <button
                className="w-full rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent/50"
                onClick={() => {
                  setOpen(true)
                  useCommandPalette.getState().setInputValue(cmd.label.split(' ')[0] ?? '')
                }}
                type="button"
              >
                <span className="font-medium">{cmd.label}</span>
                <span className="ml-2 text-muted-foreground text-xs">{cmd.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
