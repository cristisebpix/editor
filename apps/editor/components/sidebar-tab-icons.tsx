'use client'

import {
  Hammer,
  Layers,
  MessageSquare,
  Package,
  Search,
  Settings,
  Sofa,
  Sparkles,
  Wand2,
  Upload,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'

const iconClass = 'h-5 w-5 shrink-0'

function TabIcon({ Icon }: { Icon: LucideIcon }) {
  return <Icon aria-hidden className={iconClass} strokeWidth={1.75} />
}

export const sidebarTabIcons = {
  build: <TabIcon Icon={Hammer} />,
  furnish: <TabIcon Icon={Sofa} />,
  scene: <TabIcon Icon={Layers} />,
  items: <TabIcon Icon={Package} />,
  search: <TabIcon Icon={Search} />,
  studio: <TabIcon Icon={Sparkles} />,
  visualize: <TabIcon Icon={Wand2} />,
  chat: <TabIcon Icon={MessageSquare} />,
  settings: <TabIcon Icon={Settings} />,
  import: <TabIcon Icon={Upload} />,
} satisfies Record<string, ReactNode>
