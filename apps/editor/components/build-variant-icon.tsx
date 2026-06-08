'use client'

import { getVariantCdnIcon } from '@/lib/pascal-variant-icons'
import { cn } from '@/lib/utils'
import Image from 'next/image'
import { useState } from 'react'

type BuildVariantIconProps = {
  variantId: string
  label: string
  fallbackSrc: string
  className?: string
}

function VariantSvg({ variantId }: { variantId: string }) {
  const stroke = 'currentColor'
  const fill = 'rgba(255,255,255,0.12)'

  switch (variantId) {
    case 'stair-straight':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <path d="M8 40h32M8 40V32h8V24h8V16h8V8h8" fill="none" stroke={stroke} strokeWidth="2" />
        </svg>
      )
    case 'stair-curved':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <path d="M10 38 Q38 38 38 12 L38 8" fill="none" stroke={stroke} strokeWidth="2" />
          <path d="M14 34h6M22 26h6M30 18h6" fill="none" stroke={stroke} strokeWidth="1.5" />
        </svg>
      )
    case 'stair-spiral':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <circle cx="24" cy="24" fill={fill} r="14" stroke={stroke} strokeWidth="2" />
          <path d="M24 24 L24 10 A14 14 0 0 1 36 20" fill="none" stroke={stroke} strokeWidth="2" />
        </svg>
      )
    case 'roof-gable':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <polygon fill={fill} points="24,8 42,28 6,28" stroke={stroke} strokeWidth="2" />
          <rect fill="none" height="12" stroke={stroke} strokeWidth="2" width="28" x="10" y="28" />
        </svg>
      )
    case 'roof-hip':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <polygon fill={fill} points="24,10 40,22 24,28 8,22" stroke={stroke} strokeWidth="2" />
          <rect fill="none" height="10" stroke={stroke} strokeWidth="2" width="24" x="12" y="28" />
        </svg>
      )
    case 'roof-shed':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <polygon fill={fill} points="8,18 40,10 40,28 8,28" stroke={stroke} strokeWidth="2" />
        </svg>
      )
    case 'roof-gambrel':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <polygon fill={fill} points="24,8 38,20 38,28 10,28 10,20" stroke={stroke} strokeWidth="2" />
        </svg>
      )
    case 'roof-dutch':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <polygon fill={fill} points="24,8 40,24 32,28 16,28 8,24" stroke={stroke} strokeWidth="2" />
        </svg>
      )
    case 'roof-mansard':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <polygon fill={fill} points="12,14 36,14 40,28 8,28" stroke={stroke} strokeWidth="2" />
        </svg>
      )
    case 'roof-flat':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill={fill} height="8" stroke={stroke} strokeWidth="2" width="32" x="8" y="18" />
          <rect fill="none" height="12" stroke={stroke} strokeWidth="2" width="28" x="10" y="26" />
        </svg>
      )
    case 'door-hinged':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill={fill} height="28" stroke={stroke} strokeWidth="2" width="18" x="14" y="10" />
          <circle cx="28" cy="24" fill={stroke} r="1.5" />
        </svg>
      )
    case 'door-double':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill={fill} height="28" stroke={stroke} strokeWidth="2" width="14" x="8" y="10" />
          <rect fill={fill} height="28" stroke={stroke} strokeWidth="2" width="14" x="26" y="10" />
        </svg>
      )
    case 'door-french':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill={fill} height="28" stroke={stroke} strokeWidth="2" width="30" x="9" y="10" />
          <line stroke={stroke} strokeWidth="1.5" x1="24" x2="24" y1="10" y2="38" />
          <line stroke={stroke} strokeWidth="1.5" x1="9" x2="39" y1="22" y2="22" />
        </svg>
      )
    case 'door-folding':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <path d="M10 10v28M18 10v28M26 10v28M34 10v28" stroke={stroke} strokeWidth="2" />
        </svg>
      )
    case 'door-pocket':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill="none" height="28" stroke={stroke} strokeWidth="2" width="30" x="9" y="10" />
          <rect fill={fill} height="26" stroke={stroke} strokeWidth="1.5" width="12" x="24" y="11" />
        </svg>
      )
    case 'door-sliding':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill="none" height="28" stroke={stroke} strokeWidth="2" width="32" x="8" y="10" />
          <rect fill={fill} height="24" stroke={stroke} strokeWidth="1.5" width="16" x="10" y="12" />
          <path d="M28 24h10" stroke={stroke} strokeWidth="2" />
        </svg>
      )
    case 'door-garage-sectional':
    case 'door-garage-rollup':
    case 'door-garage-tiltup':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill="none" height="26" stroke={stroke} strokeWidth="2" width="32" x="8" y="11" />
          {[14, 20, 26, 32].map((y) => (
            <line key={y} stroke={stroke} strokeWidth="1.5" x1="10" x2="38" y1={y} y2={y} />
          ))}
        </svg>
      )
    case 'door-barn':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <path d="M10 12h28v8H10z" fill={fill} stroke={stroke} strokeWidth="2" />
          <rect fill="none" height="20" stroke={stroke} strokeWidth="2" width="28" x="10" y="18" />
        </svg>
      )
    case 'window-fixed':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill={fill} height="24" stroke={stroke} strokeWidth="2" width="26" x="11" y="12" />
          <line stroke={stroke} strokeWidth="1.5" x1="24" x2="24" y1="12" y2="36" />
          <line stroke={stroke} strokeWidth="1.5" x1="11" x2="37" y1="24" y2="24" />
        </svg>
      )
    case 'window-sliding':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill="none" height="24" stroke={stroke} strokeWidth="2" width="28" x="10" y="12" />
          <rect fill={fill} height="20" stroke={stroke} width="12" x="12" y="14" />
          <rect fill={fill} height="20" stroke={stroke} width="12" x="26" y="14" />
        </svg>
      )
    case 'window-casement':
    case 'window-awning':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill={fill} height="24" stroke={stroke} strokeWidth="2" width="24" x="12" y="12" />
          <line stroke={stroke} strokeWidth="2" x1="12" x2="24" y1="12" y2="24" />
        </svg>
      )
    case 'window-single-hung':
    case 'window-double-hung':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill="none" height="24" stroke={stroke} strokeWidth="2" width="24" x="12" y="12" />
          <line stroke={stroke} strokeWidth="2" x1="12" x2="36" y1="24" y2="24" />
        </svg>
      )
    case 'window-louvered':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <rect fill="none" height="24" stroke={stroke} strokeWidth="2" width="24" x="12" y="12" />
          {[16, 20, 24, 28, 32].map((y) => (
            <line key={y} stroke={stroke} strokeWidth="1.5" x1="14" x2="34" y1={y} y2={y} />
          ))}
        </svg>
      )
    case 'window-bay':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <polygon fill={fill} points="24,10 38,38 10,38" stroke={stroke} strokeWidth="2" />
        </svg>
      )
    case 'window-bow':
      return (
        <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
          <path d="M12 38 Q24 8 36 38 Z" fill={fill} stroke={stroke} strokeWidth="2" />
        </svg>
      )
    default:
      if (variantId.startsWith('fence-')) {
        const isPrivacy = variantId.includes('privacy')
        const isRail = variantId.includes('rail')
        const isFloat = variantId.includes('float')
        if (isPrivacy) {
          return (
            <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
              <line stroke={stroke} strokeWidth="2" x1="8" x2="40" y1="38" y2="38" />
              <rect fill={fill} height="22" stroke={stroke} strokeWidth="1.5" width="6" x="10" y="14" />
              <rect fill={fill} height="22" stroke={stroke} strokeWidth="1.5" width="6" x="21" y="14" />
              <rect fill={fill} height="22" stroke={stroke} strokeWidth="1.5" width="6" x="32" y="14" />
              {isFloat ? (
                <line stroke={stroke} strokeDasharray="3 2" strokeWidth="1.5" x1="6" x2="42" y1="42" y2="42" />
              ) : null}
            </svg>
          )
        }
        if (isRail) {
          return (
            <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
              <line stroke={stroke} strokeWidth="2" x1="8" x2="40" y1="38" y2="38" />
              <line stroke={stroke} strokeWidth="2" x1="12" x2="12" y1="38" y2="14" />
              <line stroke={stroke} strokeWidth="2" x1="36" x2="36" y1="38" y2="14" />
              <line stroke={stroke} strokeWidth="2" x1="8" x2="40" y1="22" y2="22" />
              <line stroke={stroke} strokeWidth="2" x1="8" x2="40" y1="14" y2="14" />
              {isFloat ? (
                <line stroke={stroke} strokeDasharray="3 2" strokeWidth="1.5" x1="6" x2="42" y1="42" y2="42" />
              ) : null}
            </svg>
          )
        }
        return (
          <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
            <line stroke={stroke} strokeWidth="2" x1="8" x2="40" y1="38" y2="38" />
            <line stroke={stroke} strokeWidth="2" x1="12" x2="12" y1="38" y2="18" />
            <line stroke={stroke} strokeWidth="2" x1="20" x2="20" y1="38" y2="16" />
            <line stroke={stroke} strokeWidth="2" x1="28" x2="28" y1="38" y2="18" />
            <line stroke={stroke} strokeWidth="2" x1="36" x2="36" y1="38" y2="16" />
          </svg>
        )
      }
      if (variantId.startsWith('column-')) {
        const preset = variantId.replace('column-', '')
        if (preset.includes('Frame') || preset.includes('Brace') || preset.includes('Strut')) {
          return (
            <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
              <path d="M24 8 L12 38 M24 8 L36 38 M12 38 L36 38" fill="none" stroke={stroke} strokeWidth="2" />
            </svg>
          )
        }
        if (preset.includes('Pillar') || preset === 'bulgedPillar' || preset === 'hourglassPillar') {
          return (
            <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
              <ellipse cx="24" cy="24" fill={fill} rx="8" ry="14" stroke={stroke} strokeWidth="2" />
            </svg>
          )
        }
        return (
          <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
            <rect fill={fill} height="28" rx="2" stroke={stroke} strokeWidth="2" width="10" x="19" y="10" />
            <rect fill="none" height="4" stroke={stroke} strokeWidth="2" width="16" x="16" y="36" />
            <rect fill="none" height="4" stroke={stroke} strokeWidth="2" width="14" x="17" y="6" />
          </svg>
        )
      }
      if (variantId.startsWith('roof-')) {
        const kind = variantId.replace('roof-', '')
        if (kind === 'chimney') {
          return (
            <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
              <rect fill={fill} height="22" stroke={stroke} strokeWidth="2" width="10" x="19" y="14" />
              <rect fill="none" height="6" stroke={stroke} strokeWidth="2" width="6" x="21" y="6" />
            </svg>
          )
        }
        if (kind === 'skylight') {
          return (
            <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
              <polygon fill={fill} points="24,10 40,28 8,28" stroke={stroke} strokeWidth="2" />
              <rect fill={stroke} height="8" opacity="0.5" width="12" x="18" y="18" />
            </svg>
          )
        }
        if (kind === 'dormer') {
          return (
            <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
              <polygon fill={fill} points="24,12 36,24 12,24" stroke={stroke} strokeWidth="2" />
              <rect fill="none" height="12" stroke={stroke} strokeWidth="2" width="14" x="17" y="24" />
            </svg>
          )
        }
        if (kind === 'solar-panel') {
          return (
            <svg aria-hidden className="h-10 w-10" viewBox="0 0 48 48">
              <polygon fill={fill} points="24,10 40,28 8,28" stroke={stroke} strokeWidth="2" />
              <line stroke="#38bdf8" strokeWidth="2" x1="14" x2="34" y1="22" y2="22" />
              <line stroke="#38bdf8" strokeWidth="2" x1="16" x2="32" y1="26" y2="26" />
            </svg>
          )
        }
      }
      return null
  }
}

/** Distinct tile art per variant (CDN when available, else SVG). */
export function BuildVariantIcon({ variantId, label, fallbackSrc, className }: BuildVariantIconProps) {
  const cdnSrc = getVariantCdnIcon(variantId)
  const [cdnFailed, setCdnFailed] = useState(!cdnSrc)

  if (cdnSrc && !cdnFailed) {
    return (
      <Image
        alt=""
        className={cn('h-14 w-14 object-contain', className)}
        height={56}
        onError={() => setCdnFailed(true)}
        src={cdnSrc}
        width={56}
      />
    )
  }

  const svg = VariantSvg({ variantId })
  if (svg) {
    return (
      <span
        className={cn(
          'flex h-14 w-14 items-center justify-center text-muted-foreground',
          className,
        )}
      >
        {svg}
      </span>
    )
  }

  return (
    <Image
      alt=""
      className={cn('h-14 w-14 object-contain', className)}
      height={56}
      src={fallbackSrc}
      width={56}
    />
  )
}
