'use client'

import { cn } from './../../../lib/utils'
import type { SidebarTab } from './tab-bar'

interface MobileTabBarProps {
  tabs: SidebarTab[]
  activeTab: string
  onTabPress: (id: string) => void
}

export function MobileTabBar({ tabs, activeTab, onTabPress }: MobileTabBarProps) {
  return (
    <div
      className="z-50 flex h-[3.75rem] shrink-0 gap-1 border-border/40 border-t bg-sidebar/95 px-2 text-sidebar-foreground backdrop-blur-md"
      style={{
        paddingBottom: 'min(env(safe-area-inset-bottom, 0px), 34px)',
      }}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id
        const icon = tab.mobileIcon ?? tab.icon
        return (
          <button
            className={cn(
              'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 transition-all duration-200',
              isActive
                ? 'bg-accent text-foreground shadow-sm ring-1 ring-border/50'
                : 'text-muted-foreground active:bg-accent/40',
            )}
            key={tab.id}
            onClick={() => onTabPress(tab.id)}
            type="button"
          >
            {icon ? (
              <span className="flex h-5 w-5 items-center justify-center [&_svg]:h-5 [&_svg]:w-5">
                {icon}
              </span>
            ) : (
              <span className="font-semibold text-xs">{tab.label.charAt(0)}</span>
            )}
            <span className="max-w-full truncate font-medium text-[10px] leading-tight">
              {tab.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
