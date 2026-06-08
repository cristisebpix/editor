# Sync fonts (from GitHub) and UI icons (from editor.pascal.app CDN) into apps/editor.
# Run from frontend/pascal-editor:
#   powershell -File scripts/sync-pascal-assets.ps1
#   node scripts/compress-ui-icons.mjs
#   node scripts/replace-icon-paths.mjs

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$fontDir = Join-Path $root 'apps/editor/app/fonts'
$iconDir = Join-Path $root 'apps/editor/public/icons'

New-Item -ItemType Directory -Force -Path $fontDir, $iconDir | Out-Null

Write-Host 'Downloading fonts from pascalorg/editor (GitHub)...'
@('GeistVF.woff', 'GeistMonoVF.woff') | ForEach-Object {
  $url = "https://raw.githubusercontent.com/pascalorg/editor/main/apps/editor/app/fonts/$_"
  Invoke-WebRequest -Uri $url -OutFile (Join-Path $fontDir $_) -UseBasicParsing
}

$icons = @(
  'building.png', 'blueprint.png', 'room.png', 'wallcut.png', 'walllow.png',
  'level.png', 'settings.png', 'couch.png', 'kitchen.png', 'mesh.png',
  'floorplan.png', 'rotate.png', 'topview.png', 'wall.png', 'window.png',
  'door.png', 'floor.png', 'roof.png', 'stairs.png', 'site.png', 'zone.png',
  'item.png', 'column.png', 'ceiling.png', 'fence.png', 'elevator.png',
  'shelf.png', 'tree.png', 'appliance.png', 'bathroom.png', 'spawn-point.svg',
  'furniture.png', 'select.png', 'stair.png'
)

Write-Host "Downloading $($icons.Count) base icons from editor.pascal.app..."
$missing = @()
foreach ($name in $icons) {
  $out = Join-Path $iconDir $name
  if ($name -eq 'spawn-point.svg' -and (Test-Path $out)) { continue }
  try {
    Invoke-WebRequest -Uri "https://editor.pascal.app/icons/$name" -OutFile $out -UseBasicParsing
  } catch {
    $missing += $name
    Write-Warning "Missing on CDN: $name"
  }
}

$furniture = Join-Path $iconDir 'furniture.png'
$couch = Join-Path $iconDir 'couch.png'
if (-not (Test-Path $furniture) -and (Test-Path $couch)) {
  Copy-Item $couch $furniture
}

$stairs = Join-Path $iconDir 'stairs.png'
$stair = Join-Path $iconDir 'stair.png'
if (-not (Test-Path $stair) -and (Test-Path $stairs)) {
  Copy-Item $stairs $stair
}

if ($missing.Count -gt 0) {
  Write-Host "Missing $($missing.Count) icon(s)."
}

Write-Host 'Done. Next: node scripts/compress-ui-icons.mjs'
