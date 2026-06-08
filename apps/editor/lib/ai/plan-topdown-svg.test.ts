// @ts-expect-error — bun:test is provided by the Bun runtime.
import { describe, expect, test } from 'bun:test'
import { extractDesignIntent } from './design-intent'
import { planHomeWithQuality } from './design-quality'
import { renderPlanTopDownSvg, planTopDownDataUri, planTopDownSvgDataUri } from './plan-topdown-svg'

describe('planTopDownSvg', () => {
  test('renders SVG and data URI for a 3-bedroom plan', async () => {
    const intent = extractDesignIntent([
      { role: 'user', content: '3 bedroom house with backyard and pool' },
    ])
    const { plan } = planHomeWithQuality(
      [
        { type: 'living' },
        { type: 'kitchen' },
        { type: 'dining' },
        { type: 'bedroom' },
        { type: 'bedroom' },
        { type: 'bedroom' },
        { type: 'bathroom' },
      ],
      intent,
      { garden: true, pool: true },
    )
    const svg = renderPlanTopDownSvg(plan, intent)
    expect(svg).toContain('<svg')
    expect(svg).toContain('Living')
    expect(svg).toContain('Garden')
    const svgUri = planTopDownSvgDataUri(plan, intent)
    expect(svgUri.startsWith('data:image/svg+xml;base64,')).toBe(true)
    const pngUri = await planTopDownDataUri(plan, intent)
    expect(pngUri.startsWith('data:image/png;base64,')).toBe(true)
  })
})
