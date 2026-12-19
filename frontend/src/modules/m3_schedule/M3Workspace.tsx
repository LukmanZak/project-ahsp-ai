import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react'
import { m1Api, type SavedProjectRecord } from '../../api/m1Client'
import { EstimatorAgentBadge } from '../../components/EstimatorAgentBadge'
import {
  m3Api,
  type ScheduleAnalysisRequest,
  type ScheduleAnalysisResponse,
  type StageOverride,
  type TerminMilestone,
} from '../../api/m3Client'
import type { ActiveProjectDraft } from '../m2_rap/M2Workspace'
import { loadContractorBranding, saveContractorBranding } from '../../utils/brandingStorage'
import { formatIDR } from '../../utils/format'

interface M3WorkspaceProps {
  activeDraft: ActiveProjectDraft | null
  onBackToM1: () => void
  onOpenModule4?: () => void
}

function buildDefaultTermins(totalWeeks: number): TerminMilestone[] {
  const w2 = Math.min(totalWeeks, Math.max(2, Math.round(totalWeeks * 0.3)))
  const w3 = totalWeeks >= 4 ? Math.min(totalWeeks, Math.max(w2 + 1, Math.round(totalWeeks * 0.6))) : totalWeeks
  const w4 = totalWeeks >= 5 ? Math.min(totalWeeks, Math.max(w3 + 1, Math.round(totalWeeks * 0.85))) : totalWeeks
  return [
    { label: 'DP Kontrak', week: 1, pct_of_contract: 20 },
    { label: 'Termin 1 (30%)', week: w2, pct_of_contract: 25 },
    { label: 'Termin 2 (65%)', week: w3, pct_of_contract: 25 },
    { label: 'Termin 3 (95%)', week: w4, pct_of_contract: 25 },
    { label: 'Retensi (100%)', week: totalWeeks, pct_of_contract: 5 },
  ]
}

function compactJuta(num: number): string {
  const abs = Math.abs(num)
  const sign = num < 0 ? '-' : ''
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}M`
  if (abs >= 1_000_000) return `${sign}${Math.round(abs / 1_000_000)}jt`
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}rb`
  return `${sign}${Math.round(abs)}`
}

export function M3Workspace({ activeDraft, onBackToM1, onOpenModule4 }: M3WorkspaceProps) {
  const [savedProjects, setSavedProjects] = useState<SavedProjectRecord[]>([])
  const [sourceMode, setSourceMode] = useState<'active' | 'saved'>('active')
  const [selectedSaved, setSelectedSaved] = useState<SavedProjectRecord | null>(null)
  const [showSourceMenu, setShowSourceMenu] = useState(false)
  const [showPdfMenu, setShowPdfMenu] = useState(false)
  const initialBranding = useMemo(() => loadContractorBranding(), [])
  const [pdfCompany, setPdfCompany] = useState(initialBranding.companyName)
  const [pdfClient, setPdfClient] = useState(initialBranding.clientName)
  const [pdfPm, setPdfPm] = useState(initialBranding.projectManager)
  const [pdfNotes, setPdfNotes] = useState('')
  const [isExportingPdf, setIsExportingPdf] = useState(false)

  const [totalWeeks, setTotalWeeks] = useState<number>(12)
  const [materialLeadWeeks, setMaterialLeadWeeks] = useState<number>(1)
  const [rapDiscountPct, setRapDiscountPct] = useState<number>(0)
  const [stageOverrides, setStageOverrides] = useState<Record<string, StageOverride>>({})
  const [termins, setTermins] = useState<TerminMilestone[]>(() => buildDefaultTermins(12))

  const [schedule, setSchedule] = useState<ScheduleAnalysisResponse | null>(null)
  const [hoverWeek, setHoverWeek] = useState<number | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [activeSubTab, setActiveSubTab] = useState<'kurvas' | 'cashflow' | 'audit'>('kurvas')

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

  const requestPayload = useMemo<ScheduleAnalysisRequest | null>(() => {
    if (!effectiveProject || effectiveProject.items.length === 0) return null
    return {
      project_name: effectiveProject.projectName,
      region_id: effectiveProject.regionId,
      items: effectiveProject.items.map((i) => ({
        ahsp_code: i.ahsp_code,
        volume: i.volume,
      })),
      overhead_pct: effectiveProject.overheadPct,
      ppn_pct: effectiveProject.ppnPct,
      price_overrides: effectiveProject.priceOverrides,
      total_weeks: totalWeeks,
      stage_overrides: Object.values(stageOverrides),
      termin_schedule: termins,
      default_material_waste_pct: 5,
      rap_discount_pct: rapDiscountPct,
      material_lead_weeks: materialLeadWeeks,
    }
  }, [effectiveProject, totalWeeks, stageOverrides, termins, rapDiscountPct, materialLeadWeeks])

  useEffect(() => {
    if (!requestPayload) {
      setSchedule(null)
      return
    }
    let cancelled = false
    setIsLoading(true)
    setErrorMsg(null)
    m3Api
      .analyze(requestPayload)
      .then((res) => {
        if (!cancelled) setSchedule(res)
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

  const handleWeeksChange = (nextWeeks: number) => {
    const clamped = Math.min(52, Math.max(4, nextWeeks))
    setTotalWeeks(clamped)
    setStageOverrides({})
    setTermins(buildDefaultTermins(clamped))
  }

  const updateStageTiming = (stageId: string, startWeek: number, durationWeeks: number) => {
    const s = Math.min(totalWeeks, Math.max(1, startWeek))
    const d = Math.min(totalWeeks - s + 1, Math.max(1, durationWeeks))
    setStageOverrides((prev) => ({
      ...prev,
      [stageId]: { stage_id: stageId, start_week: s, duration_weeks: d },
    }))
  }

  const handleExportExcel = async () => {
    if (!requestPayload) return
    setIsExporting(true)
    setErrorMsg(null)
    try {
      await m3Api.exportXlsx(requestPayload)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal export Excel Kurva-S')
    } finally {
      setIsExporting(false)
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
        projectManager: pdfPm,
      })
      await m3Api.exportPdf({
        ...requestPayload,
        company_name: saved.companyName,
        client_name: saved.clientName,
        project_manager: saved.projectManager,
        notes: pdfNotes.trim(),
      })
      setShowPdfMenu(false)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal export PDF Kurva-S')
    } finally {
      setIsExportingPdf(false)
    }
  }

  const terminSumPct = termins.reduce((acc, t) => acc + Number(t.pct_of_contract || 0), 0)

  if (!effectiveProject || effectiveProject.items.length === 0) {
    return (
      <div className="flex min-h-[64vh] flex-col items-center justify-center rounded-3xl border border-neutral-200 bg-white px-6 py-16 text-center">
        <EstimatorAgentBadge size="md" showLabel label="Mandor" />
        <h2 className="mt-5 text-lg font-bold text-[#0F1115]">
          Belum ada RAB untuk dijadwalkan
        </h2>
        <p className="mt-1 text-xs text-neutral-500">
          Buat estimasi di RAB AHSP untuk menghasilkan Gantt, Kurva-S &amp; cashflow.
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

  // SVG Chart computations for Kurva-S
  const timeline = schedule?.weekly_timeline ?? []
  const hoveredPoint =
    hoverWeek !== null ? timeline.find((p) => p.week === hoverWeek) ?? null : null

  const workingCapNum = schedule ? Number(schedule.working_capital_needed) : 0

  return (
    <div className="animate-fade-up space-y-6 pb-12">
      {/* Clean Header + Separate Parameter Bar */}
      <div className="space-y-3">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0F1115]">
              Jadwal Kerja &amp; Proyeksi Cashflow
            </h1>
            <p className="mt-0.5 text-xs text-neutral-500">
              Gantt mingguan, bobot Kurva-S 100%, dan kebutuhan modal kerja.
            </p>
          </div>

          <div className="relative flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  m1Api.listProjects().then(setSavedProjects).catch(() => {})
                  setShowSourceMenu((v) => !v)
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

            <div className="relative">
              <button
                type="button"
                disabled={!schedule}
                onClick={() => {
                  const latest = loadContractorBranding()
                  setPdfCompany(latest.companyName)
                  setPdfClient(latest.clientName)
                  setPdfPm(latest.projectManager)
                  setShowPdfMenu((v) => !v)
                  setShowSourceMenu(false)
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1115] transition hover:border-[#0F1115] disabled:opacity-40"
              >
                <FileText className="h-3.5 w-3.5 text-[#2563EB]" />
                PDF Kurva-S
              </button>

              {showPdfMenu && (
                <div className="absolute right-0 top-11 z-30 w-72 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0F1115]">Detail PDF Kurva-S &amp; Gantt</span>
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
                      <label className="text-neutral-500">Nama Perusahaan</label>
                      <input
                        type="text"
                        value={pdfCompany}
                        onChange={(e) => setPdfCompany(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-neutral-200 px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="text-neutral-500">Klien / Pemilik Proyek</label>
                      <input
                        type="text"
                        value={pdfClient}
                        onChange={(e) => setPdfClient(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-neutral-200 px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="text-neutral-500">Project Manager</label>
                      <input
                        type="text"
                        value={pdfPm}
                        onChange={(e) => setPdfPm(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-neutral-200 px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="text-neutral-500">Catatan (opsional)</label>
                      <input
                        type="text"
                        value={pdfNotes}
                        onChange={(e) => setPdfNotes(e.target.value)}
                        placeholder="Mis. Jadwal mengacu SPK rev.1"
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
                      Unduh PDF Landscape (A4)
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={isExporting || !schedule}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#0F1115] px-4 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-40"
            >
              {isExporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
              )}
              Export Excel Kurva-S
            </button>

            {onOpenModule4 && (
              <button
                type="button"
                onClick={onOpenModule4}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-[#2563EB] transition hover:bg-blue-100"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Opname &amp; EVM
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Clean Inline Parameter Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-neutral-200/80 bg-neutral-50/60 px-3.5 py-2 text-xs">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1">
            <span className="text-neutral-500">Durasi:</span>
            <input
              type="number"
              min={4}
              max={52}
              value={totalWeeks}
              onChange={(e) => handleWeeksChange(Number(e.target.value) || 12)}
              className="w-11 rounded border border-neutral-200 px-1 py-0.5 text-center font-mono font-semibold text-[#0F1115] focus:border-[#2563EB] focus:outline-none"
            />
            <span className="text-neutral-500">mg</span>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1">
            <span className="text-neutral-500">Lead Material:</span>
            <select
              value={materialLeadWeeks}
              onChange={(e) => setMaterialLeadWeeks(Number(e.target.value))}
              className="bg-transparent font-mono font-semibold text-[#0F1115] focus:outline-none"
            >
              <option value={0}>0 mg</option>
              <option value={1}>1 mg</option>
              <option value={2}>2 mg</option>
            </select>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1">
            <span className="text-neutral-500">Diskon RAP:</span>
            <input
              type="number"
              min={-20}
              max={30}
              step={0.5}
              value={rapDiscountPct}
              onChange={(e) => setRapDiscountPct(Number(e.target.value) || 0)}
              className="w-11 rounded border border-neutral-200 px-1 py-0.5 text-center font-mono font-semibold text-[#0F1115] focus:border-[#2563EB] focus:outline-none"
            />
            <span className="text-neutral-500">%</span>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 4 Clean KPI Cards */}
      {schedule && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-neutral-200 bg-white p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
              Nilai Kontrak (Excl. PPN)
            </p>
            <p className="mt-2 tabular-nums font-mono text-xl font-bold text-[#0F1115]">
              {formatIDR(schedule.rab_before_tax)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500">
              Grand Total incl. PPN: {formatIDR(schedule.rab_grand_total)}
            </p>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
              Total Belanja RAP
            </p>
            <p className="mt-2 tabular-nums font-mono text-xl font-bold text-[#0F1115]">
              {formatIDR(schedule.rap_total_order)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500">
              Puncak keluar Minggu {schedule.peak_week}: {formatIDR(schedule.peak_weekly_outflow)}
            </p>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                {workingCapNum > 0 && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />}
                Modal Kerja Minimum
              </p>
              <Wallet
                className={`h-4 w-4 ${workingCapNum > 0 ? 'text-amber-600' : 'text-[#2563EB]'}`}
              />
            </div>
            <p
              className={`mt-2 tabular-nums font-mono text-xl font-bold ${
                workingCapNum > 0 ? 'text-[#0F1115]' : 'text-emerald-700'
              }`}
            >
              {formatIDR(schedule.working_capital_needed)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500">
              {workingCapNum > 0
                ? `Saldo kas terendah di Minggu ${schedule.min_cash_week}`
                : 'Cashflow positif di semua minggu'}
            </p>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Saldo Kas Akhir (M{schedule.total_weeks})
              </p>
              <TrendingUp className="h-4 w-4 text-[#2563EB]" />
            </div>
            <p className="mt-2 tabular-nums font-mono text-xl font-bold text-[#2563EB]">
              {formatIDR(schedule.ending_cash_balance)}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500">
              {schedule.stages.length} tahapan kerja · 100.00% bobot
            </p>
          </div>
        </div>
      )}

      {/* Segmented View Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-neutral-200 bg-neutral-50 p-1">
          {[
            { id: 'kurvas', label: 'Gantt & Kurva-S' },
            { id: 'cashflow', label: 'Termin & Proyeksi Cashflow' },
            { id: 'audit', label: 'Audit Deterministik' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id as 'kurvas' | 'cashflow' | 'audit')}
              className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                activeSubTab === tab.id
                  ? 'bg-white text-[#0F1115] shadow-xs'
                  : 'text-neutral-500 hover:text-[#0F1115]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {isLoading && (
          <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563EB]" />
            Menghitung jadwal...
          </span>
        )}
      </div>

      {schedule && activeSubTab === 'kurvas' && (
        <div className="space-y-6">
          {/* Interactive S-Curve SVG Chart */}
          <section className="rounded-2xl border border-neutral-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0F1115]">
                  Kurva-S Progres Kumulatif (0% – 100%)
                </h2>
                <p className="text-xs text-neutral-400">
                  Arahkan kursor ke tiap minggu untuk melihat bobot mingguan &amp; nilai pekerjaan.
                </p>
              </div>
              {hoveredPoint ? (
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-1.5 font-mono text-xs">
                  <span className="font-bold text-[#0F1115]">Minggu {hoveredPoint.week}:</span>{' '}
                  <span className="text-[#2563EB]">
                    Kumulatif {hoveredPoint.cumulative_weight_pct}%
                  </span>{' '}
                  <span className="text-neutral-500">
                    (+{hoveredPoint.weekly_weight_pct}% · {formatIDR(hoveredPoint.weekly_rab_value)})
                  </span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-4 text-[11px] text-neutral-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-blue-100 border border-blue-300" />
                    Bobot Mingguan (%)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-0.5 w-4 bg-[#2563EB]" />
                    Kumulatif Kurva-S (%)
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4 overflow-x-auto">
              <svg viewBox="0 0 760 230" className="h-56 w-full min-w-[540px]">
                {/* Gridlines */}
                {[0, 25, 50, 75, 100].map((pct) => {
                  const y = 190 - (pct / 100) * 160
                  return (
                    <g key={pct}>
                      <line x1={48} y1={y} x2={736} y2={y} stroke="#F1F5F9" strokeWidth={1} />
                      <text
                        x={40}
                        y={y + 3.5}
                        textAnchor="end"
                        fontSize={10}
                        fill="#94A3B8"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {pct}%
                      </text>
                    </g>
                  )
                })}

                {(() => {
                  const n = Math.max(1, timeline.length)
                  const plotW = 688
                  const stepX = plotW / n
                  const maxWeekly = Math.max(
                    10,
                    ...timeline.map((p) => Number(p.weekly_weight_pct)),
                  )
                  const pts = timeline.map((p, i) => {
                    const x = 48 + stepX * i + stepX / 2
                    const y = 190 - (Number(p.cumulative_weight_pct) / 100) * 160
                    return { x, y, p }
                  })
                  const linePath = pts
                    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                    .join(' ')
                  const areaPath =
                    pts.length > 0
                      ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} 190 L ${pts[0].x.toFixed(1)} 190 Z`
                      : ''

                  return (
                    <>
                      {/* Weekly bars (scaled relative to maxWeekly -> max 85px height) */}
                      {pts.map(({ x, p }) => {
                        const barH = (Number(p.weekly_weight_pct) / maxWeekly) * 80
                        const bw = Math.min(26, Math.max(6, stepX * 0.55))
                        return (
                          <g key={`bar-${p.week}`}>
                            <rect
                              x={x - bw / 2}
                              y={190 - barH}
                              width={bw}
                              height={barH}
                              rx={3}
                              fill={hoverWeek === p.week ? '#BFDBFE' : '#EFF6FF'}
                              stroke="#93C5FD"
                              strokeWidth={0.8}
                            />
                            <text
                              x={x}
                              y={208}
                              textAnchor="middle"
                              fontSize={10}
                              fill={hoverWeek === p.week ? '#0F1115' : '#64748B'}
                              fontWeight={hoverWeek === p.week ? 700 : 500}
                              fontFamily="JetBrains Mono, monospace"
                            >
                              M{p.week}
                            </text>
                          </g>
                        )
                      })}

                      {areaPath && <path d={areaPath} fill="rgba(37, 99, 235, 0.08)" />}
                      {linePath && (
                        <path
                          d={linePath}
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth={2.5}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                        />
                      )}

                      {/* Interactive dots */}
                      {pts.map(({ x, y, p }) => (
                        <g
                          key={`dot-${p.week}`}
                          onMouseEnter={() => setHoverWeek(p.week)}
                          onMouseLeave={() => setHoverWeek(null)}
                          className="cursor-pointer"
                        >
                          <circle cx={x} cy={y} r={12} fill="transparent" />
                          <circle
                            cx={x}
                            cy={y}
                            r={hoverWeek === p.week ? 5 : 3.2}
                            fill={hoverWeek === p.week ? '#0F1115' : '#2563EB'}
                            stroke="#FFFFFF"
                            strokeWidth={1.5}
                          />
                        </g>
                      ))}
                    </>
                  )
                })()}
              </svg>
            </div>
          </section>

          {/* Interactive Gantt Chart Table */}
          <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-6 py-4">
              <div>
                <h2 className="text-sm font-bold text-[#0F1115]">
                  Jadwal Gantt Tahapan Pekerjaan
                </h2>
                <p className="text-xs text-neutral-400">
                  Sesuaikan minggu mulai dan durasi tiap tahap untuk melihat dampak pada Kurva-S &amp; cashflow.
                </p>
              </div>
              {Object.keys(stageOverrides).length > 0 && (
                <button
                  type="button"
                  onClick={() => setStageOverrides({})}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Jadwal Default
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500">
                  <tr>
                    <th className="px-4 py-2.5">Tahapan Pekerjaan</th>
                    <th className="px-3 py-2.5 text-right">Bobot</th>
                    <th className="px-3 py-2.5 text-center">Mulai</th>
                    <th className="px-3 py-2.5 text-center">Durasi</th>
                    {Array.from({ length: schedule.total_weeks }, (_, i) => (
                      <th key={i} className="px-1 py-2.5 text-center font-mono">
                        M{i + 1}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {schedule.stages.map((st) => (
                    <tr key={st.stage_id} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-2.5">
                        <p className="font-semibold text-[#0F1115]">{st.stage_label}</p>
                        <p className="font-mono text-[11px] text-neutral-400">
                          {st.item_count} item · {formatIDR(st.rab_cost)}
                        </p>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-mono font-semibold text-[#2563EB]">
                        {st.weight_pct}%
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        <div className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-1.5 py-0.5 font-mono">
                          <button
                            type="button"
                            onClick={() =>
                              updateStageTiming(st.stage_id, st.start_week - 1, st.duration_weeks)
                            }
                            className="px-1 text-neutral-400 hover:text-[#0F1115]"
                          >
                            -
                          </button>
                          <span className="w-6 text-center text-[11px] font-semibold">
                            M{st.start_week}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateStageTiming(st.stage_id, st.start_week + 1, st.duration_weeks)
                            }
                            className="px-1 text-neutral-400 hover:text-[#0F1115]"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        <div className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-1.5 py-0.5 font-mono">
                          <button
                            type="button"
                            onClick={() =>
                              updateStageTiming(st.stage_id, st.start_week, st.duration_weeks - 1)
                            }
                            className="px-1 text-neutral-400 hover:text-[#0F1115]"
                          >
                            -
                          </button>
                          <span className="w-6 text-center text-[11px] font-semibold">
                            {st.duration_weeks}m
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateStageTiming(st.stage_id, st.start_week, st.duration_weeks + 1)
                            }
                            className="px-1 text-neutral-400 hover:text-[#0F1115]"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      {st.weekly_weights.map((wPct, wIdx) => {
                        const weekNo = wIdx + 1
                        const active = weekNo >= st.start_week && weekNo <= st.end_week
                        return (
                          <td key={weekNo} className="px-0.5 py-2 text-center">
                            <div
                              title={
                                active
                                  ? `${st.stage_label} · Minggu ${weekNo}: ${wPct}%`
                                  : undefined
                              }
                              className={`mx-auto h-5 rounded-md transition ${
                                active
                                  ? 'bg-[#2563EB] text-[9px] font-mono leading-5 text-white'
                                  : 'bg-neutral-100/70'
                              }`}
                            >
                              {active && schedule.total_weeks <= 16 ? Number(wPct).toFixed(0) : ''}
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {schedule && activeSubTab === 'cashflow' && (
        <div className="space-y-6">
          {/* Cashflow Chart + Termin Schedule Editor */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left 7 cols: Cashflow Visualization */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0F1115]">
                    Arus Kas Mingguan &amp; Saldo Kumulatif
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Cash In (termin) vs Cash Out (material lead {materialLeadWeeks} mg + upah/alat).
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-neutral-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                    Masuk
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded-xs bg-neutral-800" />
                    Keluar
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-0.5 w-3.5 bg-[#2563EB]" />
                    Saldo
                  </span>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <svg viewBox="0 0 640 240" className="h-56 w-full min-w-[460px]">
                  {(() => {
                    const vals = timeline.flatMap((p) => [
                      Number(p.cash_in_termin),
                      Number(p.total_cash_out),
                      Number(p.cumulative_cashflow),
                    ])
                    const maxV = Math.max(1_000_000, ...vals)
                    const minV = Math.min(0, ...vals)
                    const span = Math.max(1, maxV - minV)
                    const yOf = (v: number) => 200 - ((v - minV) / span) * 168
                    const zeroY = yOf(0)
                    const n = Math.max(1, timeline.length)
                    const stepX = 560 / n

                    const cumPts = timeline.map((p, i) => ({
                      x: 64 + i * stepX + stepX / 2,
                      y: yOf(Number(p.cumulative_cashflow)),
                      p,
                    }))
                    const cumPath = cumPts
                      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                      .join(' ')

                    return (
                      <>
                        {/* Baseline zero line */}
                        <line
                          x1={56}
                          y1={zeroY}
                          x2={628}
                          y2={zeroY}
                          stroke="#CBD5E1"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={50}
                          y={yOf(maxV) + 4}
                          textAnchor="end"
                          fontSize={9.5}
                          fill="#94A3B8"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {compactJuta(maxV)}
                        </text>
                        <text
                          x={50}
                          y={zeroY + 3}
                          textAnchor="end"
                          fontSize={9.5}
                          fill="#64748B"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          0
                        </text>
                        {minV < 0 && (
                          <text
                            x={50}
                            y={yOf(minV) + 3}
                            textAnchor="end"
                            fontSize={9.5}
                            fill="#D97706"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {compactJuta(minV)}
                          </text>
                        )}

                        {cumPts.map(({ x, p }) => {
                          const cIn = Number(p.cash_in_termin)
                          const cOut = Number(p.total_cash_out)
                          const hIn = Math.abs(yOf(cIn) - zeroY)
                          const hOut = Math.abs(yOf(cOut) - zeroY)
                          const bw = Math.min(11, Math.max(4, stepX * 0.28))
                          return (
                            <g key={`cf-${p.week}`}>
                              {cIn > 0 && (
                                <rect
                                  x={x - bw - 1}
                                  y={zeroY - hIn}
                                  width={bw}
                                  height={hIn}
                                  rx={2}
                                  fill="#10B981"
                                />
                              )}
                              {cOut > 0 && (
                                <rect
                                  x={x + 1}
                                  y={zeroY - hOut}
                                  width={bw}
                                  height={hOut}
                                  rx={2}
                                  fill="#27272A"
                                />
                              )}
                              <text
                                x={x}
                                y={222}
                                textAnchor="middle"
                                fontSize={9.5}
                                fill="#64748B"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                M{p.week}
                              </text>
                            </g>
                          )
                        })}

                        {cumPath && (
                          <path
                            d={cumPath}
                            fill="none"
                            stroke="#2563EB"
                            strokeWidth={2.2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}
                        {cumPts.map(({ x, y, p }) => (
                          <circle
                            key={`cp-${p.week}`}
                            cx={x}
                            cy={y}
                            r={3}
                            fill={Number(p.cumulative_cashflow) < 0 ? '#D97706' : '#2563EB'}
                            stroke="#FFFFFF"
                            strokeWidth={1.2}
                          />
                        ))}
                      </>
                    )
                  })()}
                </svg>
              </div>
            </section>

            {/* Right 5 cols: Editable Termin Milestones */}
            <section className="rounded-2xl border border-neutral-200 bg-white p-6 lg:col-span-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#0F1115]">Skema Termin Kontrak</h2>
                  <p className="text-xs text-neutral-400">
                    Total saat ini:{' '}
                    <span
                      className={`font-mono font-bold ${
                        Math.abs(terminSumPct - 100) < 0.01 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {terminSumPct.toFixed(1)}%
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setTermins((prev) => [
                      ...prev,
                      { label: `Termin ${prev.length + 1}`, week: totalWeeks, pct_of_contract: 0 },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1 text-xs font-semibold text-[#0F1115] hover:bg-neutral-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah
                </button>
              </div>

              <div className="mt-4 space-y-2">
                {termins.map((tm, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-2 rounded-xl border border-neutral-200 px-2.5 py-2 text-xs"
                  >
                    <input
                      type="text"
                      value={tm.label}
                      onChange={(e) => {
                        const v = e.target.value
                        setTermins((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, label: v } : x)),
                        )
                      }}
                      className="col-span-5 rounded border border-transparent px-1.5 py-1 font-medium text-[#0F1115] focus:border-neutral-200 focus:outline-none"
                    />
                    <div className="col-span-3 flex items-center gap-1 font-mono">
                      <span className="text-neutral-400">M</span>
                      <input
                        type="number"
                        min={1}
                        max={totalWeeks}
                        value={tm.week}
                        onChange={(e) => {
                          const w = Math.min(totalWeeks, Math.max(1, Number(e.target.value) || 1))
                          setTermins((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, week: w } : x)),
                          )
                        }}
                        className="w-full rounded border border-neutral-200 px-1.5 py-1 text-center"
                      />
                    </div>
                    <div className="col-span-3 flex items-center gap-1 font-mono">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        value={tm.pct_of_contract}
                        onChange={(e) => {
                          const pct = Math.min(100, Math.max(0, Number(e.target.value) || 0))
                          setTermins((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, pct_of_contract: pct } : x)),
                          )
                        }}
                        className="w-full rounded border border-neutral-200 px-1.5 py-1 text-right"
                      />
                      <span className="text-neutral-400">%</span>
                    </div>
                    <button
                      type="button"
                      disabled={termins.length <= 1}
                      onClick={() => setTermins((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 flex justify-center text-neutral-300 hover:text-rose-500 disabled:opacity-30"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Weekly Cashflow Detail Table */}
          <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
            <div className="border-b border-neutral-100 px-6 py-4">
              <h2 className="text-sm font-bold text-[#0F1115]">Tabel Cashflow Mingguan</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500">
                  <tr>
                    <th className="px-4 py-2.5">Minggu</th>
                    <th className="px-4 py-2.5">Termin Masuk</th>
                    <th className="px-4 py-2.5 text-right">Cash In</th>
                    <th className="px-4 py-2.5 text-right">Material (RAP)</th>
                    <th className="px-4 py-2.5 text-right">Tenaga &amp; Alat</th>
                    <th className="px-4 py-2.5 text-right">Net Cashflow</th>
                    <th className="px-4 py-2.5 text-right">Saldo Kumulatif</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {timeline.map((pt) => {
                    const net = Number(pt.net_cashflow)
                    const cum = Number(pt.cumulative_cashflow)
                    return (
                      <tr key={pt.week} className="hover:bg-neutral-50/70">
                        <td className="px-4 py-2.5 font-mono font-semibold text-[#0F1115]">
                          Minggu {pt.week}
                        </td>
                        <td className="px-4 py-2.5 text-neutral-600">{pt.termin_label || '—'}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-mono font-semibold text-emerald-700">
                          {Number(pt.cash_in_termin) > 0 ? formatIDR(pt.cash_in_termin) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-mono text-neutral-600">
                          {formatIDR(pt.cash_out_material)}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums font-mono text-neutral-600">
                          {formatIDR(pt.cash_out_labor_equip)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right tabular-nums font-mono font-semibold ${
                            net >= 0 ? 'text-emerald-700' : 'text-neutral-700'
                          }`}
                        >
                          {net >= 0 ? '+' : ''}
                          {formatIDR(pt.net_cashflow)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right tabular-nums font-mono font-bold ${
                            cum < 0 ? 'text-amber-700' : 'text-[#0F1115]'
                          }`}
                        >
                          {formatIDR(pt.cumulative_cashflow)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {schedule && activeSubTab === 'audit' && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-6">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0F1115]">
            <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
            Jejak Audit Deterministik Modul 3 ({schedule.engine_metadata.arithmetic_precision})
          </div>
          <ul className="mt-4 space-y-2 text-xs text-neutral-600">
            {schedule.audit_log.map((line, i) => (
              <li key={i} className="rounded-xl border border-neutral-100 bg-neutral-50/70 px-3.5 py-2.5 font-mono">
                {line}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
