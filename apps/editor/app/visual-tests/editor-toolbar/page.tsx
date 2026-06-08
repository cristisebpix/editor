'use client'

import { CommunityViewerToolbarLeft, CommunityViewerToolbarRight } from '@/components/viewer-toolbar'

export default function EditorToolbarVisualPage() {
  return (
    <main className="flex h-screen w-screen flex-col bg-zinc-950 text-foreground">
      <section className="relative flex-1 overflow-hidden bg-gradient-to-br from-zinc-100 via-zinc-200 to-zinc-300 dark:from-zinc-950 dark:via-zinc-900 dark:to-zinc-800">
        <div className="absolute top-4 left-4">
          <CommunityViewerToolbarLeft />
        </div>
        <div className="absolute top-4 right-4" data-testid="editor-toolbar-right">
          <CommunityViewerToolbarRight
            saveControls={{
              saveStatus: 'saved',
              title: 'Toolbar visual check',
            }}
          />
        </div>
      </section>
    </main>
  )
}
