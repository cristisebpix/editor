/** Compressed UI icons (WebP) under `/icons/`. */
export function uiIcon(filename: string): string {
  const base = filename.replace(/\.(png|webp|jpg|jpeg)$/i, '')
  return `/icons/${base}.webp`
}
