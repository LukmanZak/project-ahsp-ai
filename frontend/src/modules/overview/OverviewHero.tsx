import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { ArrowRight, Home } from 'lucide-react'
import type { PreviewRow } from '../m1_ahsp/Preview3DModal'

const OverviewHeroCanvas = lazy(() => import('./OverviewHeroCanvas'))

/** Lightweight footprint estimate so OverviewHero stays free of Three.js imports on initial paint. */
function estimateHeroStats(rows: PreviewRow[]): { stories: 1 | 2; approxArea: number } {
  let floorArea = 0
  let concreteVol = 0
  let hasSlabFormwork = false
  for (const r of rows) {
    const n = r.item.name.toLowerCase()
    const u = r.item.unit.toLowerCase()
    if ((n.includes('lantai') || n.includes('keramik') || n.includes('granit') || n.includes('plafon')) && u === 'm2' && !n.includes('plint') && !n.includes('paving')) {
      floorArea = Math.max(floorArea, r.volume)
    }
    if (n.includes('bekisting') && (n.includes('balok') || n.includes('pelat'))) {
      hasSlabFormwork = true
    }
    if (n.includes('beton') && u === 'm3') {
      concreteVol += r.volume
    }
  }
  const stories: 1 | 2 = hasSlabFormwork || (floorArea >= 75 && concreteVol >= 15) ? 2 : 1
  const perFloor = stories === 2 && floorArea > 0 ? floorArea / 2 : floorArea
  const W = perFloor <= 0 ? 8.0 : Math.min(10.6, Math.max(7.6, Math.sqrt(perFloor * 1.25)))
  const D = perFloor <= 0 ? 10.0 : Math.min(12.6, Math.max(9.6, W * 1.25))
  return { stories, approxArea: Math.round(W * D * stories) }
}

export interface OverviewHeroProps {
  projectName: string
  regionName: string
  previewRows: PreviewRow[]
  grandTotalNumber: number
  catalogCount: number
  onOpenModule: (mod: 'm1' | 'm2' | 'm3' | 'm4') => void
  onOpen3DStudio: () => void
}

// Static default architectural showcase used when no RAB project is active yet
const SHOWCASE_PREVIEW_ROWS: PreviewRow[] = [
  {
    id: 'sc-pondasi',
    volume: 14,
    item: {
      code: 'A.3.2.1.2',
      category: 'Pekerjaan Pondasi',
      name: 'Pondasi batu kali 1:4',
      unit: 'm3',
      regulation_ref: 'AHSP',
      aliases: [],
      components: [],
    },
  },
  {
    id: 'sc-beton',
    volume: 10,
    item: {
      code: 'A.4.1.1.8',
      category: 'Pekerjaan Beton',
      name: 'Cor beton struktur K-250',
      unit: 'm3',
      regulation_ref: 'AHSP',
      aliases: [],
      components: [],
    },
  },
  {
    id: 'sc-dinding',
    volume: 95,
    item: {
      code: 'A.4.4.1.9',
      category: 'Pekerjaan Dinding',
      name: 'Pasangan dinding bata merah 1:4',
      unit: 'm2',
      regulation_ref: 'AHSP',
      aliases: [],
      components: [],
    },
  },
  {
    id: 'sc-cat',
    volume: 120,
    item: {
      code: 'A.4.7.1.11',
      category: 'Pekerjaan Pengecatan & Plafon',
      name: 'Pengecatan tembok eksterior weathershield',
      unit: 'm2',
      regulation_ref: 'AHSP',
      aliases: [],
      components: [],
    },
  },
  {
    id: 'sc-lantai',
    volume: 45,
    item: {
      code: 'A.4.4.3.36',
      category: 'Pekerjaan Lantai & Keramik',
      name: 'Lantai granit 60x60',
      unit: 'm2',
      regulation_ref: 'AHSP',
      aliases: [],
      components: [],
    },
  },
  {
    id: 'sc-plafon',
    volume: 45,
    item: {
      code: 'A.4.5.1.7',
      category: 'Pekerjaan Pengecatan & Plafon',
      name: 'Plafon gypsum 9mm rangka hollow',
      unit: 'm2',
      regulation_ref: 'AHSP',
      aliases: [],
      components: [],
    },
  },
  {
    id: 'sc-atap',
    volume: 62,
    item: {
      code: 'A.4.2.1.22',
      category: 'Pekerjaan Atap',
      name: 'Penutup atap genteng metal',
      unit: 'm2',
      regulation_ref: 'AHSP',
      aliases: [],
      components: [],
    },
  },
]

function formatCompactIDR(amount: number): { value: string; unit: string } {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { value: '0', unit: 'rb' }
  }
  if (amount >= 1_000_000_000) {
    return { value: (amount / 1_000_000_000).toFixed(2).replace('.', ','), unit: 'M' }
  }
  if (amount >= 1_000_000) {
    return { value: (amount / 1_000_000).toFixed(1).replace('.', ','), unit: 'jt' }
  }
  return { value: Math.round(amount / 1_000).toLocaleString('id-ID'), unit: 'rb' }
}

export function OverviewHero({
  projectName,
  regionName,
  previewRows,
  grandTotalNumber,
  catalogCount,
  onOpenModule,
  onOpen3DStudio,
}: OverviewHeroProps) {
  const hasActive = previewRows.length > 0
  const effectiveRows = hasActive ? previewRows : SHOWCASE_PREVIEW_ROWS

  const { stories, approxArea } = useMemo(() => estimateHeroStats(effectiveRows), [effectiveRows])
  const compactRab = formatCompactIDR(grandTotalNumber)

  // Defer WebGL canvas initialization slightly so hero LCP headline paints immediately.
  const [mountCanvas, setMountCanvas] = useState(false)
  useEffect(() => {
    let cancelled = false
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(
        () => {
          if (!cancelled) setMountCanvas(true)
        },
        { timeout: 300 },
      )
      return () => {
        cancelled = true
        w.cancelIdleCallback?.(id)
      }
    }
    const timer = window.setTimeout(() => {
      if (!cancelled) setMountCanvas(true)
    }, 80)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [])

  return (
    <section className="arch-grid-bg relative overflow-hidden rounded-3xl border border-neutral-200/80 bg-white px-6 pb-8 pt-7 sm:px-12 sm:pb-10 sm:pt-9">
      {/* Minimal Eyebrow */}
      <div className="relative z-20 flex justify-center">
        <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-neutral-400">
          <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
          AHSP PUPR · ZERO LLM MATH
        </span>
      </div>

      {/* Hero Composition */}
      <div className="relative mt-4 min-h-[470px] lg:min-h-[540px]">
        {/* Layer 0: Giant Display Type */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-between py-2 select-none"
        >
          <span className="text-[clamp(3.8rem,13vw,9.75rem)] font-extrabold leading-[0.86] tracking-[-0.055em] text-[#0F1115]">
            Estimasi
          </span>
          <span className="text-[clamp(3.8rem,13vw,9.75rem)] font-extrabold leading-[0.86] tracking-[-0.055em] text-[#0F1115]">
            Presisi
          </span>
        </div>

        {/* Layer 10: Lazy-Mounted 3D Architectural House */}
        <div className="relative z-10 mx-auto h-[320px] w-full max-w-[680px] sm:h-[400px] lg:h-[470px]">
          {mountCanvas ? (
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center">
                  <div className="h-44 w-64 animate-pulse rounded-3xl bg-neutral-100/80" />
                </div>
              }
            >
              <OverviewHeroCanvas effectiveRows={effectiveRows} />
            </Suspense>
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <div className="h-44 w-64 rounded-3xl bg-neutral-100/70" />
            </div>
          )}

          {/* Floating Status Pill */}
          <button
            type="button"
            onClick={() => (hasActive ? onOpen3DStudio() : onOpenModule('m1'))}
            className="absolute right-2 top-3 z-20 flex items-center gap-3 rounded-2xl border border-neutral-200/90 bg-white/95 px-3.5 py-2.5 text-left shadow-lg shadow-black/[0.04] backdrop-blur-md transition hover:-translate-y-0.5 sm:right-6 sm:top-12"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white">
              <Home className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="max-w-[155px] truncate text-xs font-bold text-[#0F1115]">
                {hasActive ? projectName : 'Siap Estimasi'}
              </p>
              <p className="text-[11px] text-neutral-500">
                {hasActive ? `${previewRows.length} item · ${stories} Lt` : 'Klik untuk buat RAB'}
              </p>
            </div>
          </button>
        </div>

        {/* Left Column: Ultra-concise Editorial Copy */}
        <div className="relative z-20 mt-2 max-w-[235px] lg:absolute lg:left-0 lg:top-1/2 lg:mt-0 lg:-translate-y-1/2">
          <h1 className="text-2xl font-bold leading-[1.12] tracking-[-0.03em] text-[#0F1115] sm:text-[28px]">
            RAB &amp; RAP presisi.
          </h1>
          <p className="mt-2.5 text-xs leading-relaxed text-neutral-500 sm:text-[13px]">
            Standar AHSP PUPR. Nol tebakan AI.
          </p>
          <button
            type="button"
            onClick={() => onOpenModule('m1')}
            className="group mt-5 inline-flex items-center gap-2.5 text-xs font-bold text-[#0F1115] transition hover:text-[#2563EB]"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#2563EB] text-white transition group-hover:scale-105">
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
            <span>{hasActive ? 'Buka workspace RAB' : 'Mulai estimasi baru'}</span>
          </button>
        </div>

        {/* Right Column: 3 Minimal Swiss Metrics */}
        <div className="relative z-20 mt-6 grid grid-cols-3 gap-4 border-t border-neutral-100 pt-5 lg:absolute lg:right-0 lg:top-1/2 lg:mt-0 lg:flex lg:-translate-y-1/2 lg:flex-col lg:items-end lg:gap-6 lg:border-t-0 lg:pt-0 lg:text-right">
          <div>
            <div className="tabular-nums text-2xl font-bold tracking-tight text-[#0F1115] sm:text-3xl">
              {hasActive ? (
                <>
                  {compactRab.value}
                  <span className="ml-0.5 text-base font-bold text-[#2563EB] sm:text-lg">
                    {compactRab.unit}
                  </span>
                </>
              ) : (
                <>
                  {catalogCount || 66}
                  <span className="ml-0.5 text-base font-bold text-[#2563EB] sm:text-lg">+</span>
                </>
              )}
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-neutral-400">
              {hasActive ? 'Estimasi RAB aktif' : 'Standar AHSP'}
            </p>
          </div>

          <div>
            <div className="tabular-nums text-2xl font-bold tracking-tight text-[#0F1115] sm:text-3xl">
              {hasActive ? (
                <>
                  {previewRows.length}
                  <span className="ml-1 text-base font-bold text-[#2563EB] sm:text-lg">item</span>
                </>
              ) : (
                <>
                  16
                  <span className="ml-1 text-base font-bold text-[#2563EB] sm:text-lg">IKK</span>
                </>
              )}
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-neutral-400">
              {hasActive ? 'Pekerjaan aktif' : 'Wilayah Indonesia'}
            </p>
          </div>

          <div>
            <div className="tabular-nums text-2xl font-bold tracking-tight text-[#0F1115] sm:text-3xl">
              0
              <span className="ml-0.5 text-base font-bold text-[#2563EB] sm:text-lg">%</span>
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-neutral-400">LLM Math</p>
          </div>
        </div>

        {/* Bottom-Left Clean Site Plan Card */}
        <div className="relative z-20 mt-6 w-full max-w-[215px] rounded-2xl border border-neutral-200 bg-white/95 p-3 shadow-lg shadow-black/[0.04] backdrop-blur-md lg:absolute lg:bottom-0 lg:left-0 lg:mt-0">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#0F1115]">Site plan</span>
            <button
              type="button"
              onClick={() => (hasActive ? onOpen3DStudio() : onOpenModule('m1'))}
              className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#2563EB] transition hover:bg-blue-100"
            >
              {hasActive ? 'Lihat 3D' : 'Buat RAB'}
              <ArrowRight className="h-2.5 w-2.5" />
            </button>
          </div>

          <div className="mt-2 overflow-hidden rounded-xl border border-neutral-100 bg-[#F4F7F2] p-2">
            <svg viewBox="0 0 180 78" className="h-16 w-full">
              <rect x="0" y="0" width="180" height="78" fill="#E9EFE4" rx="6" />
              <ellipse cx="38" cy="48" rx="22" ry="13" fill="#BBD7EE" />
              <path
                d="M 10 68 Q 95 45 170 60"
                fill="none"
                stroke="#52525B"
                strokeWidth="8"
                strokeLinecap="round"
              />
              <path
                d="M 10 68 Q 95 45 170 60"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <g transform="translate(86, 26) rotate(-14)">
                <rect x="0" y="0" width="32" height="22" rx="3" fill="#0F1115" />
                <rect x="4" y="4" width="10" height="14" rx="1" fill="#2563EB" />
              </g>
              <circle cx="145" cy="24" r="6" fill="#6F9A58" />
              <circle cx="158" cy="30" r="4.5" fill="#5C8547" />
              <circle cx="62" cy="18" r="5" fill="#6F9A58" />
            </svg>
          </div>

          <div className="mt-2 flex items-center justify-between text-[10px] text-neutral-400">
            <span>{regionName.split('/')[0].trim()}</span>
            <span className="font-mono text-neutral-500">
              {approxArea} m² · {stories} Lt
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
