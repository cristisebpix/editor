'use client'

import type { ReactNode } from 'react'
import { cn } from './../../../lib/utils'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../primitives/tooltip'

/** Width of the v2 icon rail — keep in sync with `editor-layout-v2` resize math. */
export const SIDEBAR_RAIL_WIDTH_PX = 76

export type SidebarTab = {
  id: string
  label: string
  /** Short subtitle under the label in the panel header. */
  description?: string
  mobileDefaultSnap?: number
  mobileIcon?: ReactNode
  /** Desktop icon shown in the vertical rail (v2 layout). */
  icon?: ReactNode
}

interface TabBarProps {
  tabs: SidebarTab[]
  activeTab: string
  onTabChange: (id: string) => void
}

export function TabBar({ tabs, activeTab, onTabChange }: TabBarProps) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 border-border/40 border-b bg-sidebar/80 px-2 backdrop-blur-sm">
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id
        return (
          <button
            className={cn(
              'flex h-8 items-center gap-1.5 rounded-lg px-2.5 font-medium text-xs transition-all duration-200',
              isActive
                ? 'bg-accent text-foreground shadow-sm ring-1 ring-border/50'
                : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
            )}
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            type="button"
          >
            {tab.icon ? (
              <span className="flex h-4 w-4 shrink-0 items-center justify-center [&_svg]:h-4 [&_svg]:w-4">
                {tab.icon}
              </span>
            ) : null}
            <span>{tab.label}</span>
          </button>
        )
      })}
    </div>
  )
}

interface IconRailProps {
  tabs: SidebarTab[]
  /** Highlighted tab. Stays highlighted while the panel is collapsed. */
  activeTab: string
  /** True when the panel beside the rail is collapsed. */
  collapsed: boolean
  /** Clicking a rail icon: switch tab, or toggle the panel (see layout). */
  onIconClick: (id: string) => void
  /** Optional slot above tab buttons (e.g. Back to projects). */
  topSlot?: ReactNode
}

function RailTabIcon({ tab, showActive }: { tab: SidebarTab; showActive: boolean }) {
  if (tab.icon) {
    return (
      <span
        className={cn(
          'flex h-5 w-5 shrink-0 items-center justify-center transition-colors duration-200 [&_svg]:h-5 [&_svg]:w-5',
          showActive ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground',
        )}
      >
        {tab.icon}
      </span>
    )
  }
  return (
    <span
      className={cn(
        'flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-semibold text-[11px] transition-colors',
        showActive
          ? 'bg-foreground/10 text-foreground'
          : 'bg-muted text-muted-foreground group-hover:text-foreground',
      )}
    >
      {tab.label.charAt(0)}
    </span>
  )
}

/**
 * Vertical icon rail for the v2 left column. Shows icon + short label so tabs
 * are identifiable without hovering.
 */
export function IconRail({ tabs, activeTab, collapsed, onIconClick, topSlot }: IconRailProps) {
  return (
    <TooltipProvider delayDuration={400}>
      <div
        className="flex h-full shrink-0 flex-col items-stretch gap-0.5 border-border/40 border-r bg-gradient-to-b from-sidebar via-sidebar to-sidebar/95 px-1.5 py-2.5 shadow-[inset_-1px_0_0_rgba(255,255,255,0.04)]"
        style={{ width: SIDEBAR_RAIL_WIDTH_PX }}
      >
        {topSlot ? (
          <div className="mb-1.5 flex w-full flex-col items-stretch border-border/40 border-b pb-2">
            {topSlot}
          </div>
        ) : null}
        <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {tabs.map((tab) => {
          const showActive = activeTab === tab.id && !collapsed
          return (
            <Tooltip key={tab.id}>
              <TooltipTrigger asChild>
                <button
                  className={cn(
                    'group relative flex w-full flex-col items-center gap-1 rounded-xl px-1 py-2 transition-all duration-200',
                    showActive
                      ? 'bg-accent text-foreground shadow-sm ring-1 ring-border/60'
                      : 'text-muted-foreground hover:bg-accent/45 hover:text-foreground',
                  )}
                  onClick={() => onIconClick(tab.id)}
                  type="button"
                >
                  {showActive && (
                    <span
                      aria-hidden
                      className="absolute top-2 bottom-2 left-0 w-0.5 rounded-full bg-foreground/80"
                    />
                  )}
                  <RailTabIcon showActive={showActive} tab={tab} />
                  <span
                    className={cn(
                      'max-w-full text-center font-medium text-[10px] leading-tight tracking-tight',
                      showActive ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground',
                    )}
                  >
                    {tab.label}
                  </span>
                </button>
              </TooltipTrigger>
              <TooltipContent className="text-xs" side="right">
                {tab.label}
              </TooltipContent>
            </Tooltip>
          )
        })}
        </div>
      </div>
    </TooltipProvider>
  )
}

/** Header above panel content — reinforces which section is open. */
export function SidebarPanelHeader({ tab }: { tab?: SidebarTab }) {
  if (!tab) return null
  return (
    <div className="flex shrink-0 items-center gap-2.5 border-border/40 border-b bg-sidebar/50 px-4 py-3">
      {tab.icon ? (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-foreground ring-1 ring-border/50 [&_svg]:h-4 [&_svg]:w-4">
          {tab.icon}
        </span>
      ) : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent font-semibold text-sm">
          {tab.label.charAt(0)}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-foreground text-sm tracking-tight">{tab.label}</p>
        {tab.description ? (
          <p className="truncate text-[11px] text-muted-foreground">{tab.description}</p>
        ) : null}
      </div>
    </div>
  )
}
