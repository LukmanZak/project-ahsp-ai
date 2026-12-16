import { lazy, Suspense, useEffect, useState } from 'react'
import {
  Box as Box3dIcon,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  Calculator,
  ChevronRight,
  FileSpreadsheet,
  FolderOpen,
  Home,
  Loader2,
  MapPin,
  MessageSquareText,
  Package,
  Plus,
  Save,
  SearchCheck,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import {
  m1Api,
  type AHSPItem,
  type AHSPSearchHit,
  type BatchCalculationResponse,
  type CalculationResult,
  type HealthResponse,
  type MatchDecision,
  type ParsedWorkLine,
  type RegionPreset,
  type SavedProjectRecord,
} from '../../api/m1Client'
import { formatIDR } from '../../utils/format'
import { AuditTraceView, CalculatorCard } from './CalculatorCard'
import { CatalogModal } from './CatalogModal'
import { getCategoryStyle } from './categoryMeta'
import { RetrievalCard } from './RetrievalCard'
import type { ActiveProjectDraft } from '../m2_rap/M2Workspace'

const Preview3DModal = lazy(() => import('./Preview3DModal'))
const HousePreviewModal = lazy(() => import('./HousePreviewModal'))

interface WorkRow {
  id: string
  queryText: string
  volume: number
  unitWarning: string | null
  decision?: MatchDecision
  selectedHit: AHSPSearchHit
  alternatives: AHSPSearchHit[]
}

const DEMO_PRESETS = [
  {
    label: 'Rumah Minimalis 45 (Lengkap)',
    prompt:
      'Pemasangan bouwplank 28 m1 dan galian tanah biasa 1 meter 16 m3 dan pondasi batu kali 1:4 14 m3 dan cor beton K-250 10 m3 dan pembesian beton 1100 kg dan pasangan bata merah 1:4 95 m2 dan plesteran 1:4 190 m2 dan cat tembok eksterior weathershield 120 m2 dan lantai granit 60x60 45 m2 dan plafon gypsum 9mm rangka hollow 45 m2 dan rangka atap baja ringan 62 m2 dan penutup atap genteng metal 62 m2',
  },
  {
    label: 'Rumah 2 Lantai (Tipe 90)',
    prompt:
      'Pemasangan bouwplank 32 m1 dan galian tanah biasa 2 meter 26 m3 dan pondasi batu kali 1:4 20 m3 dan cor beton K-250 22 m3 dan pembesian beton 2600 kg dan bekisting pelat lantai 55 m2 dan pasangan bata merah 1:4 185 m2 dan plesteran 1:4 370 m2 dan cat tembok eksterior weathershield 210 m2 dan lantai granit 60x60 90 m2 dan plafon gypsum 9mm rangka hollow 90 m2 dan rangka atap baja ringan 68 m2 dan penutup atap genteng metal 68 m2',
  },
  {
    label: 'Struktur Beton K-250',
    prompt:
      'Pengecoran beton K-250 sebanyak 12,5 m3 dan pembesian beton 1450 kg dan bekisting kolom 32 m2',
  },
  {
    label: 'Renovasi Kamar 4×5m',
    prompt:
      'Pasangan bata merah 1:4 seluas 48 m2 dan plesteran 1:4 96 m2 dan acian dinding 96 m2 dan lantai granit 60x60 20 m2 dan plafon gypsum 9mm rangka hollow 20 m2',
  },
  {
    label: 'Pondasi Rumah',
    prompt:
      'Galian tanah biasa 1 meter 18 m3 dan urugan pasir bawah pondasi 3,5 m3 dan pondasi batu kali 1:4 14 m3',
  },
  {
    label: 'Uji Guardrail Satuan',
    prompt: 'Cor beton K-250 seluas 12 m2 dan pasangan bata merah 1:4 30 m2',
  },
  {
    label: 'Uji Out-of-Domain',
    prompt:
      'Cor beton K-250 10 m3 dan pasang lift penumpang 6 lantai dan instalasi panel surya 5 kwp',
  },
]

interface M1WorkspaceProps {
  health: HealthResponse | null
  onDraftChange?: (draft: ActiveProjectDraft | null) => void
  onOpenModule2?: () => void
}

export function M1Workspace({ health, onDraftChange, onOpenModule2 }: M1WorkspaceProps) {
  const [prompt, setPrompt] = useState(DEMO_PRESETS[0].prompt)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [projectName, setProjectName] = useState('Bangun Rumah Minimalis 45')
  const [regionId, setRegionId] = useState('dki_jakarta')
  const [regions, setRegions] = useState<RegionPreset[]>([])
  const [catalog, setCatalog] = useState<AHSPItem[]>([])
  const [savedProjects, setSavedProjects] = useState<SavedProjectRecord[]>([])

  const [overheadPct, setOverheadPct] = useState(10)
  const [ppnPct, setPpnPct] = useState(11)
  const [priceOverrides, setPriceOverrides] = useState<Record<string, number>>({})

  const [rows, setRows] = useState<WorkRow[]>([])
  const [rejectedLines, setRejectedLines] = useState<ParsedWorkLine[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'calc' | 'rag' | 'audit'>('calc')
  const [batchResult, setBatchResult] = useState<BatchCalculationResponse | null>(null)

  // Clean popovers & modals
  const [showSettings, setShowSettings] = useState(false)
  const [showProjectsMenu, setShowProjectsMenu] = useState(false)
  const [showCatalogModal, setShowCatalogModal] = useState(false)
  const [show3D, setShow3D] = useState(false)
  const [showHouse, setShowHouse] = useState(false)

  const [isLoading, setIsLoading] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveToast, setSaveToast] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    m1Api.listRegions().then(setRegions).catch(() => {})
    m1Api.listCatalog().then(setCatalog).catch(() => {})
    m1Api.listProjects().then(setSavedProjects).catch(() => {})
    runNaturalLanguage(DEMO_PRESETS[0].prompt, 'dki_jakarta')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (rows.length === 0) {
      setBatchResult(null)
      return
    }
    let cancelled = false
    m1Api
      .calculateBatch({
        project_name: projectName,
        region_id: regionId,
        items: rows.map((r) => ({
          ahsp_code: r.selectedHit.item.code,
          volume: r.volume,
        })),
        overhead_pct: overheadPct,
        ppn_pct: ppnPct,
        price_overrides: priceOverrides,
      })
      .then((res) => {
        if (!cancelled) setBatchResult(res)
      })
      .catch((err: Error) => {
        if (!cancelled) setErrorMsg(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [rows, projectName, regionId, overheadPct, ppnPct, priceOverrides])

  useEffect(() => {
    if (!onDraftChange) return
    if (rows.length === 0) {
      onDraftChange(null)
      return
    }
    onDraftChange({
      projectName,
      regionId,
      overheadPct,
      ppnPct,
      priceOverrides,
      items: rows.map((r) => ({
        ahsp_code: r.selectedHit.item.code,
        volume: r.volume,
        query_text: r.queryText,
      })),
    })
  }, [onDraftChange, rows, projectName, regionId, overheadPct, ppnPct, priceOverrides])

  const runNaturalLanguage = async (text: string, targetRegion = regionId) => {
    setIsLoading(true)
    setErrorMsg(null)
    try {
      const resp = await m1Api.estimateNL({
        prompt: text,
        region_id: targetRegion,
        top_k: 3,
        overhead_pct: overheadPct,
        ppn_pct: ppnPct,
        price_overrides: priceOverrides,
      })
      const accepted: WorkRow[] = []
      const rejected: ParsedWorkLine[] = []
      resp.lines.forEach((ln: ParsedWorkLine, i: number) => {
        if (ln.decision.status === 'rejected' || !ln.selected_hit) {
          rejected.push(ln)
          return
        }
        accepted.push({
          id: `${ln.selected_hit.item.code}-${Date.now()}-${i}`,
          queryText: ln.work_query,
          volume: Number(ln.volume),
          unitWarning: ln.unit_warning,
          decision: ln.decision,
          selectedHit: ln.selected_hit,
          alternatives: ln.alternative_hits,
        })
      })
      setProjectId(null)
      setRejectedLines(rejected)
      setRows(accepted)
      setSelectedId(accepted[0]?.id ?? null)
      setActiveTab('calc')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses estimasi')
    } finally {
      setIsLoading(false)
    }
  }

  const addCatalogItem = (item: AHSPItem) => {
    const syntheticHit: AHSPSearchHit = {
      item,
      evidence: {
        rank: 1,
        bm25_score: 1,
        bm25_rank: 1,
        vector_score: 1,
        vector_rank: 1,
        rrf_score: 0.032787,
        exact_code_boost: 0.05,
        matched_tokens: [item.code.toLowerCase()],
        retrieval_mode: 'direct_catalog_selection',
      },
    }
    const newRow: WorkRow = {
      id: `${item.code}-${Date.now()}`,
      queryText: item.name,
      volume: 1,
      unitWarning: null,
      selectedHit: syntheticHit,
      alternatives: [],
    }
    setRows((prev) => [...prev, newRow])
    setSelectedId(newRow.id)
    setShowCatalogModal(false)
  }

  const handleSaveProject = async () => {
    if (rows.length === 0) return
    setIsSaving(true)
    setErrorMsg(null)
    try {
      const saved = await m1Api.saveProject({
        project_id: projectId,
        project_name: projectName.trim() || 'Estimasi RAB Proyek',
        region_id: regionId,
        overhead_pct: overheadPct,
        ppn_pct: ppnPct,
        prompt,
        items: rows.map((r) => ({
          ahsp_code: r.selectedHit.item.code,
          volume: r.volume,
          query_text: r.queryText,
        })),
        price_overrides: priceOverrides,
      })
      setProjectId(saved.project_id)
      const list = await m1Api.listProjects()
      setSavedProjects(list)
      setSaveToast('Proyek tersimpan ke SQLite')
      setTimeout(() => setSaveToast(null), 2600)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan proyek')
    } finally {
      setIsSaving(false)
    }
  }

  const handleLoadProject = (proj: SavedProjectRecord) => {
    setProjectId(proj.project_id)
    setProjectName(proj.project_name)
    setRegionId(proj.region_id)
    setOverheadPct(Number(proj.overhead_pct))
    setPpnPct(Number(proj.ppn_pct))
    setPrompt(proj.prompt || proj.project_name)
    const ov: Record<string, number> = {}
    Object.entries(proj.price_overrides || {}).forEach(([k, v]) => {
      ov[k] = Number(v)
    })
    setPriceOverrides(ov)

    const loadedRows: WorkRow[] = proj.items
      .map((it, idx): WorkRow | null => {
        const found = catalog.find((c) => c.code === it.ahsp_code)
        if (!found) return null
        return {
          id: `${found.code}-${Date.now()}-${idx}`,
          queryText: it.query_text || found.name,
          volume: Number(it.volume),
          unitWarning: null,
          selectedHit: {
            item: found,
            evidence: {
              rank: 1,
              bm25_score: 1,
              bm25_rank: 1,
              vector_score: 1,
              vector_rank: 1,
              rrf_score: 0.032787,
              exact_code_boost: 0.05,
              matched_tokens: [found.code.toLowerCase()],
              retrieval_mode: 'loaded_from_sqlite_project',
            },
          },
          alternatives: [],
        }
      })
      .filter((x): x is WorkRow => x !== null)

    setRows(loadedRows)
    setSelectedId(loadedRows[0]?.id ?? null)
    setShowProjectsMenu(false)
  }

  const handleDeleteSavedProject = async (pid: string) => {
    try {
      await m1Api.deleteProject(pid)
      setSavedProjects((prev) => prev.filter((p) => p.project_id !== pid))
      if (projectId === pid) setProjectId(null)
    } catch {
      // ignore
    }
  }

  const selectedIndex = rows.findIndex((r) => r.id === selectedId)
  const selectedRow = selectedIndex >= 0 ? rows[selectedIndex] : rows[0] ?? null
  const selectedCalc: CalculationResult | null =
    selectedRow && batchResult
      ? batchResult.results[selectedIndex >= 0 ? selectedIndex : 0] ?? null
      : null

  const handleOverridePrice = (resourceId: string, price: number | null) => {
    setPriceOverrides((prev) => {
      const next = { ...prev }
      if (price === null) delete next[resourceId]
      else next[resourceId] = price
      return next
    })
  }

  const handleSelectAlternative = (alt: AHSPSearchHit) => {
    if (!selectedRow) return
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== selectedRow.id) return r
        const nextAlts = [
          r.selectedHit,
          ...r.alternatives.filter((a) => a.item.code !== alt.item.code),
        ].slice(0, 2)
        return { ...r, selectedHit: alt, alternatives: nextAlts, unitWarning: null }
      }),
    )
  }

  const handleExportExcel = async () => {
    if (rows.length === 0) return
    setIsExporting(true)
    setErrorMsg(null)
    try {
      await m1Api.exportXlsx({
        project_name: projectName,
        region_id: regionId,
        items: rows.map((r) => ({
          ahsp_code: r.selectedHit.item.code,
          volume: r.volume,
        })),
        overhead_pct: overheadPct,
        ppn_pct: ppnPct,
        price_overrides: priceOverrides,
      })
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunduh Excel')
    } finally {
      setIsExporting(false)
    }
  }

  const overrideCount = Object.keys(priceOverrides).length
  const currentRegion = regions.find((r) => r.region_id === regionId)

  return (
    <div className="space-y-6">
      {/* 1. Layperson-Friendly Compact Hero + 3-Step Visual Flow */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Hitung RAB Konstruksi Otomatis
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Cukup ketik pekerjaan bangunanmu — AI cari standar PUPR, kode Python hitung biayanya secara presisi.
          </p>
        </div>

        {/* Clean 3-Step Architecture Flow Pills */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 shadow-2xs">
            <MessageSquareText className="h-3.5 w-3.5 text-slate-500" />
            1. Ketik Pekerjaan
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/70 px-2.5 py-1 text-blue-700">
            <SearchCheck className="h-3.5 w-3.5" />
            2. AI Cari AHSP
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-emerald-700">
            <Calculator className="h-3.5 w-3.5" />
            3. Hitung Presisi
          </span>
        </div>
      </div>

      {/* 2. Clean Command Bar + Region & Project Controls */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (prompt.trim()) runNaturalLanguage(prompt.trim())
          }}
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <Sparkles className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-600" />
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Contoh: Cor beton K-250 12.5 m3 dan pasangan bata merah 1:4 45 m2"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-3 pl-10 pr-4 text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading || !prompt.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                Hitung RAB
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        {/* Bottom Control Strip */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
          {/* Quick Demo Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-400">Coba cepat:</span>
            {DEMO_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setPrompt(preset.prompt)
                  runNaturalLanguage(preset.prompt)
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Right Controls: Region Selector + Saved Projects + Settings */}
          <div className="relative flex flex-wrap items-center gap-2">
            {/* Regional IKK Dropdown */}
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700">
              <MapPin className="h-3.5 w-3.5 text-blue-600" />
              <select
                value={regionId}
                onChange={(e) => setRegionId(e.target.value)}
                aria-label="Pilih Wilayah Harga"
                className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
              >
                {regions.length > 0 ? (
                  regions.map((r) => (
                    <option key={r.region_id} value={r.region_id}>
                      {r.name} ({r.ikk_multiplier}×)
                    </option>
                  ))
                ) : (
                  <option value="dki_jakarta">DKI Jakarta (1.00×)</option>
                )}
              </select>
            </div>

            {/* Saved Projects Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowProjectsMenu((v) => !v)
                  setShowSettings(false)
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
              >
                <FolderOpen className="h-3.5 w-3.5 text-slate-500" />
                Proyek ({savedProjects.length})
              </button>

              {showProjectsMenu && (
                <div className="absolute right-0 top-9 z-30 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      Proyek Tersimpan (SQLite)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowProjectsMenu(false)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {savedProjects.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-400">
                      Belum ada proyek tersimpan. Klik &ldquo;Simpan&rdquo; di Ringkasan RAB.
                    </p>
                  ) : (
                    <div className="max-h-56 space-y-1.5 overflow-y-auto">
                      {savedProjects.map((p) => (
                        <div
                          key={p.project_id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 p-2 hover:bg-slate-50"
                        >
                          <button
                            type="button"
                            onClick={() => handleLoadProject(p)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate text-xs font-semibold text-slate-800">
                              {p.project_name}
                            </p>
                            <p className="font-mono text-[11px] text-emerald-700">
                              {formatIDR(p.grand_total)} · {p.items.length} item
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSavedProject(p.project_id)}
                            className="rounded p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Settings Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowSettings((v) => !v)
                  setShowProjectsMenu(false)
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
              >
                <Settings2 className="h-3.5 w-3.5 text-slate-500" />
                OH {overheadPct}% · PPN {ppnPct}%
              </button>

              {showSettings && (
                <div className="absolute right-0 top-9 z-30 w-64 rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      Pengaturan RAB
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSettings(false)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="text-slate-500">Nama Proyek</label>
                      <input
                        type="text"
                        value={projectName}
                        onChange={(e) => setProjectName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-800 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-slate-500">Overhead (%)</label>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          step={0.5}
                          value={overheadPct}
                          onChange={(e) => setOverheadPct(Math.max(0, Number(e.target.value) || 0))}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-slate-800 focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-slate-500">PPN (%)</label>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          step={0.5}
                          value={ppnPct}
                          onChange={(e) => setPpnPct(Math.max(0, Number(e.target.value) || 0))}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-slate-800 focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                    {overrideCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setPriceOverrides({})}
                        className="w-full rounded-lg border border-slate-200 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Reset {overrideCount} Harga Custom
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {saveToast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <BookmarkCheck className="h-4 w-4 text-emerald-600" />
          <span>{saveToast}</span>
        </div>
      )}

      {/* Out-of-Domain Abstention Banner */}
      {rejectedLines.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/85 p-4 text-xs text-amber-950 shadow-2xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">
                  {rejectedLines.length} item ditolak oleh Guardrail (tidak dihitung ke total RAB)
                </p>
                <p className="mt-0.5 text-amber-900/80">
                  Sistem menolak menebak harga untuk pekerjaan di luar katalog 48 standar AHSP PUPR.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowCatalogModal(true)}
                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                Pilih dari Katalog
              </button>
              <button
                type="button"
                onClick={() => setRejectedLines([])}
                className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
                title="Tutup"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-3 space-y-2">
            {rejectedLines.map((rl, idx) => (
              <div
                key={`${rl.work_query}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-white/80 px-3 py-2"
              >
                <div>
                  <span className="font-semibold text-slate-900">&ldquo;{rl.work_query}&rdquo;</span>
                  <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                    ({rl.volume} {rl.detected_unit ?? 'unit'})
                  </span>
                  <p className="mt-0.5 text-[11px] text-amber-900/85">{rl.decision.reason}</p>
                </div>
                <span className="rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                  {rl.decision.tier} · {rl.decision.model_used}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Main Two-Column Master-Detail Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (5 cols): Ringkasan RAB with Category Icons */}
        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Ringkasan RAB</h2>
              <p className="text-xs text-slate-400">
                {currentRegion ? currentRegion.name : 'DKI Jakarta'} · {rows.length} pekerjaan
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCatalogModal(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Katalog
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <div className="px-5 py-12 text-center text-xs text-slate-400">
                Ketik deskripsi pekerjaan di atas atau pilih dari Katalog AHSP.
              </div>
            ) : (
              rows.map((row, idx) => {
                const calc = batchResult?.results[idx]
                const isSelected = selectedRow?.id === row.id
                const style = getCategoryStyle(row.selectedHit.item.category)
                const CatIcon = style.icon

                return (
                  <div
                    key={row.id}
                    onClick={() => setSelectedId(row.id)}
                    className={`cursor-pointer px-4 py-3.5 transition ${
                      isSelected
                        ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-200/80'
                        : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${style.bg} ${style.text}`}
                      >
                        <CatIcon className="h-4 w-4" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] font-semibold text-blue-600">
                                {row.selectedHit.item.code}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {style.shortLabel}
                              </span>
                              {row.unitWarning && (
                                <span
                                  title={row.unitWarning}
                                  className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                                >
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  Cek satuan
                                </span>
                              )}
                              {row.decision?.status === 'needs_review' && (
                                <span
                                  title={row.decision.reason}
                                  className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                                >
                                  Perlu konfirmasi
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-2 text-xs font-medium leading-snug text-slate-800">
                              {row.selectedHit.item.name}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              setRows((prev) => prev.filter((r) => r.id !== row.id))
                            }}
                            className="rounded p-1 text-slate-300 transition hover:bg-rose-50 hover:text-rose-500"
                            title="Hapus item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <div
                            className="inline-flex items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="number"
                              min={0.01}
                              step={0.5}
                              value={row.volume}
                              onChange={(e) => {
                                const v = Number(e.target.value)
                                if (Number.isFinite(v) && v > 0) {
                                  setRows((prev) =>
                                    prev.map((r) => (r.id === row.id ? { ...r, volume: v } : r)),
                                  )
                                }
                              }}
                              className="w-18 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right font-mono text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                            />
                            <span className="font-mono text-xs text-slate-500">
                              {row.selectedHit.item.unit}
                            </span>
                          </div>

                          <div className="text-right font-mono text-xs font-semibold text-slate-900">
                            {calc ? formatIDR(calc.total_before_tax) : '—'}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Grand Total Footer + Save & Export Actions */}
          {batchResult && (
            <div className="border-t border-slate-200 bg-slate-50/70 p-5">
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal</span>
                  <span className="font-mono">{formatIDR(batchResult.total_before_tax)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>PPN ({batchResult.ppn_pct}%)</span>
                  <span className="font-mono">{formatIDR(batchResult.total_ppn)}</span>
                </div>
                <div className="flex items-baseline justify-between border-t border-slate-200 pt-2.5">
                  <span className="text-sm font-semibold text-slate-900">Total RAB</span>
                  <span className="font-mono text-lg font-bold text-emerald-700">
                    {formatIDR(batchResult.grand_total)}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShow3D(true)}
                  className="flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                >
                  <Box3dIcon className="h-4 w-4" />
                  Preview 3D
                </button>
                <button
                  type="button"
                  onClick={() => setShowHouse(true)}
                  className="flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
                >
                  <Home className="h-4 w-4" />
                  Preview Hasil Jadi
                </button>
              </div>

              <div className="mt-2 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSaveProject}
                  className="col-span-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Simpan
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportExcel}
                  className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
                >
                  {isExporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                  )}
                  Export Excel (.xlsx)
                </button>
              </div>

              {onOpenModule2 && (
                <button
                  type="button"
                  onClick={onOpenModule2}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3 py-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                >
                  <Package className="h-4 w-4" />
                  Analisa RAP &amp; Rekap Material (Modul 2)
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN (7 cols): Focused Tabbed Detail Inspector */}
        <section className="rounded-2xl border border-slate-200/90 bg-white shadow-xs lg:col-span-7">
          {selectedRow && selectedCalc ? (
            <>
              <div className="border-b border-slate-100 px-5 pt-5 pb-4">
                {/* Unit Mismatch Domain Guardrail Alert */}
                {selectedRow.unitWarning && (
                  <div className="mb-3.5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <span className="font-semibold">Guardrail Satuan Aktif: </span>
                      <span>{selectedRow.unitWarning}</span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-xs font-semibold text-blue-700">
                    {selectedRow.selectedHit.item.code}
                  </span>
                  <span className="text-xs text-slate-400">
                    {selectedRow.selectedHit.item.category}
                  </span>
                </div>

                <h3 className="mt-2 text-base font-semibold leading-snug text-slate-900">
                  {selectedRow.selectedHit.item.name}
                </h3>

                {/* Clean Segmented Tabs */}
                <div className="mt-4 inline-flex rounded-xl bg-slate-100 p-1">
                  {[
                    { id: 'calc', label: 'Analisa Koefisien' },
                    { id: 'rag', label: 'Bukti AI / RAG' },
                    { id: 'audit', label: 'Audit Rumus & JSON' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id as 'calc' | 'rag' | 'audit')}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                        activeTab === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-5">
                {activeTab === 'calc' && (
                  <CalculatorCard
                    result={selectedCalc}
                    onOverridePrice={handleOverridePrice}
                  />
                )}
                {activeTab === 'rag' && (
                  <RetrievalCard
                    queryText={selectedRow.queryText}
                    selectedHit={selectedRow.selectedHit}
                    alternatives={selectedRow.alternatives}
                    decision={selectedRow.decision}
                    health={health}
                    onSelectAlternative={handleSelectAlternative}
                  />
                )}
                {activeTab === 'audit' && (
                  <AuditTraceView
                    result={selectedCalc}
                    retrievalEvidence={selectedRow.selectedHit.evidence}
                  />
                )}
              </div>
            </>
          ) : (
            <div className="px-6 py-16 text-center text-sm text-slate-400">
              Pilih item di sebelah kiri untuk melihat rincian analisa AHSP.
            </div>
          )}
        </section>
      </div>

      {show3D && rows.length > 0 && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 text-sm text-white">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Memuat 3D...
            </div>
          }
        >
          <Preview3DModal
            rows={rows.map((r, i) => ({
              id: r.id,
              item: r.selectedHit.item,
              volume: r.volume,
              total: batchResult?.results[i] ? formatIDR(batchResult.results[i].total_before_tax) : undefined,
            }))}
            initialId={selectedRow?.id ?? null}
            onClose={() => setShow3D(false)}
          />
        </Suspense>
      )}

      {showHouse && rows.length > 0 && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 text-sm text-white">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Memuat hasil jadi...
            </div>
          }
        >
          <HousePreviewModal
            rows={rows.map((r, i) => ({
              id: r.id,
              item: r.selectedHit.item,
              volume: r.volume,
              total: batchResult?.results[i] ? formatIDR(batchResult.results[i].total_before_tax) : undefined,
            }))}
            grandTotal={batchResult ? formatIDR(batchResult.grand_total) : undefined}
            onClose={() => setShowHouse(false)}
          />
        </Suspense>
      )}

      {/* Paginated AHSP Catalog Modal */}
      {showCatalogModal && (
        <CatalogModal
          catalog={catalog}
          onSelect={addCatalogItem}
          onClose={() => setShowCatalogModal(false)}
        />
      )}
    </div>
  )
}
