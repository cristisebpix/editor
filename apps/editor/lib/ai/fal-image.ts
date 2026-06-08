/**
 * FAL image client for the Visualize feature (Nano Banana / Gemini Flash Image).
 *
 * Two entry points mirror FAL's two endpoints:
 *   - `generateImage` → text-to-image  (`fal-ai/nano-banana`)
 *   - `editImage`     → image-to-image (`fal-ai/nano-banana/edit`)
 *
 * `editImage` accepts reference images either as hosted URLs or base64 data
 * URIs, which lets the client send a freshly rendered floor-plan PNG without a
 * separate upload step.
 */

const FAL_BASE = 'https://fal.run'
const DEFAULT_MODEL = 'fal-ai/nano-banana'

export interface FalImageResult {
  url: string
  width?: number
  height?: number
  description?: string
}

export interface FalImageOptions {
  signal?: AbortSignal
  /** FAL aspect ratio, e.g. "16:9", "1:1", "4:3". */
  aspectRatio?: string
  outputFormat?: 'jpeg' | 'png' | 'webp'
  seed?: number
}

function resolveApiKey(): string | undefined {
  const key = process.env.FAL_KEY?.trim() || process.env.FAL_API_KEY?.trim()
  return key && key.length > 0 ? key : undefined
}

export function isImageConfigured(): boolean {
  return Boolean(resolveApiKey())
}

function resolveModel(): string {
  return process.env.PASCAL_VISUALIZE_MODEL?.trim() || DEFAULT_MODEL
}

interface FalImageResponse {
  images?: Array<{ url?: string; width?: number; height?: number }>
  description?: string
}

async function callFal(
  path: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<FalImageResult> {
  const key = resolveApiKey()
  if (!key) {
    throw new Error('FAL_KEY is not set. Add it to apps/editor .env.local to enable Visualize.')
  }

  const response = await fetch(`${FAL_BASE}/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Key ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal,
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`FAL image request failed (${response.status}): ${detail.slice(0, 500)}`)
  }

  const raw = (await response.json()) as FalImageResponse
  const first = raw.images?.[0]
  if (!first?.url) {
    throw new Error(`FAL image response had no image: ${JSON.stringify(raw).slice(0, 300)}`)
  }
  return {
    url: first.url,
    width: first.width,
    height: first.height,
    description: raw.description,
  }
}

export async function generateImage(
  prompt: string,
  options: FalImageOptions = {},
): Promise<FalImageResult> {
  return callFal(
    resolveModel(),
    {
      prompt,
      num_images: 1,
      output_format: options.outputFormat ?? 'jpeg',
      ...(options.aspectRatio ? { aspect_ratio: options.aspectRatio } : {}),
      ...(options.seed !== undefined ? { seed: options.seed } : {}),
    },
    options.signal,
  )
}

export async function editImage(
  prompt: string,
  imageUrls: string[],
  options: FalImageOptions = {},
): Promise<FalImageResult> {
  if (imageUrls.length === 0) {
    throw new Error('editImage requires at least one reference image.')
  }
  return callFal(
    `${resolveModel()}/edit`,
    {
      prompt,
      image_urls: imageUrls,
      num_images: 1,
      output_format: options.outputFormat ?? 'jpeg',
      ...(options.aspectRatio ? { aspect_ratio: options.aspectRatio } : {}),
      ...(options.seed !== undefined ? { seed: options.seed } : {}),
    },
    options.signal,
  )
}
