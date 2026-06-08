'use client'

import { SettingsPanel } from '@pascal-app/editor'

export function SettingsPanelHost() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <SettingsPanel />
    </div>
  )
}
