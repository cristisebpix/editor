import { BuildPanelHost } from '@/components/build-panel-host'
import { ChatPanelHost } from '@/components/chat-panel-host'
import { ItemsPanelHost } from '@/components/items-panel-host'
import { SearchPanelHost } from '@/components/search-panel-host'
import { SettingsPanelHost } from '@/components/settings-panel-host'
import { StudioPanelHost } from '@/components/studio-panel-host'
import { VisualizePanelHost } from '@/components/visualize-panel-host'
import { ImportPanelHost } from '@/components/import-panel-host'
import { sidebarTabIcons } from '@/components/sidebar-tab-icons'
import type { SidebarTab } from '@pascal-app/editor'
import type { ComponentType } from 'react'

export type EditorSidebarTab = SidebarTab & { component: ComponentType }

/** Sidebar tabs aligned with Pascal community rails (OSS implementations). */
export const EDITOR_SIDEBAR_TABS: EditorSidebarTab[] = [
  {
    id: 'build',
    label: 'Build',
    description: 'Walls, roof, doors & structure',
    icon: sidebarTabIcons.build,
    mobileIcon: sidebarTabIcons.build,
    component: BuildPanelHost,
    mobileDefaultSnap: 0.55,
  },
  {
    id: 'items',
    label: 'Items',
    description: 'Catalog & placement',
    icon: sidebarTabIcons.furnish,
    mobileIcon: sidebarTabIcons.furnish,
    component: ItemsPanelHost,
    mobileDefaultSnap: 0.5,
  },
  {
    id: 'site',
    label: 'Scene',
    description: 'Levels & hierarchy',
    icon: sidebarTabIcons.scene,
    mobileIcon: sidebarTabIcons.scene,
    component: () => null,
    mobileDefaultSnap: 0.5,
  },
  {
    id: 'search',
    label: 'Search',
    description: 'Commands & tools',
    icon: sidebarTabIcons.search,
    mobileIcon: sidebarTabIcons.search,
    component: SearchPanelHost,
    mobileDefaultSnap: 0.45,
  },
  {
    id: 'studio',
    label: 'Studio',
    description: 'Preview & presentation',
    icon: sidebarTabIcons.studio,
    mobileIcon: sidebarTabIcons.studio,
    component: StudioPanelHost,
    mobileDefaultSnap: 0.45,
  },
  {
    id: 'visualize',
    label: 'Visualize',
    description: 'AI floor-plan & room renders',
    icon: sidebarTabIcons.visualize,
    mobileIcon: sidebarTabIcons.visualize,
    component: VisualizePanelHost,
    mobileDefaultSnap: 0.5,
  },
  {
    id: 'import',
    label: 'Import',
    description: 'AI 2D to 3D floor plan',
    icon: sidebarTabIcons.import,
    mobileIcon: sidebarTabIcons.import,
    component: ImportPanelHost,
    mobileDefaultSnap: 0.5,
  },
  {
    id: 'ai',
    label: 'Chat',
    description: 'AI assist (3dhome)',
    icon: sidebarTabIcons.chat,
    mobileIcon: sidebarTabIcons.chat,
    component: ChatPanelHost,
    mobileDefaultSnap: 0.45,
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Save, import, export',
    icon: sidebarTabIcons.settings,
    mobileIcon: sidebarTabIcons.settings,
    component: SettingsPanelHost,
    mobileDefaultSnap: 0.5,
  },
]
