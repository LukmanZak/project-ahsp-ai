import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react'
import { m1Api, type SavedProjectRecord } from '../../api/m1Client'
import {
  m4Api,
  type ItemProgressEntry,
  type OpnameAnalysisRequest,
  type OpnameAnalysisResponse,
  type OpnamePreset,
} from '../../api/m4Client'
import { EstimatorAgentBadge } from '../../components/EstimatorAgentBadge'
import { loadContractorBranding, saveContractorBranding } from '../../utils/brandingStorage'
import { formatIDR } from '../../utils/format'
import type { ActiveProjectDraft } from '../m2_rap/M2Workspace'

interface M4WorkspaceProps {
  activeDraft: ActiveProjectDraft | null
  onBackToM1: () => void
  onOpenModule3?: () => void
}

type M4SubTab = 'evm' | 'input' | 'ba' | 'audit'

const PRESET_BUTTONS: Array<{ id: OpnamePreset; label: string; desc: string; dot: string }> = [
  { id: 'on_track', label: 'Sesuai Jadwal', desc: 'SPI ~0.98 · CPI ~1.00', dot: 'bg-[#2563EB]' },
  { id: 'delayed_overbudget', label: 'Terlambat & Over-Budget', desc: 'Risiko SCM · CPI < 0.90', dot: 'bg-rose-500' },
  { id: 'ahead_efficient', label: 'Cepat & Hemat', desc: 'SPI > 1.05 · CPI > 1.05', dot: 'bg-emerald-500' },
]

function compactJuta(num: number): string {
  const abs = Math.abs(num)
  const sign = num < 0 ? '-' : ''
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}M`
  if (abs >= 1_000_000) return `${sign}${Math.round(abs / 1_000_000)}jt`
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}rb`
  return `${sign}${Math.round(abs)}`
}

export function M4Workspace({ activeDraft, onBackToM1, onOpenModule3 }: M4WorkspaceProps) {
  const [savedProjects, setSavedProjects] = useState<SavedProjectRecord[]>([])
  const [sourceMode, setSourceMode] = useState<'active' | 'saved'>('active')
  const [selectedSaved, setSelectedSaved] = useState<SavedProjectRecord | null>(null)
  const [showSourceMenu, setShowSourceMenu] = useState(false)

  // Schedule & Opname controls
  const [totalWeeks, setTotalWeeks] = useState(12)
  const [reportWeek, setReportWeek] = useState(6)
  const [periodNo, setPeriodNo] = useState(2)
  const [dpPct, setDpPct] = useState(20)
  const [retentionPct, setRetentionPct] = useState(5)
  const [actualCostInput, setActualCostInput] = useState<string>('')
  const [entriesMap, setEntriesMap] = useState<Record<string, ItemProgressEntry>>({})
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({})
  const [activePreset, setActivePreset] = useState<OpnamePreset | null>(null)
  const [presetNote, setPresetNote] = useState<string | null>(null)

  // UI state
  const [opname, setOpname] = useState<OpnameAnalysisResponse | null>(null)
  const [hoverWeek, setHoverWeek] = useState<number | null>(null)
  const [activeSubTab, setActiveSubTab] = useState<M4SubTab>('evm')
  const [isLoading, setIsLoading] = useState(false)
  const [isSimulating, setIsSimulating] = useState(false)
  const [isExportingXlsx, setIsExportingXlsx] = useState(false)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // PDF Berita Acara popover (shared branding)
  const [showPdfMenu, setShowPdfMenu] = useState(false)
  const initialBranding = useMemo(() => loadContractorBranding(), [])
  const [pdfCompany, setPdfCompany] = useState(initialBranding.companyName)
  const [pdfClient, setPdfClient] = useState(initialBranding.clientName)
  const [pdfContract, setPdfContract] = useState(initialBranding.contractNumber)
  const [pdfContractorSigner, setPdfContractorSigner] = useState(initialBranding.projectManager)
  const [pdfSupervisorSigner, setPdfSupervisorSigner] = useState(initialBranding.supervisorName)
  const [pdfNotes, setPdfNotes] = useState('')

  const seededProjectKeyRef = useRef<string>('')

  useEffect(() => {
    m1Api.listProjects().then(setSavedProjects).catch(() => {})
  }, [])

  const effectiveProject = useMemo<ActiveProjectDraft | null>(() => {
    if (sourceMode === 'saved' && selectedSaved) {
      const ov: Record<string, number> = {}
      Object.entries(selectedSaved.price_overrides || {}).forEach(([k, v]) => {
        ov[k] = Number(v)
      })
      return {
        projectName: selectedSaved.project_name,
        regionId: selectedSaved.region_id,
        overheadPct: Number(selectedSaved.overhead_pct),
        ppnPct: Number(selectedSaved.ppn_pct),
        priceOverrides: ov,
        items: selectedSaved.items.map((it) => ({
          ahsp_code: it.ahsp_code,
          volume: Number(it.volume),
          query_text: it.query_text,
        })),
      }
    }
    return activeDraft
  }, [activeDraft, sourceMode, selectedSaved])

  const projectSignature = useMemo(() => {
    if (!effectiveProject) return ''
    return `${effectiveProject.projectName}|${effectiveProject.regionId}|${effectiveProject.items
      .map((i) => `${i.ahsp_code}:${i.volume}`)
      .join(',')}`
  }, [effectiveProject])

  const applyPreset = useCallback(
    async (preset: OpnamePreset, targetWeek = reportWeek) => {
      if (!effectiveProject || effectiveProject.items.length === 0) return
      setIsSimulating(true)
      setErrorMsg(null)
      try {
        const res = await m4Api.simulatePreset({
          project_name: effectiveProject.projectName,
          region_id: effectiveProject.regionId,
          items: effectiveProject.items.map((i) => ({ ahsp_code: i.ahsp_code, volume: i.volume })),
          overhead_pct: effectiveProject.overheadPct,
          ppn_pct: effectiveProject.ppnPct,
          price_overrides: effectiveProject.priceOverrides,
          total_weeks: totalWeeks,
          report_week: Math.min(totalWeeks, Math.max(1, targetWeek)),
          preset,
        })
        const nextMap: Record<string, ItemProgressEntry> = {}
        for (const e of res.progress_entries) {
          nextMap[e.ahsp_code.toUpperCase()] = {
            ahsp_code: e.ahsp_code,
            prev_pct: Number(e.prev_pct),
            actual_pct: Number(e.actual_pct),
            field_note: e.field_note || '',
            photo_label: e.photo_label || '',
          }
        }
        setEntriesMap(nextMap)
        setPeriodNo(res.period_no)
        setActualCostInput(String(Math.round(Number(res.actual_cost_spent))))
        setActivePreset(preset)
        setPresetNote(res.summary_note)
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal menjalankan simulasi opname')
      } finally {
        setIsSimulating(false)
      }
    },
    [effectiveProject, totalWeeks, reportWeek],
  )

  // Auto-seed realistic on_track field opname once per project so UI feels immediately alive
  useEffect(() => {
    if (!effectiveProject || effectiveProject.items.length === 0) return
    if (seededProjectKeyRef.current === projectSignature) return
    seededProjectKeyRef.current = projectSignature
    void applyPreset('on_track', reportWeek)
  }, [effectiveProject, projectSignature, applyPreset, reportWeek])

  const requestPayload = useMemo<OpnameAnalysisRequest | null>(() => {
    if (!effectiveProject || effectiveProject.items.length === 0) return null
    const parsedAc = actualCostInput.trim() === '' ? null : Number(actualCostInput)
    return {
      project_name: effectiveProject.projectName,
      region_id: effectiveProject.regionId,
      items: effectiveProject.items.map((i) => ({ ahsp_code: i.ahsp_code, volume: i.volume })),
      overhead_pct: effectiveProject.overheadPct,
      ppn_pct: effectiveProject.ppnPct,
      price_overrides: effectiveProject.priceOverrides,
      total_weeks: totalWeeks,
      stage_overrides: [],
      termin_schedule: [],
      default_material_waste_pct: 5,
      rap_discount_pct: 0,
      material_lead_weeks: 1,
      report_week: Math.min(totalWeeks, Math.max(1, reportWeek)),
      period_no: Math.max(1, periodNo),
      progress_entries: Object.values(entriesMap),
      actual_cost_spent:
        parsedAc !== null && Number.isFinite(parsedAc) && parsedAc >= 0 ? parsedAc : null,
      dp_pct: dpPct,
      retention_pct: retentionPct,
    }
  }, [
    effectiveProject,
    totalWeeks,
    reportWeek,
    periodNo,
    entriesMap,
    actualCostInput,
    dpPct,
    retentionPct,
  ])

  useEffect(() => {
    if (!requestPayload) {
      setOpname(null)
      return
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      setIsLoading(true)
      setErrorMsg(null)
      m4Api
        .analyze(requestPayload)
        .then((res) => {
          if (!cancelled) setOpname(res)
        })
        .catch((err: Error) => {
          if (!cancelled) setErrorMsg(err.message)
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false)
        })
    }, 120)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [requestPayload])

  const updateItemEntry = (code: string, patch: Partial<ItemProgressEntry>) => {
    const key = code.toUpperCase()
    setActivePreset(null)
    setPresetNote(null)
    setEntriesMap((prev) => {
      const curr = prev[key] || {
        ahsp_code: code,
        prev_pct: 0,
        actual_pct: 0,
        field_note: '',
        photo_label: '',
      }
      const nextActual =
        patch.actual_pct !== undefined
          ? Math.min(100, Math.max(0, patch.actual_pct))
          : curr.actual_pct
      const rawPrev = patch.prev_pct !== undefined ? patch.prev_pct : curr.prev_pct
      const nextPrev = Math.min(nextActual, Math.max(0, rawPrev))
      return {
        ...prev,
        [key]: {
          ...curr,
          ...patch,
          actual_pct: nextActual,
          prev_pct: nextPrev,
        },
      }
    })
  }

  const handleMatchPlanned = () => {
    if (!opname) return
    const nextMap: Record<string, ItemProgressEntry> = {}
    for (const ln of opname.item_lines) {
      const key = ln.ahsp_code.toUpperCase()
      nextMap[key] = {
        ahsp_code: ln.ahsp_code,
        prev_pct: Number(ln.prev_pct),
        actual_pct: Number(ln.planned_pct),
        field_note: entriesMap[key]?.field_note || 'Disamakan dengan progres rencana.',
        photo_label: entriesMap[key]?.photo_label || '',
      }
    }
    setEntriesMap(nextMap)
    setActivePreset(null)
    setPresetNote(null)
  }

  const handleResetZero = () => {
    if (!opname) return
    const nextMap: Record<string, ItemProgressEntry> = {}
    for (const ln of opname.item_lines) {
      nextMap[ln.ahsp_code.toUpperCase()] = {
        ahsp_code: ln.ahsp_code,
        prev_pct: 0,
        actual_pct: 0,
        field_note: '',
        photo_label: '',
      }
    }
    setEntriesMap(nextMap)
    setActualCostInput('0')
    setActivePreset(null)
    setPresetNote(null)
  }

  const handlePhotoUpload = (code: string, file: File | null) => {
    if (!file) return
    const objUrl = URL.createObjectURL(file)
    setPhotoPreviews((prev) => ({ ...prev, [code.toUpperCase()]: objUrl }))
    updateItemEntry(code, { photo_label: file.name })
  }

  const handleExportXlsx = async () => {
    if (!requestPayload) return
    setIsExportingXlsx(true)
    setErrorMsg(null)
    try {
      await m4Api.exportXlsx(requestPayload)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal export Excel Opname & EVM')
    } finally {
      setIsExportingXlsx(false)
    }
  }

  const handleExportPdf = async () => {
    if (!requestPayload) return
    setIsExportingPdf(true)
    setErrorMsg(null)
    try {
      const saved = saveContractorBranding({
        companyName: pdfCompany,
        clientName: pdfClient,
        contractNumber: pdfContract,
        projectManager: pdfContractorSigner,
        supervisorName: pdfSupervisorSigner,
      })
      await m4Api.exportPdf({
        ...requestPayload,
        company_name: saved.companyName,
        client_name: saved.clientName,
        contract_number: saved.contractNumber,
        site_location: opname?.region_name || '',
        contractor_signer: saved.projectManager,
        supervisor_signer: saved.supervisorName,
        owner_signer: saved.clientName,
        notes: pdfNotes.trim(),
      })
      setShowPdfMenu(false)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal export PDF Berita Acara')
    } finally {
      setIsExportingPdf(false)
    }
  }

  if (!effectiveProject || effectiveProject.items.length === 0) {
    return (
      <div className="flex min-h-[64vh] flex-col items-center justify-center rounded-3xl border border-neutral-200 bg-white px-6 py-16 text-center">
        <EstimatorAgentBadge size="md" showLabel label="Pengawas" />
        <h2 className="mt-5 text-lg font-bold text-[#0F1115]">
          Belum ada RAB untuk di-opname
        </h2>
        <p className="mt-1 text-xs text-neutral-500">
          Buat estimasi di RAB AHSP untuk memantau progres fisik, EVM &amp; Berita Acara Termin.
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

  const evm = opname?.evm
  const billing = opname?.billing
  const scPoints = opname?.s_curve_comparison ?? []
  const hoveredPt = hoverWeek !== null ? scPoints.find((p) => p.week === hoverWeek) ?? null : null
  const devNum = evm ? Number(evm.progress_deviation_pct) : 0
  const spiNum = evm ? Number(evm.spi) : 1
  const cpiNum = evm ? Number(evm.cpi) : 1
  const hasScmAlert = devNum <= -10

  // Dual-line SVG geometry
  const svgW = 760
  const svgH = 260
  const padL = 46
  const padR = 24
  const padT = 22
  const padB = 34
  const plotW = svgW - padL - padR
  const plotH = svgH - padT - padB
  const nWeeks = Math.max(1, opname?.total_weeks ?? totalWeeks)
  const xAt = (wk: number) => padL + (wk / nWeeks) * plotW
  const yAt = (pct: number) => padT + (1 - Math.min(100, Math.max(0, pct)) / 100) * plotH

  const plannedPath = [
    `M ${xAt(0)} ${yAt(0)}`,
    ...scPoints.map((p) => `L ${xAt(p.week)} ${yAt(Number(p.planned_cum_pct))}`),
  ].join(' ')

  const actualPts = scPoints.filter((p) => p.actual_cum_pct !== null)
  const actualPath =
    actualPts.length > 0
      ? [
          `M ${xAt(0)} ${yAt(0)}`,
          ...actualPts.map((p) => `L ${xAt(p.week)} ${yAt(Number(p.actual_cum_pct))}`),
        ].join(' ')
      : ''

  return (
    <div className="animate-fade-up space-y-6 pb-12">
      {/* Header + Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0F1115]">
              Opname Progres &amp; Earned Value (EVM)
            </h1>
            <p className="mt-0.5 text-xs text-neutral-500">
              Kurva-S Rencana vs Aktual, indeks SPI/CPI, dan Berita Acara Tagihan Termin.
            </p>
          </div>

          <div className="relative flex flex-wrap items-center gap-2">
            {/* Project Source Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  m1Api.listProjects().then(setSavedProjects).catch(() => {})
                  setShowSourceMenu((v) => !v)
                  setShowPdfMenu(false)
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-[#0F1115] transition hover:border-[#0F1115]"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#2563EB]" />
                <span className="max-w-44 truncate">{effectiveProject.projectName}</span>
                <ChevronDown className="h-3.5 w-3.5 text-neutral-400" />
              </button>

              {showSourceMenu && (
                <div className="absolute right-0 top-11 z-30 w-72 rounded-2xl border border-neutral-200 bg-white p-3 shadow-xl">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    Sumber RAB
                  </p>
                  {activeDraft && (
                    <button
                      type="button"
                      onClick={() => {
                        setSourceMode('active')
                        setShowSourceMenu(false)
                      }}
                      className={`mb-2 w-full rounded-xl border px-3 py-2 text-left text-xs ${
                        sourceMode === 'active'
                          ? 'border-[#2563EB] bg-blue-50/50 text-[#0F1115]'
                          : 'border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      <p className="font-semibold">RAB Aktif · {activeDraft.projectName}</p>
                      <p className="text-[11px] text-neutral-500">
                        {activeDraft.items.length} item pekerjaan
                      </p>
                    </button>
                  )}
                  <div className="max-h-48 space-y-1 overflow-y-auto">
                    {savedProjects.map((p) => (
                      <button
                        key={p.project_id}
                        type="button"
                        onClick={() => {
                          setSelectedSaved(p)
                          setSourceMode('saved')
                          setShowSourceMenu(false)
                        }}
                        className="w-full rounded-lg px-2.5 py-2 text-left text-xs hover:bg-neutral-50"
                      >
                        <p className="truncate font-semibold text-[#0F1115]">{p.project_name}</p>
                        <p className="font-mono text-[11px] text-neutral-500">
                          {formatIDR(p.grand_total)}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* PDF Berita Acara Popover */}
            <div className="relative">
              <button
                type="button"
                disabled={!opname}
                onClick={() => {
                  const latest = loadContractorBranding()
                  setPdfCompany(latest.companyName)
                  setPdfClient(latest.clientName)
                  setPdfContract(latest.contractNumber)
                  setPdfContractorSigner(latest.projectManager)
                  setPdfSupervisorSigner(latest.supervisorName)
                  setShowPdfMenu((v) => !v)
                  setShowSourceMenu(false)
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1115] transition hover:border-[#0F1115] disabled:opacity-40"
              >
                <FileText className="h-3.5 w-3.5 text-[#2563EB]" />
                PDF Berita Acara
              </button>

              {showPdfMenu && (
                <div className="absolute right-0 top-11 z-30 w-80 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0F1115]">
                      Detail Berita Acara (MC-{String(periodNo).padStart(2, '0')})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPdfMenu(false)}
                      className="text-neutral-400 hover:text-[#0F1115]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div>
                      <label className="text-neutral-500">Kontraktor Pelaksana</label>
                      <input
                        type="text"
                        value={pdfCompany}
                        onChange={(e) => setPdfCompany(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-neutral-200 px-2.5 py-1.5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-neutral-500">No. Kontrak / SPK</label>
                        <input
                          type="text"
                          value={pdfContract}
                          onChange={(e) => setPdfContract(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-neutral-500">Pemilik / Klien</label>
                        <input
                          type="text"
                          value={pdfClient}
                          onChange={(e) => setPdfClient(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-neutral-200 px-2 py-1.5"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-neutral-500">TTD Kontraktor</label>
                        <input
                          type="text"
                          value={pdfContractorSigner}
                          onChange={(e) => setPdfContractorSigner(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-neutral-200 px-2 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="text-neutral-500">TTD Pengawas/MK</label>
                        <input
                          type="text"
                          value={pdfSupervisorSigner}
                          onChange={(e) => setPdfSupervisorSigner(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-neutral-200 px-2 py-1.5"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-neutral-500">Catatan Tambahan</label>
                      <input
                        type="text"
                        value={pdfNotes}
                        onChange={(e) => setPdfNotes(e.target.value)}
                        placeholder="Mis. Lulus inspeksi bersama"
                        className="mt-1 w-full rounded-lg border border-neutral-200 px-2.5 py-1.5"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isExportingPdf}
                      onClick={handleExportPdf}
                      className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
                    >
                      {isExportingPdf ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FileText className="h-3.5 w-3.5" />
                      )}
                      Unduh Berita Acara PDF
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={isExportingXlsx || !opname}
              onClick={handleExportXlsx}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#0F1115] px-4 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-40"
            >
              {isExportingXlsx ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
              )}
              Excel EVM
            </button>
          </div>
        </div>

        {/* Inline Control & Scenario Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-neutral-50/60 px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1">
              <span className="text-neutral-500">Opname:</span>
              <span className="font-mono font-bold text-[#2563EB]">MC-</span>
              <input
                type="number"
                min={1}
                max={60}
                value={periodNo}
                onChange={(e) => setPeriodNo(Math.max(1, Number(e.target.value) || 1))}
                className="w-10 rounded border border-neutral-200 px-1 py-0.5 text-center font-mono font-semibold text-[#0F1115]"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1">
              <span className="text-neutral-500">Minggu Laporan:</span>
              <input
                type="number"
                min={1}
                max={totalWeeks}
                value={reportWeek}
                onChange={(e) =>
                  setReportWeek(Math.min(totalWeeks, Math.max(1, Number(e.target.value) || 1)))
                }
                className="w-11 rounded border border-neutral-200 px-1 py-0.5 text-center font-mono font-semibold text-[#0F1115]"
              />
              <span className="text-neutral-400">/ {totalWeeks} mg</span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1">
              <span className="text-neutral-500">Durasi:</span>
              <input
                type="number"
                min={4}
                max={52}
                value={totalWeeks}
                onChange={(e) => {
                  const nw = Math.min(52, Math.max(4, Number(e.target.value) || 12))
                  setTotalWeeks(nw)
                  setReportWeek((w) => Math.min(w, nw))
                }}
                className="w-11 rounded border border-neutral-200 px-1 py-0.5 text-center font-mono font-semibold text-[#0F1115]"
              />
              <span className="text-neutral-500">mg</span>
            </div>
          </div>

          {/* 3-Click Realistic Simulation Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-400">
              <Sparkles className="h-3 w-3 text-[#2563EB]" />
              Simulasi:
            </span>
            {PRESET_BUTTONS.map((btn) => {
              const active = activePreset === btn.id
              return (
                <button
                  key={btn.id}
                  type="button"
                  disabled={isSimulating}
                  title={btn.desc}
                  onClick={() => void applyPreset(btn.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'border-[#0F1115] bg-[#0F1115] text-white'
                      : 'border-neutral-200 bg-white text-neutral-700 hover:border-[#0F1115]'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${btn.dot}`} />
                  {btn.label}
                </button>
              )
            })}
          </div>
        </div>

        {presetNote && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2 text-[11px] text-blue-900">
            <span>
              <strong>Data Simulasi Lapangan:</strong> {presetNote} Semua angka tetap dihitung
              deterministik — Anda bebas ubah tiap item di tab <strong>Input Opname</strong>.
            </span>
            <button
              type="button"
              onClick={() => setPresetNote(null)}
              className="text-blue-400 hover:text-blue-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 4 KPI Cards */}
      {evm && billing && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-neutral-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Progres Fisik vs Rencana
              </p>
              {hasScmAlert && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                  <AlertTriangle className="h-2.5 w-2.5" />
                  SCM
                </span>
              )}
            </div>
            <p className="mt-2 tabular-nums font-mono text-xl font-bold text-[#0F1115]">
              {Number(evm.actual_pct).toFixed(2)}%
              <span className="ml-1.5 text-xs font-normal text-neutral-400">
                / {Number(evm.planned_pct).toFixed(2)}%
              </span>
            </p>
            <p
              className={`mt-1 font-mono text-[11px] font-semibold ${
                devNum >= -2 ? 'text-emerald-700' : devNum <= -10 ? 'text-rose-600' : 'text-amber-700'
              }`}
            >
              Deviasi: {devNum >= 0 ? '+' : ''}
              {devNum.toFixed(2)}%
            </p>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                SPI (Indeks Jadwal)
              </p>
              {spiNum >= 0.95 ? (
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              ) : (
                <TrendingDown className="h-4 w-4 text-rose-600" />
              )}
            </div>
            <p
              className={`mt-2 tabular-nums font-mono text-xl font-bold ${
                spiNum >= 0.95 ? 'text-emerald-700' : spiNum >= 0.85 ? 'text-amber-700' : 'text-rose-600'
              }`}
            >
              {evm.spi}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500">
              {evm.schedule_status} · Est. {evm.forecast_completion_weeks} mg
            </p>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                CPI (Indeks Biaya)
              </p>
              {cpiNum >= 0.97 ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-rose-600" />
              )}
            </div>
            <p
              className={`mt-2 tabular-nums font-mono text-xl font-bold ${
                cpiNum >= 0.97 ? 'text-emerald-700' : cpiNum >= 0.9 ? 'text-amber-700' : 'text-rose-600'
              }`}
            >
              {evm.cpi}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500">
              {evm.cost_status} · EAC {compactJuta(Number(evm.eac))}
            </p>
          </div>

          <div className="rounded-2xl border border-[#0F1115] bg-[#0F1115] p-5 text-white">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Tagihan Netto MC-{String(billing.period_no).padStart(2, '0')}
              </p>
              <Wallet className="h-4 w-4 text-[#60A5FA]" />
            </div>
            <p className="mt-2 tabular-nums font-mono text-xl font-bold">
              {formatIDR(billing.total_payable_this_period)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-400">
              Incl. PPN {Number(billing.ppn_pct)}% · Retensi {Number(billing.retention_pct)}%
            </p>
          </div>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-neutral-200 bg-neutral-100/80 p-1 text-xs">
          {(
            [
              { id: 'evm', label: 'Kurva-S & EVM' },
              { id: 'input', label: `Input Opname (${opname?.item_lines.length ?? 0})` },
              { id: 'ba', label: 'Berita Acara & Termin' },
              { id: 'audit', label: 'Audit & Peringatan' },
            ] as Array<{ id: M4SubTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveSubTab(t.id)}
              className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                activeSubTab === t.id
                  ? 'bg-white text-[#0F1115] shadow-xs'
                  : 'text-neutral-500 hover:text-[#0F1115]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563EB]" />}
          {onOpenModule3 && (
            <button
              type="button"
              onClick={onOpenModule3}
              className="text-xs font-medium text-neutral-500 transition hover:text-[#2563EB]"
            >
              ← Lihat Jadwal M3
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: KURVA-S RENCANA VS AKTUAL + EVM DETAIL */}
      {opname && evm && activeSubTab === 'evm' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Dual-Line S-Curve SVG */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5 lg:col-span-2">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0F1115]">
                    Kurva-S Rencana vs Aktual (%)
                  </h2>
                  <p className="text-[11px] text-neutral-500">
                    Garis putus-putus = Baseline M3 · Garis biru solid = Realisasi s/d Minggu{' '}
                    {opname.report_week}.
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-neutral-500">
                    <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-slate-400" />
                    Rencana (PV)
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#2563EB]">
                    <span className="inline-block h-0.5 w-4 bg-[#2563EB]" />
                    Aktual (EV)
                  </span>
                </div>
              </div>

              <div className="relative">
                <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full overflow-visible">
                  {[0, 25, 50, 75, 100].map((pct) => (
                    <g key={pct}>
                      <line
                        x1={padL}
                        y1={yAt(pct)}
                        x2={svgW - padR}
                        y2={yAt(pct)}
                        stroke="#E2E8F0"
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={yAt(pct) + 4}
                        textAnchor="end"
                        className="fill-neutral-400 font-mono text-[10px]"
                      >
                        {pct}%
                      </text>
                    </g>
                  ))}

                  {/* Report week vertical marker */}
                  <line
                    x1={xAt(opname.report_week)}
                    y1={padT}
                    x2={xAt(opname.report_week)}
                    y2={padT + plotH}
                    stroke="#2563EB"
                    strokeOpacity={0.35}
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                  <text
                    x={xAt(opname.report_week)}
                    y={padT - 7}
                    textAnchor="middle"
                    className="fill-[#2563EB] font-mono text-[10px] font-bold"
                  >
                    Cut-off M{opname.report_week}
                  </text>

                  {/* Planned curve */}
                  <path
                    d={plannedPath}
                    fill="none"
                    stroke="#94A3B8"
                    strokeWidth={2.2}
                    strokeDasharray="5 4"
                  />

                  {/* Actual curve */}
                  {actualPath && (
                    <path d={actualPath} fill="none" stroke="#2563EB" strokeWidth={2.8} />
                  )}

                  {/* Interactive points */}
                  {scPoints.map((pt) => {
                    const showLabel =
                      pt.week === 1 ||
                      pt.week === nWeeks ||
                      pt.week % Math.max(1, Math.ceil(nWeeks / 10)) === 0
                    return (
                      <g
                        key={pt.week}
                        onMouseEnter={() => setHoverWeek(pt.week)}
                        onMouseLeave={() => setHoverWeek(null)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={xAt(pt.week) - plotW / nWeeks / 2}
                          y={padT}
                          width={plotW / nWeeks}
                          height={plotH}
                          fill="transparent"
                        />
                        <circle
                          cx={xAt(pt.week)}
                          cy={yAt(Number(pt.planned_cum_pct))}
                          r={hoverWeek === pt.week ? 4.5 : 2.5}
                          fill="#94A3B8"
                        />
                        {pt.actual_cum_pct !== null && (
                          <circle
                            cx={xAt(pt.week)}
                            cy={yAt(Number(pt.actual_cum_pct))}
                            r={hoverWeek === pt.week ? 5.5 : 3.5}
                            fill="#2563EB"
                            stroke="#FFFFFF"
                            strokeWidth={1.5}
                          />
                        )}
                        {showLabel && (
                          <text
                            x={xAt(pt.week)}
                            y={svgH - 12}
                            textAnchor="middle"
                            className="fill-neutral-400 font-mono text-[10px]"
                          >
                            M{pt.week}
                          </text>
                        )}
                      </g>
                    )
                  })}
                </svg>

                {hoveredPt && (
                  <div className="mt-2 flex flex-wrap items-center gap-4 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-[11px]">
                    <span className="font-mono font-bold text-[#0F1115]">
                      Minggu {hoveredPt.week}
                    </span>
                    <span className="text-neutral-600">
                      Rencana: <strong className="font-mono">{hoveredPt.planned_cum_pct}%</strong> (
                      {formatIDR(hoveredPt.pv_cum)})
                    </span>
                    {hoveredPt.actual_cum_pct !== null && hoveredPt.ev_cum && hoveredPt.ac_cum && (
                      <>
                        <span className="text-[#2563EB]">
                          Aktual: <strong className="font-mono">{hoveredPt.actual_cum_pct}%</strong>{' '}
                          ({formatIDR(hoveredPt.ev_cum)})
                        </span>
                        <span className="text-neutral-600">
                          AC: <strong className="font-mono">{formatIDR(hoveredPt.ac_cum)}</strong>
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Full EVM Metrics Panel */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-5">
              <h2 className="text-sm font-bold text-[#0F1115]">Ringkasan Indikator EVM</h2>
              <p className="mt-0.5 text-[11px] text-neutral-500">
                100% aritmetika <code className="font-mono">Decimal</code> (Zero LLM Math).
              </p>

              <dl className="mt-4 space-y-2 text-xs">
                {[
                  ['BAC (Kontrak Excl.)', formatIDR(evm.bac)],
                  ['PV (Planned Value)', formatIDR(evm.pv)],
                  ['EV (Earned Value)', formatIDR(evm.ev)],
                  ['AC (Actual Cost)', formatIDR(evm.ac)],
                  ['SV (EV − PV)', formatIDR(evm.sv)],
                  ['CV (EV − AC)', formatIDR(evm.cv)],
                  ['EAC (BAC / CPI)', formatIDR(evm.eac)],
                  ['ETC (EAC − AC)', formatIDR(evm.etc)],
                  ['VAC (BAC − EAC)', formatIDR(evm.vac)],
                  ['TCPI', evm.tcpi],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between border-b border-neutral-100 pb-1.5"
                  >
                    <dt className="text-neutral-500">{label}</dt>
                    <dd className="tabular-nums font-mono font-semibold text-[#0F1115]">{val}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>

          {/* Stage Progress Bars */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-5">
            <h2 className="text-sm font-bold text-[#0F1115]">Progres per Tahapan Pekerjaan</h2>
            <div className="mt-4 space-y-3.5">
              {opname.stages.map((st) => {
                const pPct = Number(st.planned_pct)
                const aPct = Number(st.actual_pct)
                const dev = Number(st.deviation_pct)
                return (
                  <div key={st.stage_id} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#0F1115]">
                        {st.stage_label}{' '}
                        <span className="font-mono text-[11px] font-normal text-neutral-400">
                          · Mg {st.start_week}–{st.end_week} · Bobot {st.weight_pct}%
                        </span>
                      </span>
                      <span className="tabular-nums font-mono text-[11px]">
                        <span className="text-[#2563EB] font-bold">{aPct.toFixed(1)}%</span>
                        <span className="text-neutral-400"> / Renc {pPct.toFixed(1)}%</span>
                        <span
                          className={`ml-2 font-semibold ${
                            dev >= -2
                              ? 'text-emerald-700'
                              : dev <= -10
                                ? 'text-rose-600'
                                : 'text-amber-700'
                          }`}
                        >
                          ({dev >= 0 ? '+' : ''}
                          {dev.toFixed(1)}%)
                        </span>
                      </span>
                    </div>
                    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-blue-500 transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, aPct))}%` }}
                      />
                      <div
                        className="absolute inset-y-0 w-0.5 bg-[#0F1115]"
                        style={{ left: `${Math.min(100, Math.max(0, pPct))}%` }}
                        title={`Target rencana: ${pPct.toFixed(1)}%`}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: INPUT OPNAME PER ITEM */}
      {opname && activeSubTab === 'input' && (
        <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
          <div className="flex flex-col justify-between gap-3 border-b border-neutral-100 px-5 py-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-sm font-bold text-[#0F1115]">Input Opname Lapangan per Item</h2>
              <p className="text-[11px] text-neutral-500">
                Ubah persentase realisasi, catatan pengawas, dan lampirkan foto bukti lapangan.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5">
                <span className="text-neutral-500">Total AC (Rp):</span>
                <input
                  type="number"
                  min={0}
                  step={100000}
                  value={actualCostInput}
                  onChange={(e) => {
                    setActualCostInput(e.target.value)
                    setActivePreset(null)
                  }}
                  placeholder="Otomatis RAP"
                  className="w-32 rounded border border-neutral-200 bg-white px-2 py-0.5 text-right font-mono font-semibold text-[#0F1115]"
                />
              </div>

              <button
                type="button"
                onClick={handleMatchPlanned}
                className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 font-semibold text-[#0F1115] hover:border-[#0F1115]"
              >
                Samakan = Rencana
              </button>
              <button
                type="button"
                onClick={handleResetZero}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 font-medium text-neutral-600 hover:bg-neutral-50"
              >
                <RotateCcw className="h-3 w-3" />
                Reset 0%
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500">
                <tr>
                  <th className="px-4 py-2.5">Kode &amp; Uraian Pekerjaan</th>
                  <th className="px-3 py-2.5 text-right">Bobot</th>
                  <th className="px-3 py-2.5 text-right">Renc %</th>
                  <th className="px-3 py-2.5 text-right">Lalu %</th>
                  <th className="w-52 px-3 py-2.5">Saat Ini %</th>
                  <th className="px-3 py-2.5 text-right">Prestasi (EV)</th>
                  <th className="px-3 py-2.5">Catatan Lapangan</th>
                  <th className="px-3 py-2.5">Foto Bukti</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {opname.item_lines.map((ln) => {
                  const key = ln.ahsp_code.toUpperCase()
                  const entry = entriesMap[key]
                  const actVal = entry ? entry.actual_pct : Number(ln.actual_pct)
                  const prevVal = entry ? entry.prev_pct : Number(ln.prev_pct)
                  const previewUrl = photoPreviews[key]
                  return (
                    <tr key={ln.ahsp_code} className="align-top hover:bg-neutral-50/70">
                      <td className="px-4 py-3">
                        <span className="font-mono text-[10px] font-bold text-[#2563EB]">
                          {ln.ahsp_code}
                        </span>
                        <p className="max-w-xs font-medium text-[#0F1115]">{ln.ahsp_name}</p>
                        <p className="text-[10px] text-neutral-400">
                          {ln.stage_label} · {Number(ln.volume).toLocaleString('id-ID')} {ln.unit}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-neutral-600">
                        {ln.weight_pct}%
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-neutral-600">
                        {Number(ln.planned_pct).toFixed(1)}%
                      </td>
                      <td className="px-3 py-3 text-right">
                        <input
                          type="number"
                          min={0}
                          max={actVal}
                          step={1}
                          value={prevVal}
                          onChange={(e) =>
                            updateItemEntry(ln.ahsp_code, { prev_pct: Number(e.target.value) || 0 })
                          }
                          className="w-16 rounded border border-neutral-200 px-1.5 py-1 text-right font-mono text-xs"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={actVal}
                            onChange={(e) =>
                              updateItemEntry(ln.ahsp_code, { actual_pct: Number(e.target.value) })
                            }
                            className="w-24 accent-[#2563EB]"
                          />
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={1}
                            value={actVal}
                            onChange={(e) =>
                              updateItemEntry(ln.ahsp_code, {
                                actual_pct: Number(e.target.value) || 0,
                              })
                            }
                            className="w-16 rounded border border-neutral-200 px-1.5 py-1 text-right font-mono text-xs font-bold text-[#2563EB]"
                          />
                        </div>
                        <p className="mt-0.5 text-[10px] font-mono text-neutral-400">
                          Delta: +{ln.delta_pct}%
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums font-mono font-semibold text-[#0F1115]">
                        {formatIDR(ln.ev_value)}
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="text"
                          value={entry?.field_note ?? ln.field_note}
                          onChange={(e) =>
                            updateItemEntry(ln.ahsp_code, { field_note: e.target.value })
                          }
                          placeholder="Catatan progres..."
                          className="w-44 rounded-lg border border-neutral-200 px-2 py-1 text-[11px]"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-1">
                          {previewUrl && (
                            <img
                              src={previewUrl}
                              alt={ln.ahsp_code}
                              className="h-10 w-14 rounded object-cover border border-neutral-200"
                            />
                          )}
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2 py-1 text-[10px] font-medium text-neutral-600 hover:border-[#2563EB] hover:text-[#2563EB]">
                            <Camera className="h-3 w-3 shrink-0" />
                            <span className="max-w-24 truncate">
                              {entry?.photo_label || ln.photo_label || 'Upload foto'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handlePhotoUpload(ln.ahsp_code, e.target.files?.[0] || null)
                              }
                            />
                          </label>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: BERITA ACARA & TAGIHAN TERMIN */}
      {opname && billing && activeSubTab === 'ba' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="rounded-2xl border border-neutral-200 bg-white p-6 lg:col-span-2">
            <div className="flex items-start justify-between gap-4 border-b border-neutral-100 pb-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                  Sertifikat Pembayaran Termin
                </p>
                <h2 className="mt-0.5 text-lg font-bold text-[#0F1115]">
                  Berita Acara Opname MC-{String(billing.period_no).padStart(2, '0')}
                </h2>
                <p className="text-xs text-neutral-500">
                  {opname.project_name} · Minggu {billing.report_week} dari {opname.total_weeks}{' '}
                  minggu
                </p>
              </div>
              <span className="rounded-full bg-blue-50 px-3 py-1 font-mono text-xs font-bold text-[#2563EB]">
                {opname.evm.actual_pct}% Fisik
              </span>
            </div>

            <div className="mt-5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1">
                <span className="text-neutral-600">Prestasi Fisik Kumulatif Saat Ini (EV)</span>
                <span className="tabular-nums font-mono font-semibold text-[#0F1115]">
                  {formatIDR(billing.cumulative_gross_value)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-neutral-600">Dikurangi: Prestasi Kumulatif Sebelumnya</span>
                <span className="tabular-nums font-mono text-neutral-500">
                  − {formatIDR(billing.previous_gross_value)}
                </span>
              </div>
              <div className="flex items-center justify-between border-y border-neutral-200 bg-neutral-50 px-3 py-2 font-semibold">
                <span className="text-[#0F1115]">Prestasi Bruto Periode Ini</span>
                <span className="tabular-nums font-mono text-[#0F1115]">
                  {formatIDR(billing.period_gross_value)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-neutral-600">
                  Potongan Pengembalian DP ({billing.dp_pct}%)
                </span>
                <span className="tabular-nums font-mono text-rose-600">
                  − {formatIDR(billing.dp_deduction_amount)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-neutral-600">
                  Potongan Retensi Pemeliharaan ({billing.retention_pct}%)
                </span>
                <span className="tabular-nums font-mono text-rose-600">
                  − {formatIDR(billing.retention_amount)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-neutral-200 pt-2 font-semibold">
                <span className="text-[#0F1115]">Tagihan Netto (DPP Sebelum PPN)</span>
                <span className="tabular-nums font-mono text-[#0F1115]">
                  {formatIDR(billing.net_billable_before_ppn)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-neutral-600">PPN ({billing.ppn_pct}%)</span>
                <span className="tabular-nums font-mono text-neutral-700">
                  + {formatIDR(billing.ppn_amount)}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between rounded-xl bg-[#0F1115] px-4 py-3.5 text-white">
                <span className="text-xs font-bold uppercase tracking-wider">
                  Total Dibayarkan Periode Ini
                </span>
                <span className="tabular-nums font-mono text-lg font-bold">
                  {formatIDR(billing.total_payable_this_period)}
                </span>
              </div>
            </div>
          </section>

          <section className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5">
            <h3 className="text-sm font-bold text-[#0F1115]">Parameter Potongan</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-neutral-500">Potongan Uang Muka / DP (%)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={1}
                  value={dpPct}
                  onChange={(e) => setDpPct(Math.min(50, Math.max(0, Number(e.target.value) || 0)))}
                  className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 font-mono font-semibold"
                />
              </div>
              <div>
                <label className="text-neutral-500">Retensi Pemeliharaan (%)</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  step={0.5}
                  value={retentionPct}
                  onChange={(e) =>
                    setRetentionPct(Math.min(20, Math.max(0, Number(e.target.value) || 0)))
                  }
                  className="mt-1 w-full rounded-lg border border-neutral-200 px-3 py-2 font-mono font-semibold"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-neutral-100 pt-4">
              <button
                type="button"
                onClick={() => setShowPdfMenu(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-700"
              >
                <FileText className="h-3.5 w-3.5" />
                Cetak Berita Acara PDF
              </button>
              <button
                type="button"
                disabled={isExportingXlsx}
                onClick={handleExportXlsx}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-xs font-semibold text-[#0F1115] transition hover:border-[#0F1115]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Unduh Excel Opname &amp; EVM
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: AUDIT & PERINGATAN */}
      {opname && activeSubTab === 'audit' && (
        <div className="space-y-4">
          <section className="rounded-2xl border border-neutral-200 bg-white p-5">
            <h2 className="text-sm font-bold text-[#0F1115]">Peringatan &amp; Status Kontraktual</h2>
            <ul className="mt-3 space-y-2 text-xs">
              {opname.alerts.map((al, i) => {
                const isDanger = al.includes('SCM') || al.includes('membengkak') || al.includes('negatif')
                return (
                  <li
                    key={i}
                    className={`rounded-xl border px-3.5 py-2.5 ${
                      isDanger
                        ? 'border-rose-200 bg-rose-50 text-rose-800'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {al}
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="rounded-2xl border border-neutral-200 bg-white p-5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F1115]">
              <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
              Jejak Audit Deterministik Modul 4 ({opname.engine_metadata.formula_version})
            </div>
            <ul className="mt-3 space-y-2 text-xs text-neutral-600">
              {opname.audit_log.map((line, i) => (
                <li
                  key={i}
                  className="rounded-xl border border-neutral-100 bg-neutral-50/70 px-3.5 py-2.5 font-mono"
                >
                  {line}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  )
}
