import { EditorHome } from '@/components/editor-home'
import type { ProjectLoadMode } from '@/lib/demo-scene'

function parseLoadMode(load: string | undefined): ProjectLoadMode {
  if (load === 'starter') return 'starter'
  if (load === 'local') return 'local'
  if (load === 'blank') return 'blank'
  return 'auto'
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ load?: string; demo?: string }>
}) {
  const { load, demo } = await searchParams
  return <EditorHome demoId={demo} loadMode={parseLoadMode(load)} />
}
