import { useId } from 'react'

export type AgentBadgeSize = 'xs' | 'sm' | 'md' | 'lg'

interface EstimatorAgentBadgeProps {
  size?: AgentBadgeSize
  label?: string
  showLabel?: boolean
  thinking?: boolean
  className?: string
}

const SIZE_MAP: Record<AgentBadgeSize, { circle: string; svg: number; pill: string }> = {
  xs: { circle: 'h-7 w-7', svg: 22, pill: 'text-[10px] px-2 py-0.5 -mt-1.5' },
  sm: { circle: 'h-10 w-10', svg: 30, pill: 'text-[11px] px-2.5 py-0.5 -mt-2' },
  md: { circle: 'h-14 w-14', svg: 42, pill: 'text-xs px-3.5 py-0.5 -mt-2.5' },
  lg: { circle: 'h-[72px] w-[72px]', svg: 54, pill: 'text-[13px] px-4 py-1 -mt-3' },
}

export function EstimatorAgentBadge({
  size = 'md',
  label = 'Mandor',
  showLabel = false,
  thinking = false,
  className = '',
}: EstimatorAgentBadgeProps) {
  const uid = useId().replace(/:/g, '')
  const cfg = SIZE_MAP[size]
  const gradId = `mandor-glow-${uid}`
  const helmId = `mandor-helm-${uid}`

  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      <div
        className={`relative flex items-center justify-center rounded-full bg-[#0F1115] ring-1 ring-black/15 shadow-lg shadow-black/10 ${cfg.circle} ${
          thinking ? 'ring-[#2563EB]/60' : ''
        }`}
      >
        {thinking && (
          <span
            aria-hidden="true"
            className="absolute -inset-1 animate-ping rounded-full bg-[#2563EB]/20"
          />
        )}
        <svg
          width={cfg.svg}
          height={cfg.svg}
          viewBox="0 0 64 64"
          fill="none"
          className={thinking ? 'animate-[agent-float_2.2s_ease-in-out_infinite]' : ''}
        >
          <defs>
            <radialGradient id={gradId} cx="38%" cy="32%" r="72%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="48%" stopColor="#E0F2FE" />
              <stop offset="76%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#FDE047" />
            </radialGradient>
            <linearGradient id={helmId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#06B6D4" />
            </linearGradient>
          </defs>

          {/* Soft ambient halo */}
          <circle cx="32" cy="34" r="22" fill={`url(#${gradId})`} opacity="0.16" />

          {/* Glowing organic contractor spirit body */}
          <path
            d="M17 31C16 20 25 14 35 17C46 20 51 28 49 38C47 47 37 51 26 49C18 47 17.5 39 17 31Z"
            fill={`url(#${gradId})`}
          />

          {/* Minimalist contractor safety helmet crown & brim */}
          <path
            d="M18 25C19.5 15.5 27 11 35 12.5C43 14 48 19.5 48.5 26.5L18 25Z"
            fill={`url(#${helmId})`}
            opacity="0.92"
          />
          <rect
            x="15.5"
            y="24"
            width="35"
            height="3.4"
            rx="1.7"
            transform="rotate(3 15.5 24)"
            fill="#60A5FA"
          />
          {/* Helmet center ridge */}
          <path
            d="M31 12.5C32.5 12 34.5 12.2 35.8 13L34.6 24.5H30L31 12.5Z"
            fill="#DBEAFE"
            opacity="0.7"
          />

          {/* Expressive capsule eyes */}
          <g className="origin-center animate-[agent-blink_4.4s_ease-in-out_infinite]">
            <rect
              x="26.5"
              y="30.5"
              width="4.2"
              height="9.2"
              rx="2.1"
              transform="rotate(-4 26.5 30.5)"
              fill="#0F1115"
            />
            <rect
              x="35.2"
              y="31.2"
              width="4.2"
              height="9.2"
              rx="2.1"
              transform="rotate(-4 35.2 31.2)"
              fill="#0F1115"
            />
          </g>
        </svg>
      </div>

      {showLabel && (
        <span
          className={`relative z-10 rounded-full border border-white/10 bg-[#1F2229] font-bold tracking-tight text-white shadow-md ${cfg.pill}`}
        >
          {label}
        </span>
      )}
    </div>
  )
}
