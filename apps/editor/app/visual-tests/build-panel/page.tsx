'use client'

import { BuildPanel } from '@/components/build-panel'

export default function BuildPanelVisualPage() {
  return (
    <main className="h-screen w-[430px] overflow-hidden bg-background text-foreground">
      <div className="flex h-full min-h-0 flex-col border-border/60 border-r">
        <BuildPanel />
      </div>
    </main>
  )
}
