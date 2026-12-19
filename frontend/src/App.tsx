import { lazy, Suspense, useEffect, useState } from 'react'
import { ArrowUpRight, Box, Layers, ShieldCheck } from 'lucide-react'
import { m1Api, type HealthResponse } from './api/m1Client'
import { M1Workspace, type M1WorkspaceSummary } from './modules/m1_ahsp/M1Workspace'
import type { ActiveProjectDraft } from './modules/m2_rap/M2Workspace'
import { OverviewHero } from './modules/overview/OverviewHero'

const M2Workspace = lazy(() =>
  import('./modules/m2_rap/M2Workspace').then((m) => ({ default: m.M2Workspace })),
)
const M3Workspace = lazy(() =>
  import('./modules/m3_schedule/M3Workspace').then((m) => ({ default: m.M3Workspace })),
)
const M4Workspace = lazy(() =>
  import('./modules/m4_opname/M4Workspace').then((m) => ({ default: m.M4Workspace })),
)

type ActiveModule = 'overview' | 'm1' | 'm2' | 'm3' | 'm4'

const NAV_ITEMS: Array<{ id: ActiveModule; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'm1', label: 'RAB AHSP' },
  { id: 'm2', label: 'RAP & Belanja' },
  { id: 'm3', label: 'Kurva-S' },
  { id: 'm4', label: 'Opname' },
]

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [activeModule, setActiveModule] = useState<ActiveModule>('overview')
  const [activeDraft, setActiveDraft] = useState<ActiveProjectDraft | null>(null)
  const [summary, setSummary] = useState<M1WorkspaceSummary>({
    projectName: 'Proyek Baru',
    regionName: 'DKI Jakarta',
    previewRows: [],
    grandTotalNumber: 0,
  })
  const [studio3DTrigger, setStudio3DTrigger] = useState(0)

  useEffect(() => {
    m1Api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null))
  }, [])

  return (
    <div className="min-h-screen bg-white text-[#0F1115]">
      {/* Alder-Inspired Minimalist Sticky Navbar */}
      <header className="sticky top-0 z-30 border-b border-neutral-100 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveModule('overview')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-xs">
              <Layers className="h-4 w-4" />
            </div>
            <span className="text-base font-bold tracking-tight text-[#0F1115]">AHSP.ai</span>
          </button>

          {/* Center Minimalist Nav */}
          <nav className="hidden items-center gap-6 md:flex">
            {NAV_ITEMS.map((item) => {
              const isActive = activeModule === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveModule(item.id)}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium transition ${
                    isActive
                      ? 'font-semibold text-[#0F1115]'
                      : 'text-neutral-400 hover:text-[#0F1115]'
                  }`}
                >
                  {isActive && <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" />}
                  <span>{item.label}</span>
                </button>
              )
            })}
          </nav>

          {/* Right CTA & Guarantee Pill */}
          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-medium text-neutral-600 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5 text-[#2563EB]" />
              <span>Zero LLM Math</span>
              {health && (
                <span className="text-neutral-400">· {health.catalog_items} AHSP</span>
              )}
            </span>

            {activeModule === 'overview' ? (
              <button
                type="button"
                onClick={() => setActiveModule('m1')}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] px-4 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800"
              >
                Mulai Estimasi
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              summary.previewRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStudio3DTrigger((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1115] px-4 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800"
                >
                  <Box className="h-3.5 w-3.5 text-[#2563EB]" />
                  Studio 3D
                </button>
              )
            )}
          </div>
        </div>

        {/* Mobile Module Switcher */}
        <div className="border-t border-neutral-100 px-4 py-2 md:hidden">
          <div className="grid grid-cols-5 gap-1 rounded-xl bg-neutral-100 p-1">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
                  activeModule === item.id
                    ? 'bg-white text-[#0F1115] shadow-xs'
                    : 'text-neutral-500'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-7">
        {/* Conditional OverviewHero so WebGL Canvas unmounts cleanly when switching tabs */}
        {activeModule === 'overview' && (
          <OverviewHero
            projectName={summary.projectName}
            regionName={summary.regionName}
            previewRows={summary.previewRows}
            grandTotalNumber={summary.grandTotalNumber}
            catalogCount={health?.catalog_items ?? 66}
            onOpenModule={(mod) => setActiveModule(mod)}
            onOpen3DStudio={() => setStudio3DTrigger((n) => n + 1)}
          />
        )}

        {/* Keep M1 mounted so project & chat state stay live across Overview, M2, and M3 */}
        <div className={activeModule === 'm1' ? '' : 'hidden'}>
          <M1Workspace
            health={health}
            external3DTrigger={studio3DTrigger}
            onDraftChange={setActiveDraft}
            onSummaryChange={setSummary}
            onOpenModule2={() => setActiveModule('m2')}
            onOpenModule3={() => setActiveModule('m3')}
          />
        </div>

        {activeModule === 'm2' && (
          <Suspense
            fallback={
              <div className="flex h-64 items-center justify-center rounded-2xl border border-neutral-100 bg-neutral-50/50 text-xs font-medium text-neutral-500">
                Memuat workspace RAP &amp; Belanja...
              </div>
            }
          >
            <M2Workspace
              activeDraft={activeDraft}
              onBackToM1={() => setActiveModule('m1')}
              onOpenModule3={() => setActiveModule('m3')}
            />
          </Suspense>
        )}

        {activeModule === 'm3' && (
          <Suspense
            fallback={
              <div className="flex h-64 items-center justify-center rounded-2xl border border-neutral-100 bg-neutral-50/50 text-xs font-medium text-neutral-500">
                Memuat workspace Jadwal &amp; Kurva-S...
              </div>
            }
          >
            <M3Workspace
              activeDraft={activeDraft}
              onBackToM1={() => setActiveModule('m1')}
              onOpenModule4={() => setActiveModule('m4')}
            />
          </Suspense>
        )}

        {activeModule === 'm4' && (
          <Suspense
            fallback={
              <div className="flex h-64 items-center justify-center rounded-2xl border border-neutral-100 bg-neutral-50/50 text-xs font-medium text-neutral-500">
                Memuat workspace Opname &amp; EVM...
              </div>
            }
          >
            <M4Workspace
              activeDraft={activeDraft}
              onBackToM1={() => setActiveModule('m1')}
              onOpenModule3={() => setActiveModule('m3')}
            />
          </Suspense>
        )}
      </main>
    </div>
  )
}
