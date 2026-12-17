import { Fragment, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Calculator,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HardHat,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  TrendingUp,
  Users,
  Wrench,
  X,
} from 'lucide-react'
import { m1Api, type SavedProjectRecord } from '../../api/m1Client'
import {
  m2Api,
  type RAPAnalysisResponse,
  type RAPResourceLine,
} from '../../api/m2Client'
import { EstimatorAgentBadge } from '../../components/EstimatorAgentBadge'
import { formatCoef, formatIDR } from '../../utils/format'

export interface ActiveProjectDraft {
  projectName: string
  regionId: string
  overheadPct: number
  ppnPct: number
  priceOverrides: Record<string, number>
  items: Array<{ ahsp_code: string; volume: number; query_text: string }>
}

interface M2WorkspaceProps {
  activeDraft: ActiveProjectDraft | null
  onBackToM1: () => void
  onOpenModule3?: () => void
}

type M2Tab = 'material' | 'labor' | 'equipment' | 'audit'

function formatQty(value: string | number): string {
  const num = typeof value === 'string' ? Number(value) : value
  if (!Number.isFinite(num)) return '0'
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(num)
}

function formatPackQty(value: string | number): string {
  const num = typeof value === 'string' ? Number(value) : value
  if (!Number.isFinite(num)) return '0'
  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(num)
}

interface InlineDecimalCellProps {
  value: number
  step?: number
  min?: number
  max?: number
  isOverridden: boolean
  suffix?: string
  widthClass?: string
  onCommit: (nextVal: number | null) => void
}

function InlineDecimalCell({
  value,
  step = 1,
  min = 0,
  max,
  isOverridden,
  suffix,
  widthClass = 'w-24',
  onCommit,
}: InlineDecimalCellProps) {
  const [text, setText] = useState(String(value))
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) {
      setText(String(value))
    }
  }, [value, focused])

  const commit = () => {
    setFocused(false)
    const trimmed = text.trim().replace(',', '.')
    if (!trimmed) {
      onCommit(null)
      return
    }
    const parsed = Number(trimmed)
    if (!Number.isFinite(parsed) || parsed < min || (max !== undefined && parsed > max)) {
      setText(String(value))
      return
    }
    if (Math.abs(parsed - value) > 1e-6) {
      onCommit(parsed)
    }
  }

  return (
    <div className="inline-flex items-center gap-1">
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={text}
        onFocus={() => setFocused(true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur()
          } else if (e.key === 'Escape') {
            setText(String(value))
            setFocused(false)
            e.currentTarget.blur()
          }
        }}
        className={`${widthClass} rounded-lg border px-2 py-1 text-right font-mono text-xs transition focus:outline-none ${
          isOverridden
            ? 'border-amber-400 bg-amber-50 font-semibold text-amber-900 focus:border-amber-500'
            : 'border-slate-200 bg-amber-50/40 text-slate-800 focus:border-blue-500 focus:bg-white'
        }`}
      />
      {suffix && <span className="text-[11px] text-slate-400">{suffix}</span>}
    </div>
  )
}

export function M2Workspace({ activeDraft, onBackToM1, onOpenModule3 }: M2WorkspaceProps) {
  const [sourceMode, setSourceMode] = useState<'active' | string>('active')
  const [savedProjects, setSavedProjects] = useState<SavedProjectRecord[]>([])
  const [showSourceMenu, setShowSourceMenu] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showPdfMenu, setShowPdfMenu] = useState(false)

  // PDF PO metadata
  const [poCompany, setPoCompany] = useState('PT Konstruksi Presisi Nusantara')
  const [poSupplier, setPoSupplier] = useState('TB Sumber Makmur')
  const [poAddress, setPoAddress] = useState('Lokasi Proyek')
  const [isExportingPdf, setIsExportingPdf] = useState(false)

  // RAP tuning parameters
  const [defaultWastePct, setDefaultWastePct] = useState(5)
  const [rapDiscountPct, setRapDiscountPct] = useState(0)
  const [cementBagKg, setCementBagKg] = useState<40 | 50>(50)
  const [rebarDiameterMm, setRebarDiameterMm] = useState<8 | 10 | 12>(10)
  const [targetDurationDays, setTargetDurationDays] = useState(60)
  const [wasteOverrides, setWasteOverrides] = useState<Record<string, number>>({})
  const [rapPriceOverrides, setRapPriceOverrides] = useState<Record<string, number>>({})

  // UI state
  const [activeTab, setActiveTab] = useState<M2Tab>('material')
  const [searchTerm, setSearchTerm] = useState('')
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [analysis, setAnalysis] = useState<RAPAnalysisResponse | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const refreshSavedProjects = () => {
    m1Api
      .listProjects()
      .then(setSavedProjects)
      .catch(() => {})
  }

  useEffect(() => {
    refreshSavedProjects()
  }, [])

  const effectiveProject: ActiveProjectDraft | null = useMemo(() => {
    if (sourceMode === 'active') {
      return activeDraft
    }
    const found = savedProjects.find((p) => p.project_id === sourceMode)
    if (!found) return activeDraft
    const ov: Record<string, number> = {}
    Object.entries(found.price_overrides || {}).forEach(([k, v]) => {
      ov[k] = Number(v)
    })
    return {
      projectName: found.project_name,
      regionId: found.region_id,
      overheadPct: Number(found.overhead_pct),
      ppnPct: Number(found.ppn_pct),
      priceOverrides: ov,
      items: found.items.map((it) => ({
        ahsp_code: it.ahsp_code,
        volume: Number(it.volume),
        query_text: it.query_text,
      })),
    }
  }, [sourceMode, activeDraft, savedProjects])

  const requestPayload = useMemo(() => {
    if (!effectiveProject || effectiveProject.items.length === 0) return null
    return {
      project_name: effectiveProject.projectName || 'Estimasi RAB Proyek',
      region_id: effectiveProject.regionId || 'dki_jakarta',
      items: effectiveProject.items.map((it) => ({
        ahsp_code: it.ahsp_code,
        volume: it.volume,
      })),
      overhead_pct: effectiveProject.overheadPct,
      ppn_pct: effectiveProject.ppnPct,
      price_overrides: effectiveProject.priceOverrides,
      default_material_waste_pct: defaultWastePct,
      waste_overrides: wasteOverrides,
      rap_discount_pct: rapDiscountPct,
      rap_price_overrides: rapPriceOverrides,
      cement_bag_kg: cementBagKg,
      rebar_diameter_mm: rebarDiameterMm,
      target_duration_days: targetDurationDays,
    }
  }, [
    effectiveProject,
    defaultWastePct,
    wasteOverrides,
    rapDiscountPct,
    rapPriceOverrides,
    cementBagKg,
    rebarDiameterMm,
    targetDurationDays,
  ])

  useEffect(() => {
    if (!requestPayload) {
      setAnalysis(null)
      return
    }
    let cancelled = false
    setIsLoading(true)
    setErrorMsg(null)
    m2Api
      .analyze(requestPayload)
      .then((res) => {
        if (!cancelled) setAnalysis(res)
      })
      .catch((err: Error) => {
        if (!cancelled) setErrorMsg(err.message)
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [requestPayload])

  const handleExportExcel = async () => {
    if (!requestPayload) return
    setIsExporting(true)
    setErrorMsg(null)
    try {
      await m2Api.exportXlsx(requestPayload)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal export RAP Excel')
    } finally {
      setIsExporting(false)
    }
  }

  const handleExportPdf = async () => {
    if (!requestPayload) return
    setIsExportingPdf(true)
    setErrorMsg(null)
    try {
      await m2Api.exportPdf({
        ...requestPayload,
        company_name: poCompany.trim() || 'PT Konstruksi Presisi Nusantara',
        supplier_name: poSupplier.trim() || 'Supplier Bahan Bangunan',
        delivery_address: poAddress.trim() || 'Lokasi Proyek',
        notes: '',
      })
      setShowPdfMenu(false)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal export PDF PO')
    } finally {
      setIsExportingPdf(false)
    }
  }

  const toggleExpand = (rid: string) => {
    setExpandedIds((prev) => ({ ...prev, [rid]: !prev[rid] }))
  }

  const overrideCount =
    Object.keys(wasteOverrides).length + Object.keys(rapPriceOverrides).length

  const filteredMaterials = useMemo(() => {
    if (!analysis) return []
    const q = searchTerm.trim().toLowerCase()
    if (!q) return analysis.bahan_lines
    return analysis.bahan_lines.filter(
      (line) =>
        line.name.toLowerCase().includes(q) ||
        line.resource_id.toLowerCase().includes(q) ||
        line.market_unit.toLowerCase().includes(q),
    )
  }, [analysis, searchTerm])

  if (!effectiveProject || effectiveProject.items.length === 0) {
    return (
      <div className="flex min-h-[64vh] flex-col items-center justify-center rounded-3xl border border-neutral-200 bg-white px-6 py-16 text-center">
        <EstimatorAgentBadge size="md" showLabel label="Mandor" />
        <h2 className="mt-5 text-lg font-bold text-[#0F1115]">
          Belum ada RAB untuk dianalisa
        </h2>
        <p className="mt-1 text-xs text-neutral-500">
          Susun pekerjaan di RAB AHSP terlebih dahulu.
        </p>
        <button
          type="button"
          onClick={onBackToM1}
          className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#0F1115] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-neutral-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Buka RAB AHSP
        </button>
      </div>
    )
  }

  const marginNum = analysis ? Number(analysis.projected_gross_margin) : 0
  const marginPctNum = analysis ? Number(analysis.projected_margin_pct) : 0
  const marginTone =
    marginPctNum >= 5
      ? {
          card: 'border-neutral-200 bg-white',
          text: 'text-emerald-700',
          badge: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
        }
      : marginNum >= 0
        ? {
            card: 'border-amber-200 bg-white',
            text: 'text-amber-700',
            badge: 'bg-amber-50 text-amber-800 border border-amber-200',
          }
        : {
            card: 'border-rose-200 bg-white',
            text: 'text-rose-700',
            badge: 'bg-rose-50 text-rose-700 border border-rose-200',
          }

  const renderSourceBreakdown = (line: RAPResourceLine, colSpan: number) => (
    <tr className="bg-slate-50/80">
      <td colSpan={colSpan} className="border-b border-slate-200 px-4 py-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="font-semibold text-slate-700">
              Sumber Kontribusi dari Item Pekerjaan Modul 1 ({line.sources.length} item)
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">
              {line.conversion_note}
            </span>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {line.sources.map((src, idx) => (
              <div
                key={`${src.ahsp_code}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono text-[10px] font-semibold text-blue-700">
                    {src.ahsp_code}
                  </span>
                  <p className="truncate font-medium text-slate-800">{src.ahsp_name}</p>
                  <p className="font-mono text-[11px] text-slate-400">
                    {formatQty(src.work_volume)} {src.work_unit} × {formatCoef(src.coefficient)}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-xs font-semibold text-slate-900">
                  {formatQty(src.contributed_qty)} {line.base_unit}
                </span>
              </div>
            ))}
          </div>
        </div>
      </td>
    </tr>
  )

  return (
    <div className="animate-fade-up space-y-6 pb-10">
      {/* Clean Single-Row Header */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F1115]">
            RAP &amp; Daftar Belanja Material
          </h1>
          <p className="mt-0.5 text-xs text-neutral-500">
            Konversi satuan toko bangunan, faktor waste &amp; proyeksi margin.
          </p>
        </div>

        {/* Toolbar Controls */}
        <div className="relative flex flex-wrap items-center gap-2">
          {/* Source Selector (Active M1 vs Saved SQLite Projects) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                refreshSavedProjects()
                setShowSourceMenu((v) => !v)
                setShowSettings(false)
              }}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-[#0F1115] transition hover:border-[#0F1115]"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#2563EB]" />
              <span className="max-w-44 truncate">
                {sourceMode === 'active'
                  ? effectiveProject.projectName
                  : effectiveProject.projectName}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-neutral-400" />
            </button>

            {showSourceMenu && (
              <div className="absolute right-0 top-11 z-30 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">Sumber Data Proyek</span>
                  <button
                    type="button"
                    onClick={() => setShowSourceMenu(false)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {activeDraft && (
                    <button
                      type="button"
                      onClick={() => {
                        setSourceMode('active')
                        setShowSourceMenu(false)
                      }}
                      className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                        sourceMode === 'active'
                          ? 'border-blue-300 bg-blue-50/70'
                          : 'border-slate-100 hover:bg-slate-50'
                      }`}
                    >
                      <p className="font-semibold text-slate-900">
                        RAB Aktif Modul 1 ({activeDraft.items.length} item)
                      </p>
                      <p className="truncate text-[11px] text-slate-500">{activeDraft.projectName}</p>
                    </button>
                  )}

                  {savedProjects.length > 0 && (
                    <div className="border-t border-slate-100 pt-2">
                      <p className="mb-1.5 text-[11px] font-medium text-slate-400">
                        Proyek Tersimpan (SQLite)
                      </p>
                      <div className="max-h-48 space-y-1 overflow-y-auto">
                        {savedProjects.map((p) => (
                          <button
                            key={p.project_id}
                            type="button"
                            onClick={() => {
                              setSourceMode(p.project_id)
                              setShowSourceMenu(false)
                            }}
                            className={`w-full rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                              sourceMode === p.project_id
                                ? 'border-blue-300 bg-blue-50/70'
                                : 'border-slate-100 hover:bg-slate-50'
                            }`}
                          >
                            <p className="truncate font-semibold text-slate-800">
                              {p.project_name}
                            </p>
                            <p className="font-mono text-[11px] text-emerald-700">
                              {formatIDR(p.grand_total)} · {p.items.length} item
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* RAP Settings Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowSettings((v) => !v)
                setShowSourceMenu(false)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
            >
              <Settings2 className="h-3.5 w-3.5 text-slate-500" />
              Waste {defaultWastePct}% · Semen {cementBagKg}kg · Ø{rebarDiameterMm}
            </button>

            {showSettings && (
              <div className="absolute right-0 top-11 z-30 w-80 rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Parameter Belanja & RAP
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
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-slate-500">Default Waste Bahan (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        step={0.5}
                        value={defaultWastePct}
                        onChange={(e) =>
                          setDefaultWastePct(Math.min(30, Math.max(0, Number(e.target.value) || 0)))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-slate-800 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-slate-500">Diskon Negosiasi (%)</label>
                      <input
                        type="number"
                        min={-30}
                        max={50}
                        step={0.5}
                        value={rapDiscountPct}
                        onChange={(e) =>
                          setRapDiscountPct(
                            Math.min(50, Math.max(-30, Number(e.target.value) || 0)),
                          )
                        }
                        className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-slate-800 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-slate-500">Kemasan Semen</label>
                      <select
                        value={cementBagKg}
                        onChange={(e) => setCementBagKg(Number(e.target.value) === 40 ? 40 : 50)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                      >
                        <option value={50}>50 kg / sak</option>
                        <option value={40}>40 kg / sak</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-slate-500">Diameter Besi Utama</label>
                      <select
                        value={rebarDiameterMm}
                        onChange={(e) => {
                          const v = Number(e.target.value)
                          setRebarDiameterMm(v === 8 ? 8 : v === 12 ? 12 : 10)
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                      >
                        <option value={8}>Ø8 mm (4,74 kg/ljr)</option>
                        <option value={10}>Ø10 mm (7,40 kg/ljr)</option>
                        <option value={12}>Ø12 mm (10,66 kg/ljr)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-slate-500">Target Durasi Kerja (Hari)</label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      step={5}
                      value={targetDurationDays}
                      onChange={(e) =>
                        setTargetDurationDays(
                          Math.min(1000, Math.max(1, Math.round(Number(e.target.value) || 1))),
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {overrideCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setWasteOverrides({})
                setRapPriceOverrides({})
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Override ({overrideCount})
            </button>
          )}

          {/* Export PDF PO Popover */}
          <div className="relative">
            <button
              type="button"
              disabled={!analysis}
              onClick={() => {
                setShowPdfMenu((v) => !v)
                setShowSourceMenu(false)
                setShowSettings(false)
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1115] transition hover:border-[#0F1115] disabled:opacity-40"
            >
              <FileText className="h-3.5 w-3.5 text-[#2563EB]" />
              PDF PO
            </button>

            {showPdfMenu && (
              <div className="absolute right-0 top-11 z-30 w-72 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0F1115]">Detail Purchase Order</span>
                  <button
                    type="button"
                    onClick={() => setShowPdfMenu(false)}
                    className="text-neutral-400 hover:text-[#0F1115]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="space-y-2.5 text-xs">
                  <div>
                    <label className="text-neutral-500">Perusahaan Pemesan</label>
                    <input
                      type="text"
                      value={poCompany}
                      onChange={(e) => setPoCompany(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[#0F1115] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-neutral-500">Kepada Supplier / Toko</label>
                    <input
                      type="text"
                      value={poSupplier}
                      onChange={(e) => setPoSupplier(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[#0F1115] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-neutral-500">Alamat Kirim Proyek</label>
                    <input
                      type="text"
                      value={poAddress}
                      onChange={(e) => setPoAddress(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[#0F1115] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isExportingPdf}
                    onClick={handleExportPdf}
                    className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F1115] px-4 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50"
                  >
                    {isExportingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                    Unduh PDF Purchase Order
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isExporting || !analysis}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#0F1115] px-4 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50"
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
            )}
            Export RAP
          </button>

          {onOpenModule3 && (
            <button
              type="button"
              onClick={onOpenModule3}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1115] transition hover:border-[#0F1115]"
            >
              Kurva-S
              <ChevronRight className="h-3.5 w-3.5 text-[#2563EB]" />
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>RAB Kontrak (Excl. PPN)</span>
            <Calculator className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-slate-900">
            {analysis ? formatIDR(analysis.rab_before_tax) : '—'}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-400">
            Termasuk PPN: {analysis ? formatIDR(analysis.rab_grand_total) : '—'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total RAP Belanja (PO)</span>
            <Package className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-blue-700">
            {analysis ? formatIDR(analysis.rap_total_order) : '—'}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-400">
            Net teoritis + waste: {analysis ? formatIDR(analysis.rap_total_net) : '—'}
          </p>
        </div>

        <div className={`rounded-2xl border p-4 shadow-xs ${marginTone.card}`}>
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Proyeksi Margin Kotor</span>
            <TrendingUp className={`h-4 w-4 ${marginTone.text}`} />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p className={`font-mono text-xl font-bold ${marginTone.text}`}>
              {analysis ? formatIDR(analysis.projected_gross_margin) : '—'}
            </p>
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px]">
            <span className={`rounded-md px-1.5 py-0.5 font-mono font-semibold ${marginTone.badge}`}>
              {analysis ? `${analysis.projected_margin_pct}%` : '—'}
            </span>
            <span className="text-slate-500">vs RAB (sebelum PPN)</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Kebutuhan Tenaga Kerja</span>
            <Users className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-slate-900">
            {analysis ? `${formatPackQty(analysis.total_labor_rounded_oh)} OH` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Estimasi{' '}
            <span className="font-mono font-semibold text-slate-800">
              {analysis ? `${analysis.recommended_total_crew} personil/hari` : '—'}
            </span>{' '}
            ({targetDurationDays} hari)
          </p>
        </div>
      </div>

      {/* Cost Composition Segmented Bar */}
      {analysis && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Komposisi Belanja RAP (PO) — {analysis.region_name} ({analysis.ikk_multiplier}×)
              </h2>
            </div>
            {isLoading && (
              <span className="inline-flex items-center gap-1.5 text-xs text-blue-600">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                Menghitung ulang...
              </span>
            )}
          </div>

          <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-neutral-100">
            <div
              className="bg-[#2563EB] transition-all"
              style={{ width: `${analysis.cost_composition.bahan_pct}%` }}
              title={`Material: ${analysis.cost_composition.bahan_pct}%`}
            />
            <div
              className="bg-[#0F1115] transition-all"
              style={{ width: `${analysis.cost_composition.tenaga_pct}%` }}
              title={`Tenaga: ${analysis.cost_composition.tenaga_pct}%`}
            />
            <div
              className="bg-neutral-400 transition-all"
              style={{ width: `${analysis.cost_composition.peralatan_pct}%` }}
              title={`Peralatan: ${analysis.cost_composition.peralatan_pct}%`}
            />
          </div>

          <div className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
            <div className="flex items-center justify-between rounded-xl border border-neutral-100 bg-neutral-50/70 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" />
                <span className="font-medium text-neutral-700">Material &amp; Bahan</span>
              </div>
              <span className="font-mono font-semibold text-[#0F1115]">
                {formatIDR(analysis.rap_bahan_order)} ({analysis.cost_composition.bahan_pct}%)
              </span>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-neutral-100 bg-neutral-50/70 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#0F1115]" />
                <span className="font-medium text-neutral-700">Upah Tenaga Kerja</span>
              </div>
              <span className="font-mono font-semibold text-[#0F1115]">
                {formatIDR(analysis.rap_tenaga_order)} ({analysis.cost_composition.tenaga_pct}%)
              </span>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-neutral-100 bg-neutral-50/70 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-neutral-400" />
                <span className="font-medium text-neutral-700">Sewa Peralatan</span>
              </div>
              <span className="font-mono font-semibold text-[#0F1115]">
                {formatIDR(analysis.rap_peralatan_order)} ({analysis.cost_composition.peralatan_pct}%)
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Main Tabbed Table Workspace */}
      {analysis && (
        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
          {/* Sub-tabs Header */}
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50/60 px-5 py-3.5 sm:flex-row sm:items-center">
            <div className="inline-flex flex-wrap rounded-xl bg-slate-200/70 p-1">
              {[
                {
                  id: 'material' as M2Tab,
                  label: `Belanja Material (${analysis.bahan_lines.length})`,
                  icon: Package,
                },
                {
                  id: 'labor' as M2Tab,
                  label: `Tenaga Kerja (${analysis.tenaga_lines.length})`,
                  icon: HardHat,
                },
                {
                  id: 'equipment' as M2Tab,
                  label: `Peralatan (${analysis.peralatan_lines.length})`,
                  icon: Wrench,
                },
                {
                  id: 'audit' as M2Tab,
                  label: 'Audit & RAB vs RAP',
                  icon: ClipboardCheck,
                },
              ].map((tab) => {
                const Icon = tab.icon
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      activeTab === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                )
              })}
            </div>

            {activeTab === 'material' && (
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari semen, besi, pasir..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* TAB 1: MATERIAL PROCUREMENT TABLE */}
          {activeTab === 'material' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Material & Kode</th>
                    <th className="px-3 py-3 text-right">Qty Teoritis</th>
                    <th className="px-3 py-3 text-right">Waste %</th>
                    <th className="px-3 py-3 text-right">Qty + Waste</th>
                    <th className="px-3 py-3">Order Toko (PO)</th>
                    <th className="px-3 py-3 text-right">Harga Beli RAP</th>
                    <th className="px-4 py-3 text-right">Total Belanja PO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMaterials.map((line) => {
                    const isOpen = !!expandedIds[line.resource_id]
                    return (
                      <Fragment key={line.resource_id}>
                        <tr className="transition hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => toggleExpand(line.resource_id)}
                              className="flex items-start gap-2 text-left"
                            >
                              {isOpen ? (
                                <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                              ) : (
                                <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                              )}
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                                    {line.resource_id}
                                  </span>
                                  <span className="font-semibold text-slate-900">{line.name}</span>
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-400">
                                  {line.conversion_note} · {line.sources.length} item pekerjaan
                                </p>
                              </div>
                            </button>
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-slate-700">
                            {formatQty(line.raw_quantity)} {line.base_unit}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <InlineDecimalCell
                              value={Number(line.waste_pct)}
                              min={0}
                              max={50}
                              step={0.5}
                              widthClass="w-16"
                              isOverridden={line.is_waste_overridden}
                              suffix="%"
                              onCommit={(val) => {
                                setWasteOverrides((prev) => {
                                  const next = { ...prev }
                                  if (val === null) delete next[line.resource_id]
                                  else next[line.resource_id] = val
                                  return next
                                })
                              }}
                            />
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-slate-700">
                            {formatQty(line.qty_with_waste)} {line.base_unit}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className="inline-flex items-center whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1 font-mono text-xs font-semibold text-[#2563EB]">
                              {formatPackQty(line.market_pack_qty)} {line.market_unit}
                            </span>
                            {Number(line.pack_size) > 1 && (
                              <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                                = {formatQty(line.equivalent_order_qty)} {line.base_unit}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <InlineDecimalCell
                              value={Number(line.rap_unit_price)}
                              min={0}
                              step={100}
                              widthClass="w-24"
                              isOverridden={line.is_rap_price_overridden}
                              onCommit={(val) => {
                                setRapPriceOverrides((prev) => {
                                  const next = { ...prev }
                                  if (val === null) delete next[line.resource_id]
                                  else next[line.resource_id] = val
                                  return next
                                })
                              }}
                            />
                            <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                              RAB: {formatIDR(line.rab_unit_price)}/{line.base_unit}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                            {formatIDR(line.rap_order_cost)}
                          </td>
                        </tr>
                        {isOpen && renderSourceBreakdown(line, 7)}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 2: LABOR / WORKFORCE HOK */}
          {activeTab === 'labor' && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Tenaga Kerja</th>
                    <th className="px-3 py-3 text-right">Total OH Teoritis</th>
                    <th className="px-3 py-3 text-right">Pembulatan Anggaran</th>
                    <th className="px-3 py-3 text-right">
                      Est. Personil / Hari ({analysis.target_duration_days} hr)
                    </th>
                    <th className="px-3 py-3 text-right">Upah RAP / OH</th>
                    <th className="px-4 py-3 text-right">Total Anggaran Upah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analysis.tenaga_lines.map((line) => {
                    const isOpen = !!expandedIds[line.resource_id]
                    const crew = analysis.workforce_breakdown.find(
                      (w) => w.resource_id === line.resource_id,
                    )
                    return (
                      <Fragment key={line.resource_id}>
                        <tr className="transition hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => toggleExpand(line.resource_id)}
                              className="flex items-start gap-2 text-left"
                            >
                              {isOpen ? (
                                <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                              ) : (
                                <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                              )}
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                                    {line.resource_id}
                                  </span>
                                  <span className="font-semibold text-slate-900">{line.name}</span>
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-400">
                                  Terlibat pada {line.sources.length} item pekerjaan
                                </p>
                              </div>
                            </button>
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-slate-700">
                            {formatQty(line.raw_quantity)} OH
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900">
                            {formatPackQty(line.market_pack_qty)} OH
                          </td>
                          <td className="px-3 py-3 text-right">
                            <span className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-800">
                              {crew ? crew.recommended_workers : 0} orang/hari
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right">
                            <InlineDecimalCell
                              value={Number(line.rap_unit_price)}
                              min={0}
                              step={5000}
                              widthClass="w-24"
                              isOverridden={line.is_rap_price_overridden}
                              onCommit={(val) => {
                                setRapPriceOverrides((prev) => {
                                  const next = { ...prev }
                                  if (val === null) delete next[line.resource_id]
                                  else next[line.resource_id] = val
                                  return next
                                })
                              }}
                            />
                            <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                              RAB: {formatIDR(line.rab_unit_price)}/OH
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                            {formatIDR(line.rap_order_cost)}
                          </td>
                        </tr>
                        {isOpen && renderSourceBreakdown(line, 6)}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: EQUIPMENT */}
          {activeTab === 'equipment' &&
            (analysis.peralatan_lines.length === 0 ? (
              <div className="px-6 py-12 text-center text-xs text-slate-500">
                Tidak ada kebutuhan sewa peralatan berat/mekanis pada daftar pekerjaan ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3">Uraian Peralatan</th>
                      <th className="px-3 py-3 text-right">Qty Teoritis</th>
                      <th className="px-3 py-3">Order Sewa (PO)</th>
                      <th className="px-3 py-3 text-right">Tarif RAP</th>
                      <th className="px-4 py-3 text-right">Anggaran Sewa RAP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analysis.peralatan_lines.map((line) => {
                      const isOpen = !!expandedIds[line.resource_id]
                      return (
                        <Fragment key={line.resource_id}>
                          <tr className="transition hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => toggleExpand(line.resource_id)}
                                className="flex items-start gap-2 text-left"
                              >
                                {isOpen ? (
                                  <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                                ) : (
                                  <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                                )}
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                                      {line.resource_id}
                                    </span>
                                    <span className="font-semibold text-slate-900">
                                      {line.name}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-slate-400">
                                    {line.conversion_note}
                                  </p>
                                </div>
                              </button>
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-slate-700">
                              {formatQty(line.raw_quantity)} {line.base_unit}
                            </td>
                            <td className="px-3 py-3">
                              <span className="inline-flex items-center rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-bold text-emerald-800">
                                {formatPackQty(line.market_pack_qty)} {line.market_unit}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right">
                              <InlineDecimalCell
                                value={Number(line.rap_unit_price)}
                                min={0}
                                step={1000}
                                widthClass="w-24"
                                isOverridden={line.is_rap_price_overridden}
                                onCommit={(val) => {
                                  setRapPriceOverrides((prev) => {
                                    const next = { ...prev }
                                    if (val === null) delete next[line.resource_id]
                                    else next[line.resource_id] = val
                                    return next
                                  })
                                }}
                              />
                              <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                                /{line.base_unit}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                              {formatIDR(line.rap_order_cost)}
                            </td>
                          </tr>
                          {isOpen && renderSourceBreakdown(line, 5)}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ))}

          {/* TAB 4: AUDIT & RAB VS RAP */}
          {activeTab === 'audit' && (
            <div className="space-y-5 p-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Perbandingan RAB Kontrak vs RAP Pelaksanaan
                  </h3>
                  <dl className="mt-3 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Biaya Langsung RAB (Tanpa OH/Profit)</dt>
                      <dd className="font-mono font-medium text-slate-800">
                        {formatIDR(analysis.rab_direct_cost)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">
                        Nilai Kontrak RAB (Sebelum PPN, +{analysis.overhead_pct}% OH/Profit)
                      </dt>
                      <dd className="font-mono font-semibold text-slate-900">
                        {formatIDR(analysis.rab_before_tax)}
                      </dd>
                    </div>
                    <div className="flex justify-between border-t border-slate-100 pt-2">
                      <dt className="text-slate-500">RAP Net (Qty + Waste × Harga RAP)</dt>
                      <dd className="font-mono font-medium text-slate-800">
                        {formatIDR(analysis.rap_total_net)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">RAP Belanja PO (Pembulatan Kemasan)</dt>
                      <dd className="font-mono font-bold text-blue-700">
                        {formatIDR(analysis.rap_total_order)}
                      </dd>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-2">
                      <dt className="font-semibold text-slate-900">
                        Proyeksi Margin Kotor (RAB - RAP PO)
                      </dt>
                      <dd className={`font-mono font-bold ${marginTone.text}`}>
                        {formatIDR(analysis.projected_gross_margin)} ({analysis.projected_margin_pct}
                        %)
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    Jaminan Arsitektur Deterministik (Zero LLM Math)
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-emerald-900/80">
                    Seluruh agregasi volume material, perhitungan waste, pembulatan kemasan pasar
                    (<code className="font-mono">ROUND_CEILING</code>), dan proyeksi margin
                    dihitung 100% oleh Python <code className="font-mono">decimal.Decimal</code>{' '}
                    tanpa melibatkan LLM.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] font-mono text-emerald-900">
                    <div className="rounded-lg bg-white/80 px-2.5 py-1.5">
                      deterministic: {String(analysis.engine_metadata.deterministic)}
                    </div>
                    <div className="rounded-lg bg-white/80 px-2.5 py-1.5">
                      llm_math_used: {String(analysis.engine_metadata.llm_math_used)}
                    </div>
                    <div className="col-span-2 rounded-lg bg-white/80 px-2.5 py-1.5">
                      formula_version: {analysis.engine_metadata.formula_version}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Jejak Audit Perhitungan RAP
                </h3>
                <ul className="mt-2.5 space-y-1.5 font-mono text-xs text-slate-700">
                  {analysis.audit_log.map((line, i) => (
                    <li key={i} className="leading-relaxed">
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
