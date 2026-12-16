import { useEffect, useState } from 'react'
import { Layers, ShieldCheck } from 'lucide-react'
import { m1Api, type HealthResponse } from './api/m1Client'
import { M1Workspace } from './modules/m1_ahsp/M1Workspace'
import { M2Workspace, type ActiveProjectDraft } from './modules/m2_rap/M2Workspace'

type ActiveModule = 'm1' | 'm2'

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [activeModule, setActiveModule] = useState<ActiveModule>('m1')
  const [activeDraft, setActiveDraft] = useState<ActiveProjectDraft | null>(null)

  useEffect(() => {
    m1Api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null))
  }, [])

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-[#F8FAFC] to-blue-50/30 text-slate-900">
      {/* Subtle Frosted Glass Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
              <Layers className="h-4 w-4" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-sm font-bold tracking-tight text-slate-900">
                AHSP.ai
              </span>
              <span className="hidden text-xs text-slate-400 sm:inline">
                Estimator RAB Konstruksi
              </span>
            </div>
          </div>

          <nav className="hidden items-center gap-1 rounded-xl bg-slate-100/90 p-1 md:flex">
            <button
              type="button"
              onClick={() => setActiveModule('m1')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                activeModule === 'm1'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Modul 1 · RAB AHSP
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('m2')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                activeModule === 'm2'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Modul 2 · RAP &amp; Belanja
            </button>
            {['Modul 3', 'Modul 4'].map((mod) => (
              <span
                key={mod}
                className="cursor-default rounded-lg px-2.5 py-1 text-xs font-medium text-slate-400"
                title="Segera hadir"
              >
                {mod}
              </span>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/90 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Zero LLM Math</span>
              {health && (
                <span className="hidden text-emerald-600/70 sm:inline">
                  · {health.catalog_items} AHSP
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Mobile Module Switcher */}
        <div className="border-t border-slate-100 px-4 py-2 md:hidden">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveModule('m1')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                activeModule === 'm1'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              Modul 1 · RAB AHSP
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('m2')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                activeModule === 'm2'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              Modul 2 · RAP &amp; Belanja
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className={activeModule === 'm1' ? '' : 'hidden'}>
          <M1Workspace
            health={health}
            onDraftChange={setActiveDraft}
            onOpenModule2={() => setActiveModule('m2')}
          />
        </div>
        {activeModule === 'm2' && (
          <M2Workspace
            activeDraft={activeDraft}
            onBackToM1={() => setActiveModule('m1')}
          />
        )}
      </main>
    </div>
  )
}
