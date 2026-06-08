'use client'

import { Editor, type SaveStatus, type SceneGraph } from '@pascal-app/editor'
import { SidebarBackButton } from '@/components/sidebar-back-button'
import { useCallback, useState } from 'react'
import { DemoCameraBootstrap } from '@/components/demo-camera-bootstrap'
import { EditorDefaults } from '@/components/editor-defaults'
import { MaterialPaintModeSync } from '@/components/material-paint-mode-sync'
import { PerformanceGuard } from '@/components/performance-guard'
import { StartWithWallTool } from '@/components/start-with-wall-tool'
import {
  CommunityViewerToolbarLeft,
  CommunityViewerToolbarRight,
} from '@/components/viewer-toolbar'
import { EDITOR_SIDEBAR_TABS } from '@/lib/sidebar-tabs'
import {
  fetchStarterScene,
  type ProjectLoadMode,
  rememberLastProject,
  resolveInitialScene,
} from '@/lib/demo-scene'
import { getStarterProject } from '@/lib/starter-projects'

const PROJECT_ID = 'local-editor'

export function EditorHome({
  loadMode,
  demoId,
}: {
  loadMode: ProjectLoadMode
  demoId?: string
}) {
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  const starter = demoId ? getStarterProject(demoId) : undefined
  const title = starter
    ? starter.name
    : loadMode === 'starter'
      ? 'Two-bedroom starter'
      : loadMode === 'local'
        ? 'My workspace'
        : 'Untitled project'

  const loadInitialScene = useCallback(async (): Promise<SceneGraph | null> => {
    if (demoId) {
      const scene = await fetchStarterScene(demoId)
      if (scene) {
        rememberLastProject(`starter:${demoId}`)
        return scene
      }
    }
    return resolveInitialScene(loadMode)
  }, [loadMode, demoId])

  const handleDirty = useCallback(() => {
    rememberLastProject('local')
  }, [])

  return (
    <div className="relative h-screen w-screen">
      <Editor
        layoutVersion="v2"
        onDirty={handleDirty}
        onLoad={loadInitialScene}
        onSaveStatusChange={setSaveStatus}
        projectId={PROJECT_ID}
        sidebarRailTop={<SidebarBackButton />}
        sidebarTabs={EDITOR_SIDEBAR_TABS}
        viewerToolbarLeft={<CommunityViewerToolbarLeft />}
        viewerToolbarRight={
          <CommunityViewerToolbarRight saveControls={{ saveStatus, title }} />
        }
      />
      <DemoCameraBootstrap />
      <EditorDefaults />
      {loadMode === 'blank' ? <StartWithWallTool /> : null}
      <MaterialPaintModeSync />
      <PerformanceGuard />
    </div>
  )
}
