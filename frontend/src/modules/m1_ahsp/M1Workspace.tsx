import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  BookmarkCheck,
  Box as Box3dIcon,
  Calculator,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  FolderTree,
  GitCompare,
  Home,
  Loader2,
  MapPin,
  MoreHorizontal,
  Package,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  m1Api,
  type AgentTraceStep,
  type AHSPItem,
  type AHSPSearchHit,
  type BatchCalculationResponse,
  type BoQImportResponse,
  type CalculationResult,
  type ChatStreamResult,
  type HealthResponse,
  type MatchDecision,
  type ParsedWorkLine,
  type RegionPreset,
  type SavedProjectRecord,
} from '../../api/m1Client'
import { EstimatorAgentBadge } from '../../components/EstimatorAgentBadge'
import { formatIDR } from '../../utils/format'
import { downloadProjectJson, parseProjectJsonFile } from '../../utils/projectStorage'
import { BoQImportModal } from './BoQImportModal'
import { AuditTraceView, CalculatorCard } from './CalculatorCard'
import { CatalogModal } from './CatalogModal'
import { getCategoryStyle } from './categoryMeta'
import { HsdImportModal } from './HsdImportModal'
import type { PreviewRow } from './Preview3DModal'
import type { MepSyncItem } from './costInspector'
import { RabAuditModal } from './RabAuditModal'
import { RetrievalCard } from './RetrievalCard'
import { ScenarioCompareModal } from './ScenarioCompareModal'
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

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  displayText?: string
  traces?: AgentTraceStep[]
  isStreaming?: boolean
  rejectedLines?: ParsedWorkLine[]
}

export interface M1WorkspaceSummary {
  projectName: string
  regionName: string
  previewRows: PreviewRow[]
  grandTotalNumber: number
}

interface M1WorkspaceProps {
  health: HealthResponse | null
  external3DTrigger?: number
  onDraftChange?: (draft: ActiveProjectDraft | null) => void
  onSummaryChange?: (summary: M1WorkspaceSummary) => void
  onOpenModule2?: () => void
  onOpenModule3?: () => void
}

const STARTER_CHIPS = [
  {
    label: 'Rumah 45',
    projectName: 'Rumah Minimalis Tipe 45',
    displayText: 'Buatkan RAB lengkap Rumah Minimalis Tipe 45',
    prompt:
      'Pemasangan bouwplank 28 m1 dan galian tanah biasa 1 meter 16 m3 dan pondasi batu kali 1:4 14 m3 dan cor beton K-250 10 m3 dan pembesian beton 1100 kg dan pasangan bata merah 1:4 95 m2 dan plesteran 1:4 190 m2 dan cat tembok eksterior weathershield 120 m2 dan lantai granit 60x60 45 m2 dan plafon gypsum 9mm rangka hollow 45 m2 dan rangka atap baja ringan 62 m2 dan penutup atap genteng metal 62 m2',
  },
  {
    label: 'Rumah + MEP',
    projectName: 'Rumah 45 + MEP & Sanitair',
    displayText: 'Buatkan RAB Rumah 45 lengkap dengan MEP, Pintu & Sanitair',
    prompt:
      'Pemasangan bouwplank 28 m1 dan galian tanah biasa 1 meter 16 m3 dan pondasi batu kali 1:4 14 m3 dan cor beton K-250 10 m3 dan pembesian beton 1100 kg dan pasangan bata merah 1:4 95 m2 dan plesteran 1:4 190 m2 dan lantai granit 60x60 45 m2 dan plafon gypsum 9mm rangka hollow 45 m2 dan penutup atap genteng metal 62 m2 dan kusen pintu jendela aluminium 36 m1 dan pasang daun pintu hdf 5 buah dan instalasi titik lampu 14 titik dan instalasi stop kontak inbow 10 titik dan pasang box mcb 1 unit dan pipa air bersih 3/4 32 m1 dan pasang kloset duduk monoblok 2 unit dan waterproofing dak beton 18 m2',
  },
  {
    label: '2 Lantai',
    projectName: 'Rumah 2 Lantai Tipe 90',
    displayText: 'Buatkan RAB Rumah 2 Lantai Tipe 90',
    prompt:
      'Pemasangan bouwplank 32 m1 dan galian tanah biasa 2 meter 26 m3 dan pondasi batu kali 1:4 20 m3 dan cor beton K-250 22 m3 dan pembesian beton 2600 kg dan bekisting pelat lantai 55 m2 dan pasangan bata merah 1:4 185 m2 dan plesteran 1:4 370 m2 dan cat tembok eksterior weathershield 210 m2 dan lantai granit 60x60 90 m2 dan plafon gypsum 9mm rangka hollow 90 m2 dan rangka atap baja ringan 68 m2 dan penutup atap genteng metal 68 m2',
  },
  {
    label: 'Renovasi Kamar',
    projectName: 'Renovasi Kamar 4×5m',
    displayText: 'Buatkan RAB Renovasi Kamar 4×5m',
    prompt:
      'Pasangan bata merah 1:4 seluas 48 m2 dan plesteran 1:4 96 m2 dan acian dinding 96 m2 dan lantai granit 60x60 20 m2 dan plafon gypsum 9mm rangka hollow 20 m2',
  },
]

const FOLLOWUP_CHIPS = [
  { label: '+ MEP', prompt: 'Tambahkan instalasi titik lampu 10 titik dan pasang kloset duduk monoblok 2 unit' },
  { label: 'Bata → Hebel', prompt: 'Ganti bata merah jadi bata ringan hebel 10 cm' },
  { label: 'Pindah IKN', prompt: 'Pindah lokasi harga ke IKN' },
]

function renderFormattedReply(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#0F1115]">
          {part.slice(2, -2)}
        </strong>
      )
    }
    return <span key={idx}>{part}</span>
  })
}

function TraceIcon({ step, status }: { step: AgentTraceStep['step']; status: AgentTraceStep['status'] }) {
  if (status === 'warn') return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
  if (step === 'thinking') return <Cpu className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
  if (step === 'vfs') return <FolderTree className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
  if (step === 'rag') return <Search className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
  if (step === 'guardrail') return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
  return <Calculator className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
}

export function M1Workspace({
  health,
  external3DTrigger,
  onDraftChange,
  onSummaryChange,
  onOpenModule2,
  onOpenModule3,
}: M1WorkspaceProps) {
  const jsonImportRef = useRef<HTMLInputElement | null>(null)
  const chatEndRef = useRef<HTMLDivElement | null>(null)
  const timersRef = useRef<number[]>([])
  const sessionRef = useRef(0)

  const [inputText, setInputText] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [openTraceIds, setOpenTraceIds] = useState<Record<string, boolean>>({})
  const [expandedUserMsgIds, setExpandedUserMsgIds] = useState<Record<string, boolean>>({})
  const [isChatOpen, setIsChatOpen] = useState(true)
  const [thinkingSeconds, setThinkingSeconds] = useState(0)

  const [projectId, setProjectId] = useState<string | null>(null)
  const [projectName, setProjectName] = useState('Proyek Baru')
  const [regionId, setRegionId] = useState('dki_jakarta')
  const [regions, setRegions] = useState<RegionPreset[]>([])
  const [catalog, setCatalog] = useState<AHSPItem[]>([])
  const [savedProjects, setSavedProjects] = useState<SavedProjectRecord[]>([])

  const [overheadPct, setOverheadPct] = useState(10)
  const [ppnPct, setPpnPct] = useState(11)
  const [priceOverrides, setPriceOverrides] = useState<Record<string, number>>({})

  const [rows, setRows] = useState<WorkRow[]>([])
  const [animBatch, setAnimBatch] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [rightTab, setRightTab] = useState<'rab' | 'calc' | 'rag' | 'audit'>('rab')
  const [batchResult, setBatchResult] = useState<BatchCalculationResponse | null>(null)

  // Clean popovers & modals
  const [showSettings, setShowSettings] = useState(false)
  const [showProjectsMenu, setShowProjectsMenu] = useState(false)
  const [showPdfMenu, setShowPdfMenu] = useState(false)
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const [showCatalogModal, setShowCatalogModal] = useState(false)
  const [showBoqModal, setShowBoqModal] = useState(false)
  const [showCompareModal, setShowCompareModal] = useState(false)
  const [showAuditModal, setShowAuditModal] = useState(false)
  const [showHsdImportModal, setShowHsdImportModal] = useState(false)
  const [show3D, setShow3D] = useState(false)
  const [showHouse, setShowHouse] = useState(false)

  // PDF quotation options
  const [pdfCompany, setPdfCompany] = useState('PT Konstruksi Presisi Nusantara')
  const [pdfClient, setPdfClient] = useState('Pemilik Proyek')
  const [pdfValidDays, setPdfValidDays] = useState(14)

  const [isStreaming, setIsStreaming] = useState(false)
  const [isCalculatingBatch, setIsCalculatingBatch] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveToast, setSaveToast] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const clearScheduledTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
  }

  useEffect(() => {
    m1Api.listRegions().then(setRegions).catch(() => {})
    m1Api.listCatalog().then(setCatalog).catch(() => {})
    m1Api.listProjects().then(setSavedProjects).catch(() => {})
    return () => clearScheduledTimers()
  }, [])

  useEffect(() => {
    if (external3DTrigger && external3DTrigger > 0 && rows.length > 0) {
      setShowHouse(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [external3DTrigger])

  useEffect(() => {
    if (isChatOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, isChatOpen])

  useEffect(() => {
    if (!isStreaming) {
      setThinkingSeconds(0)
      return
    }
    const startedAt = Date.now()
    const iv = window.setInterval(() => {
      setThinkingSeconds(Number(((Date.now() - startedAt) / 1000).toFixed(1)))
    }, 100)
    return () => window.clearInterval(iv)
  }, [isStreaming])

  useEffect(() => {
    if (rows.length === 0) {
      setBatchResult(null)
      setIsCalculatingBatch(false)
      return
    }
    let cancelled = false
    setIsCalculatingBatch(true)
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
      .finally(() => {
        if (!cancelled) setIsCalculatingBatch(false)
      })
    return () => {
      cancelled = true
    }
  }, [rows, projectName, regionId, overheadPct, ppnPct, priceOverrides])

  useEffect(() => {
    if (!onSummaryChange) return
    const regionObj = regions.find((r) => r.region_id === regionId)
    onSummaryChange({
      projectName,
      regionName: regionObj ? regionObj.name : 'DKI Jakarta',
      previewRows: rows.map((r, i) => ({
        id: r.id,
        item: r.selectedHit.item,
        volume: r.volume,
        total: batchResult?.results[i] ? formatIDR(batchResult.results[i].total_before_tax) : undefined,
      })),
      grandTotalNumber: batchResult ? Number(batchResult.grand_total) : 0,
    })
  }, [onSummaryChange, projectName, regionId, regions, rows, batchResult])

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

  const closeAllPopovers = () => {
    setShowSettings(false)
    setShowProjectsMenu(false)
    setShowPdfMenu(false)
    setShowMoreMenu(false)
  }

  const sendChat = async (
    rawText: string,
    opts?: {
      suggestedProjectName?: string
      displayText?: string
      mode?: 'auto' | 'replace' | 'append'
    },
  ) => {
    const trimmed = rawText.trim()
    if (!trimmed || isStreaming) return

    const activeSession = sessionRef.current
    const userMsgId = `u-${Date.now()}`
    const botMsgId = `a-${Date.now() + 1}`

    closeAllPopovers()
    setErrorMsg(null)
    setInputText('')
    setIsChatOpen(true)

    if (opts?.suggestedProjectName && rows.length === 0) {
      setProjectName(opts.suggestedProjectName)
    } else if (rows.length === 0 && projectName === 'Proyek Baru') {
      setProjectName(trimmed.slice(0, 40))
    }

    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: 'user',
        text: trimmed,
        displayText: opts?.displayText,
      },
      { id: botMsgId, role: 'assistant', text: '', traces: [], isStreaming: true },
    ])
    setOpenTraceIds((prev) => ({ ...prev, [botMsgId]: true }))
    setIsStreaming(true)

    // Smooth queued trace reveal so steps unfold gradually with visible animations
    const traceQueue: AgentTraceStep[] = []
    let streamDone = false
    let pendingResult: ChatStreamResult | null = null
    let drainTimer: number | null = null

    const finalizeResponse = (res: ChatStreamResult) => {
      if (sessionRef.current !== activeSession) return
      const accepted: WorkRow[] = []
      const rejected: ParsedWorkLine[] = []
      res.lines.forEach((ln: ParsedWorkLine, i: number) => {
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

      setRegionId(res.region_id)
      setProjectId(null)
      setRows(accepted)
      setAnimBatch((b) => b + 1)
      setSelectedId((prevSel) => {
        if (accepted.some((a) => a.id === prevSel)) return prevSel
        return accepted[0]?.id ?? null
      })
      setRightTab('rab')

      setMessages((prev) =>
        prev.map((m) =>
          m.id === botMsgId
            ? {
                ...m,
                text: res.reply,
                traces: res.traces,
                isStreaming: false,
                rejectedLines: rejected,
              }
            : m,
        ),
      )
      setIsStreaming(false)

      const collapseId = window.setTimeout(() => {
        if (sessionRef.current !== activeSession) return
        setOpenTraceIds((prev) => ({ ...prev, [botMsgId]: false }))
      }, 750)
      timersRef.current.push(collapseId)
    }

    const scheduleDrain = () => {
      if (drainTimer !== null) return
      const stepDelay = traceQueue.length > 8 ? 55 : 95
      drainTimer = window.setTimeout(() => {
        drainTimer = null
        if (sessionRef.current !== activeSession) return
        if (traceQueue.length > 0) {
          const nextStep = traceQueue.shift()!
          setMessages((prev) =>
            prev.map((m) =>
              m.id === botMsgId ? { ...m, traces: [...(m.traces ?? []), nextStep] } : m,
            ),
          )
          scheduleDrain()
        } else if (streamDone && pendingResult) {
          finalizeResponse(pendingResult)
        }
      }, stepDelay)
      timersRef.current.push(drainTimer)
    }

    try {
      const res = await m1Api.chatStream(
        {
          message: trimmed,
          region_id: regionId,
          overhead_pct: overheadPct,
          ppn_pct: ppnPct,
          price_overrides: priceOverrides,
          current_items: rows.map((r) => ({
            ahsp_code: r.selectedHit.item.code,
            volume: r.volume,
            query_text: r.queryText,
          })),
          mode: opts?.mode ?? 'auto',
        },
        (step) => {
          if (sessionRef.current !== activeSession) return
          traceQueue.push(step)
          scheduleDrain()
        },
      )

      if (sessionRef.current !== activeSession) return
      pendingResult = res
      streamDone = true
      if (traceQueue.length === 0 && drainTimer === null) {
        const settleId = window.setTimeout(() => finalizeResponse(res), 180)
        timersRef.current.push(settleId)
      }
    } catch (err) {
      if (sessionRef.current !== activeSession) return
      const msg = err instanceof Error ? err.message : 'Gagal memproses estimasi.'
      setErrorMsg(msg)
      setMessages((prev) =>
        prev.map((m) =>
          m.id === botMsgId
            ? { ...m, text: `Maaf, terjadi kendala: ${msg}`, isStreaming: false }
            : m,
        ),
      )
      setIsStreaming(false)
    }
  }

  const handleResetWorkspace = () => {
    sessionRef.current += 1
    clearScheduledTimers()
    setIsStreaming(false)
    setRows([])
    setMessages([])
    setSelectedId(null)
    setProjectId(null)
    setProjectName('Proyek Baru')
    setBatchResult(null)
    setErrorMsg(null)
    setOpenTraceIds({})
    setExpandedUserMsgIds({})
    closeAllPopovers()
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
    setMessages((prev) => [
      ...prev,
      {
        id: `cat-${Date.now()}`,
        role: 'assistant',
        text: `Menambahkan **${item.code} (${item.name})** ke RAB aktif.`,
      },
    ])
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
        prompt: messages.find((m) => m.role === 'user')?.text || projectName,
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
      setSaveToast('Proyek tersimpan')
      window.setTimeout(() => setSaveToast(null), 2600)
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
              retrieval_mode: 'loaded_project',
            },
          },
          alternatives: [],
        }
      })
      .filter((x): x is WorkRow => x !== null)

    setRows(loadedRows)
    setAnimBatch((b) => b + 1)
    setSelectedId(loadedRows[0]?.id ?? null)
    setRightTab('rab')
    setMessages([
      {
        id: `load-${Date.now()}`,
        role: 'assistant',
        text: `Memuat proyek **${proj.project_name}** (${loadedRows.length} item). Ketik revisi jika ingin mengubah atau menambah pekerjaan.`,
      },
    ])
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

  const handleApplyBoqImport = (resp: BoQImportResponse) => {
    const accepted: WorkRow[] = []
    const rejected: ParsedWorkLine[] = []
    resp.lines.forEach((ln, i) => {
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
    setProjectName(resp.filename.replace(/\.(xlsx|xlsm|csv)$/i, ''))
    setRows(accepted)
    setAnimBatch((b) => b + 1)
    setSelectedId(accepted[0]?.id ?? null)
    setRightTab('rab')
    setMessages((prev) => [
      ...prev,
      {
        id: `boq-${Date.now()}`,
        role: 'assistant',
        text: `Mengimpor **${resp.matched_count} item** dari file **${resp.filename}**${
          rejected.length > 0 ? ` (${rejected.length} baris ditolak guardrail)` : ''
        }.`,
        rejectedLines: rejected,
      },
    ])
  }

  const handleApplyScenarioB = (
    nextRegionId: string,
    nextItems: Array<{ ahsp_code: string; volume: number }>,
  ) => {
    setRegionId(nextRegionId)
    setRows((prev) =>
      prev.map((r, idx) => {
        const target = nextItems[idx]
        if (!target) return r
        const found = catalog.find((c) => c.code === target.ahsp_code)
        if (!found) return r
        return {
          ...r,
          volume: target.volume,
          unitWarning: null,
          selectedHit: { ...r.selectedHit, item: found },
        }
      }),
    )
    setAnimBatch((b) => b + 1)
    setSaveToast('Skenario B diterapkan ke RAB aktif')
    window.setTimeout(() => setSaveToast(null), 2600)
  }

  const handleImportJsonProject = async (file: File) => {
    try {
      const imported = await parseProjectJsonFile(file)
      handleLoadProject(imported)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file .ahsp.json')
    }
  }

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

  const handleSwapRowItemFrom3D = (rowId: string, newItem: AHSPItem) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r
        const nextAlts = [
          r.selectedHit,
          ...r.alternatives.filter((a) => a.item.code !== newItem.code),
        ].slice(0, 2)
        return {
          ...r,
          unitWarning: null,
          decision: {
            status: 'verified',
            tier: 'tier1_deterministic_pass',
            model_used: '3d_cost_inspector',
            reason: 'Quick swap material langsung dari Studio 3D (katalog AHSP terverifikasi).',
          },
          selectedHit: {
            item: newItem,
            evidence: {
              ...r.selectedHit.evidence,
              matched_tokens: [newItem.code.toLowerCase()],
              retrieval_mode: '3d_quick_swap',
            },
          },
          alternatives: nextAlts,
        }
      }),
    )
    setSelectedId(rowId)
    setSaveToast(`Material 3D diganti ke ${newItem.code}`)
    window.setTimeout(() => setSaveToast(null), 2400)
  }

  const handleUpdateRowVolumeFrom3D = (rowId: string, volume: number) => {
    if (!Number.isFinite(volume) || volume <= 0) return
    setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, volume } : r)))
  }

  const handleFocusRowFrom3D = (rowId: string) => {
    setSelectedId(rowId)
    setRightTab('calc')
    setShowHouse(false)
  }

  const handleSyncMepToRab = (items: MepSyncItem[]) => {
    if (items.length === 0 || catalog.length === 0) return
    const byCode = new Map(catalog.map((c) => [c.code, c]))
    const now = Date.now()
    let insertedCount = 0
    let updatedCount = 0

    setRows((prev) => {
      const next = [...prev]
      items.forEach((mep, idx) => {
        const catItem = byCode.get(mep.ahsp_code)
        if (!catItem) return
        const existingIdx = next.findIndex((r) => r.selectedHit.item.code === mep.ahsp_code)
        const mepEvidence = {
          rank: 1,
          bm25_score: 1,
          bm25_rank: 1,
          vector_score: 1,
          vector_rank: 1,
          rrf_score: 0.032787,
          exact_code_boost: 0.05,
          matched_tokens: [catItem.code.toLowerCase()],
          retrieval_mode: '3d_mep_sync',
        }
        const mepDecision: MatchDecision = {
          status: 'verified',
          tier: 'tier1_deterministic_pass',
          model_used: '3d_mep_sync',
          reason: 'Disinkronkan langsung dari kalkulasi panjang & titik jalur MEP Studio 3D (Zero LLM Math).',
        }

        if (existingIdx !== -1) {
          updatedCount += 1
          next[existingIdx] = {
            ...next[existingIdx],
            volume: mep.volume,
            unitWarning: null,
            decision: mepDecision,
            selectedHit: {
              item: catItem,
              evidence: mepEvidence,
            },
          }
        } else {
          insertedCount += 1
          next.push({
            id: `${catItem.code}-mep-${now}-${idx}`,
            queryText: mep.label,
            volume: mep.volume,
            unitWarning: null,
            decision: mepDecision,
            selectedHit: {
              item: catItem,
              evidence: mepEvidence,
            },
            alternatives: [],
          })
        }
      })
      return next
    })

    const hasPlumbing = items.some((i) => i.group === 'plumbing')
    const hasElectrical = items.some((i) => i.group === 'elektrikal')
    const scopeLabel =
      hasPlumbing && hasElectrical ? 'Air & Listrik' : hasElectrical ? 'Listrik' : 'Air'

    setMessages((prev) => [
      ...prev,
      {
        id: `mep-sync-${now}`,
        role: 'assistant',
        text: `Menyinkronkan **${items.length} item ${scopeLabel}** dari estimasi 3D ke RAB aktif (${insertedCount} baru, ${updatedCount} diperbarui).`,
      },
    ])
    setSaveToast(`${items.length} item ${scopeLabel} masuk ke RAB`)
    window.setTimeout(() => setSaveToast(null), 2600)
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

  const handleExportPdf = async () => {
    if (rows.length === 0) return
    setIsExportingPdf(true)
    setErrorMsg(null)
    try {
      await m1Api.exportPdf({
        project_name: projectName,
        region_id: regionId,
        items: rows.map((r) => ({
          ahsp_code: r.selectedHit.item.code,
          volume: r.volume,
        })),
        overhead_pct: overheadPct,
        ppn_pct: ppnPct,
        price_overrides: priceOverrides,
        company_name: pdfCompany.trim() || 'PT Konstruksi Presisi Nusantara',
        client_name: pdfClient.trim() || 'Pemilik Proyek',
        valid_days: Math.max(1, pdfValidDays || 14),
        notes: '',
      })
      setShowPdfMenu(false)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunduh PDF Penawaran')
    } finally {
      setIsExportingPdf(false)
    }
  }

  const selectedIndex = rows.findIndex((r) => r.id === selectedId)
  const selectedRow = selectedIndex >= 0 ? rows[selectedIndex] : rows[0] ?? null
  const selectedCalc: CalculationResult | null =
    selectedRow && batchResult
      ? batchResult.results[selectedIndex >= 0 ? selectedIndex : 0] ?? null
      : null

  const overrideCount = Object.keys(priceOverrides).length
  const currentRegion = regions.find((r) => r.region_id === regionId)
  const isEmptyState = rows.length === 0 && messages.length === 0

  const projectsMenuPopover = showProjectsMenu && (
    <div className="absolute left-0 top-10 z-30 w-80 rounded-2xl border border-neutral-200 bg-white p-3.5 shadow-xl sm:left-auto sm:right-0">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-bold text-[#0F1115]">Proyek Tersimpan &amp; JSON</span>
        <button
          type="button"
          onClick={() => setShowProjectsMenu(false)}
          className="text-neutral-400 hover:text-[#0F1115]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mb-2.5 grid grid-cols-2 gap-1.5 border-b border-neutral-100 pb-2.5">
        <button
          type="button"
          disabled={rows.length === 0}
          onClick={() =>
            downloadProjectJson({
              schema_version: '1.0',
              exported_at: new Date().toISOString(),
              project: {
                project_name: projectName,
                region_id: regionId,
                overhead_pct: overheadPct,
                ppn_pct: ppnPct,
                prompt: messages.find((m) => m.role === 'user')?.text || '',
                price_overrides: priceOverrides,
                items: rows.map((r) => ({
                  ahsp_code: r.selectedHit.item.code,
                  volume: r.volume,
                  query_text: r.queryText,
                })),
              },
            })
          }
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-200 px-2 py-1.5 text-[11px] font-semibold text-[#0F1115] hover:bg-neutral-50 disabled:opacity-40"
        >
          <Download className="h-3 w-3 text-[#2563EB]" />
          Simpan .json
        </button>
        <button
          type="button"
          onClick={() => jsonImportRef.current?.click()}
          className="inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-200 px-2 py-1.5 text-[11px] font-semibold text-[#0F1115] hover:bg-neutral-50"
        >
          <Upload className="h-3 w-3 text-[#2563EB]" />
          Muat .json
        </button>
        <input
          ref={jsonImportRef}
          type="file"
          accept=".json,.ahsp.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) handleImportJsonProject(f)
            e.target.value = ''
          }}
        />
      </div>

      {savedProjects.length === 0 ? (
        <p className="py-4 text-center text-xs text-neutral-400">Belum ada proyek tersimpan.</p>
      ) : (
        <div className="max-h-56 space-y-1.5 overflow-y-auto">
          {savedProjects.map((p) => (
            <div
              key={p.project_id}
              className="flex items-center justify-between gap-2 rounded-lg border border-neutral-100 p-2 hover:bg-neutral-50"
            >
              <button
                type="button"
                onClick={() => handleLoadProject(p)}
                className="min-w-0 flex-1 text-left"
              >
                <p className="truncate text-xs font-semibold text-[#0F1115]">{p.project_name}</p>
                <p className="font-mono text-[11px] text-emerald-700">
                  {formatIDR(p.grand_total)} · {p.items.length} item
                </p>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteSavedProject(p.project_id)}
                className="rounded p-1 text-neutral-300 hover:bg-rose-50 hover:text-rose-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )

  const renderChatPanelBody = (isDrawer: boolean) => (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      {/* Side Panel Header */}
      <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <EstimatorAgentBadge size="xs" thinking={isStreaming} />
          <div>
            <p className="text-xs font-bold text-[#0F1115]">Mandor</p>
            <p className="text-[10px] text-neutral-400">
              {isStreaming
                ? `Menganalisa (${thinkingSeconds.toFixed(1)}s)...`
                : 'AI Copilot · Zero LLM Math'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetWorkspace}
            title="Proyek Baru"
            className="inline-flex items-center gap-1 rounded-full border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-600 transition hover:border-[#0F1115] hover:text-[#0F1115]"
          >
            <RotateCcw className="h-3 w-3" />
            Baru
          </button>
          <button
            type="button"
            onClick={() => setIsChatOpen(false)}
            title={isDrawer ? 'Tutup panel' : 'Sembunyikan side panel'}
            className="rounded-full p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-[#0F1115]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Chat Messages */}
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.map((msg) => {
          if (msg.role === 'user') {
            const isExpanded = expandedUserMsgIds[msg.id] ?? false
            const hasLongOriginal =
              Boolean(msg.displayText && msg.displayText !== msg.text) || msg.text.length > 160
            const shownText =
              !isExpanded && msg.displayText
                ? msg.displayText
                : !isExpanded && msg.text.length > 160
                  ? `${msg.text.slice(0, 145)}...`
                  : msg.text

            return (
              <div key={msg.id} className="animate-fade-up flex justify-end">
                <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-[#0F1115] px-3.5 py-2.5 text-xs leading-relaxed text-white">
                  <p>{shownText}</p>
                  {hasLongOriginal && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedUserMsgIds((prev) => ({ ...prev, [msg.id]: !isExpanded }))
                      }
                      className="mt-1.5 text-[10px] font-medium text-neutral-400 underline underline-offset-2 hover:text-white"
                    >
                      {isExpanded ? 'Ringkas' : 'Lihat detail prompt'}
                    </button>
                  )}
                </div>
              </div>
            )
          }

          const traces = msg.traces ?? []
          const isOpen = openTraceIds[msg.id] ?? false

          return (
            <div key={msg.id} className="animate-fade-up flex items-start gap-2.5">
              <EstimatorAgentBadge
                size="xs"
                thinking={msg.isStreaming}
                className="mt-0.5 shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-2">
                {/* Animated Collapsible Thinking & RAG VFS Trace */}
                {(traces.length > 0 || msg.isStreaming) && (
                  <div className="overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50/70">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenTraceIds((prev) => ({ ...prev, [msg.id]: !isOpen }))
                      }
                      className={`flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-semibold text-neutral-700 transition hover:bg-neutral-100/70 ${
                        msg.isStreaming ? 'animate-shimmer' : ''
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {msg.isStreaming ? (
                          <Loader2 className="h-3 w-3 animate-spin text-[#2563EB]" />
                        ) : (
                          <Cpu className="h-3 w-3 text-[#2563EB]" />
                        )}
                        {msg.isStreaming
                          ? `Mandor sedang berpikir · ${thinkingSeconds.toFixed(1)}s`
                          : `Thinking + RAG (${traces.length} langkah)`}
                      </span>
                      {isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 text-neutral-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-neutral-400" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="space-y-2 border-t border-neutral-200/80 bg-white px-3 py-2.5">
                        {traces.map((tr, idx) => (
                          <div
                            key={`${tr.step}-${idx}`}
                            className="animate-trace-in flex items-start gap-2 text-[11px]"
                          >
                            <span className="mt-0.5">
                              <TraceIcon step={tr.step} status={tr.status} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[#0F1115]">{tr.title}</span>
                                {tr.path && (
                                  <span className="truncate rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] text-neutral-500">
                                    {tr.path}
                                  </span>
                                )}
                              </div>
                              <p className="text-neutral-500">{tr.detail}</p>
                            </div>
                          </div>
                        ))}

                        {msg.isStreaming && (
                          <div className="flex items-center gap-2 pt-0.5 text-[11px] text-[#2563EB]">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>Menelusuri koefisien AHSP PUPR...</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Agent Final Reply */}
                {msg.text && (
                  <div className="animate-fade-up rounded-2xl rounded-tl-sm border border-neutral-200/80 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-neutral-700">
                    {renderFormattedReply(msg.text)}
                  </div>
                )}

                {/* Inline Out-of-Domain Guardrail Notice */}
                {msg.rejectedLines && msg.rejectedLines.length > 0 && (
                  <div className="animate-fade-up rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2 text-[11px] text-amber-900">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                      Ditolak Guardrail (tidak dihitung ke RAB):
                    </div>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5">
                      {msg.rejectedLines.map((rl, i) => (
                        <li key={i}>
                          <span className="font-medium">&ldquo;{rl.work_query}&rdquo;</span> —{' '}
                          {rl.decision.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )
        })}
        <div ref={chatEndRef} />
      </div>

      {/* Sticky Bottom Chat Composer */}
      <div className="border-t border-neutral-100 bg-white p-3">
        {rows.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {FOLLOWUP_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={isStreaming}
                onClick={() => sendChat(chip.prompt, { displayText: chip.label })}
                className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-medium text-neutral-600 transition hover:border-[#0F1115] hover:bg-white hover:text-[#0F1115] disabled:opacity-40"
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            sendChat(inputText)
          }}
          className="flex items-end gap-2 rounded-2xl border border-neutral-200 bg-neutral-50/60 p-2 focus-within:border-[#2563EB] focus-within:bg-white"
        >
          <div className="flex shrink-0 items-center gap-1 pb-0.5">
            <button
              type="button"
              title="Import BoQ (.xlsx/.csv)"
              onClick={() => setShowBoqModal(true)}
              className="rounded-lg p-1.5 text-neutral-500 transition hover:bg-neutral-200/70 hover:text-[#0F1115]"
            >
              <Upload className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Tambah dari Katalog AHSP"
              onClick={() => setShowCatalogModal(true)}
              className="rounded-lg p-1.5 text-neutral-500 transition hover:bg-neutral-200/70 hover:text-[#0F1115]"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <textarea
            rows={1}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                sendChat(inputText)
              }
            }}
            placeholder={
              rows.length > 0
                ? 'Revisi: tambah, ganti ke hebel, pindah IKN...'
                : 'Ketik pekerjaan bangunan...'
            }
            className="max-h-24 flex-1 resize-none bg-transparent py-1.5 text-xs text-[#0F1115] placeholder-neutral-400 focus:outline-none"
          />

          <button
            type="submit"
            disabled={!inputText.trim() || isStreaming}
            aria-label="Kirim pesan"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0F1115] text-white transition hover:bg-neutral-800 disabled:opacity-30"
          >
            {isStreaming ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ArrowUp className="h-3.5 w-3.5" />
            )}
          </button>
        </form>
      </div>
    </div>
  )

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errorMsg}
          </span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {saveToast && (
        <div className="animate-fade-up flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">
          <BookmarkCheck className="h-4 w-4 text-emerald-600" />
          <span>{saveToast}</span>
        </div>
      )}

      {/* ============================================================
          EMPTY STATE: Clean Centered Chat-First Entry
         ============================================================ */}
      {isEmptyState ? (
        <div className="animate-fade-up relative flex min-h-[72vh] flex-col items-center justify-center rounded-3xl border border-neutral-200/80 bg-white px-4 py-10">
          {/* Minimal Top-Right Controls */}
          <div className="absolute right-5 top-5 flex items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs text-neutral-700">
              <MapPin className="h-3.5 w-3.5 text-[#2563EB]" />
              <select
                value={regionId}
                onChange={(e) => setRegionId(e.target.value)}
                aria-label="Pilih Wilayah Harga"
                className="bg-transparent text-xs font-medium text-neutral-700 focus:outline-none"
              >
                {regions.length > 0 ? (
                  regions.map((r) => (
                    <option key={r.region_id} value={r.region_id}>
                      {r.name}
                    </option>
                  ))
                ) : (
                  <option value="dki_jakarta">DKI Jakarta</option>
                )}
              </select>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowProjectsMenu((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:border-[#0F1115]"
              >
                <FolderOpen className="h-3.5 w-3.5 text-neutral-500" />
                Proyek ({savedProjects.length})
              </button>
              {projectsMenuPopover}
            </div>
          </div>

          <div className="w-full max-w-2xl text-center">
            <EstimatorAgentBadge size="lg" showLabel label="Mandor" />

            <h1 className="mt-6 text-2xl font-bold tracking-tight text-[#0F1115] sm:text-3xl">
              Mau bangun atau renovasi apa?
            </h1>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                sendChat(inputText)
              }}
              className="mt-6 rounded-2xl border border-neutral-200 bg-white p-3 text-left shadow-lg shadow-black/[0.03] transition focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-blue-100"
            >
              <textarea
                rows={2}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    sendChat(inputText)
                  }
                }}
                placeholder="Contoh: Cor beton K-250 12 m3 dan pasangan bata merah 1:4 80 m2..."
                className="w-full resize-none bg-transparent px-1.5 py-1 text-sm text-[#0F1115] placeholder-neutral-400 focus:outline-none"
              />
              <div className="mt-2 flex items-center justify-between border-t border-neutral-100 pt-2.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowBoqModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 px-3 py-1 text-xs font-medium text-neutral-600 transition hover:border-[#0F1115] hover:text-[#0F1115]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#2563EB]" />
                    Import BoQ
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCatalogModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 px-3 py-1 text-xs font-medium text-neutral-600 transition hover:border-[#0F1115] hover:text-[#0F1115]"
                  >
                    <Plus className="h-3.5 w-3.5 text-neutral-500" />
                    Katalog ({(health?.catalog_items ?? catalog.length) || 66})
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={!inputText.trim() || isStreaming}
                  aria-label="Kirim"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0F1115] text-white transition hover:bg-neutral-800 disabled:opacity-30"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              </div>
            </form>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {STARTER_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() =>
                    sendChat(chip.prompt, {
                      suggestedProjectName: chip.projectName,
                      displayText: chip.displayText,
                      mode: 'replace',
                    })
                  }
                  className="rounded-full border border-neutral-200 bg-neutral-50/70 px-3.5 py-1.5 text-xs font-medium text-neutral-700 transition hover:border-[#0F1115] hover:bg-white hover:text-[#0F1115]"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* ============================================================
           ACTIVE WORKSPACE: Full-Width Clean RAB + Collapsible Side Panel
           ============================================================ */
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          {/* MAIN RAB WORKSPACE (Expands 100% when side panel is closed) */}
          <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white lg:h-[calc(100vh-116px)]">
            {/* Clean 2-Tier Header — ZERO overlap */}
            <div className="flex flex-col justify-between gap-3 border-b border-neutral-100 px-5 py-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  aria-label="Nama Proyek"
                  className="w-full max-w-md truncate rounded-lg border border-transparent px-1.5 py-0.5 text-lg font-bold tracking-tight text-[#0F1115] hover:border-neutral-200 focus:border-[#2563EB] focus:outline-none"
                />
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                  <div className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] text-neutral-700">
                    <MapPin className="h-3 w-3 text-[#2563EB]" />
                    <select
                      value={regionId}
                      onChange={(e) => setRegionId(e.target.value)}
                      aria-label="Wilayah Harga"
                      className="bg-transparent font-medium focus:outline-none"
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

                  {/* OH / PPN Settings Popover */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showSettings
                        closeAllPopovers()
                        setShowSettings(next)
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-600 hover:border-[#0F1115]"
                    >
                      <Settings2 className="h-3 w-3" />
                      OH {overheadPct}% · PPN {ppnPct}%
                    </button>

                    {showSettings && (
                      <div className="absolute left-0 top-9 z-30 w-60 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl">
                        <div className="mb-3 flex items-center justify-between">
                          <span className="text-xs font-bold text-[#0F1115]">Parameter RAB</span>
                          <button
                            type="button"
                            onClick={() => setShowSettings(false)}
                            className="text-neutral-400 hover:text-[#0F1115]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <label className="text-neutral-500">Overhead (%)</label>
                            <input
                              type="number"
                              min={0}
                              max={50}
                              step={0.5}
                              value={overheadPct}
                              onChange={(e) => setOverheadPct(Math.max(0, Number(e.target.value) || 0))}
                              className="mt-1 w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-neutral-500">PPN (%)</label>
                            <input
                              type="number"
                              min={0}
                              max={25}
                              step={0.5}
                              value={ppnPct}
                              onChange={(e) => setPpnPct(Math.max(0, Number(e.target.value) || 0))}
                              className="mt-1 w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setShowSettings(false)
                            setShowHsdImportModal(true)
                          }}
                          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-100"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          Import Harga Toko (HSD)
                        </button>
                        {overrideCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setPriceOverrides({})}
                            className="mt-2 w-full rounded-lg border border-neutral-200 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
                          >
                            Reset {overrideCount} Harga Custom
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Saved Projects Popover */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showProjectsMenu
                        closeAllPopovers()
                        setShowProjectsMenu(next)
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-600 hover:border-[#0F1115]"
                    >
                      <FolderOpen className="h-3 w-3" />
                      Proyek ({savedProjects.length})
                    </button>
                    {projectsMenuPopover}
                  </div>
                </div>
              </div>

              {/* Right Action Toolbar (Non-overlapping, concise) */}
              <div className="relative flex shrink-0 flex-wrap items-center gap-2">
                {rows.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowAuditModal(true)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F1115] transition hover:border-[#0F1115]"
                      title="Audit Kelengkapan & Kewajaran RAB"
                      aria-label="Audit Kelengkapan dan Kewajaran RAB"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span className="hidden xl:inline">Audit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowCompareModal(true)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F1115] transition hover:border-[#0F1115]"
                    >
                      <GitCompare className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span className="hidden xl:inline">Bandingkan</span>
                    </button>

                    {/* PDF Export Popover */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          const next = !showPdfMenu
                          closeAllPopovers()
                          setShowPdfMenu(next)
                        }}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F1115] transition hover:border-[#0F1115]"
                      >
                        <FileText className="h-3.5 w-3.5 text-[#2563EB]" />
                        PDF
                      </button>

                      {showPdfMenu && (
                        <div className="absolute right-0 top-10 z-30 w-72 rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl">
                          <div className="mb-2.5 flex items-center justify-between">
                            <span className="text-xs font-bold text-[#0F1115]">
                              Export PDF Penawaran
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
                              <label className="text-neutral-500">Nama Perusahaan</label>
                              <input
                                type="text"
                                value={pdfCompany}
                                onChange={(e) => setPdfCompany(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-neutral-200 px-2.5 py-1.5"
                              />
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <div className="col-span-2">
                                <label className="text-neutral-500">Kepada Klien</label>
                                <input
                                  type="text"
                                  value={pdfClient}
                                  onChange={(e) => setPdfClient(e.target.value)}
                                  className="mt-1 w-full rounded-lg border border-neutral-200 px-2.5 py-1.5"
                                />
                              </div>
                              <div>
                                <label className="text-neutral-500">Valid (hr)</label>
                                <input
                                  type="number"
                                  min={1}
                                  max={365}
                                  value={pdfValidDays}
                                  onChange={(e) => setPdfValidDays(Number(e.target.value) || 14)}
                                  className="mt-1 w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                                />
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={isExportingPdf}
                              onClick={handleExportPdf}
                              className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F1115] px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
                            >
                              {isExportingPdf ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <FileText className="h-3.5 w-3.5" />
                              )}
                              Unduh PDF Penawaran
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={handleExportExcel}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#0F1115] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-40"
                    >
                      {isExporting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                      )}
                      Excel
                    </button>
                  </>
                )}

                {/* Overflow More Menu */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showMoreMenu
                      closeAllPopovers()
                      setShowMoreMenu(next)
                    }}
                    title="Aksi lainnya"
                    aria-label="Aksi lainnya"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 transition hover:border-[#0F1115] hover:text-[#0F1115]"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>

                  {showMoreMenu && (
                    <div className="absolute right-0 top-10 z-30 w-52 rounded-2xl border border-neutral-200 bg-white p-1.5 text-xs shadow-xl">
                      {rows.length > 0 && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => {
                            setShowMoreMenu(false)
                            handleSaveProject()
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-medium text-[#0F1115] hover:bg-neutral-50"
                        >
                          <Save className="h-3.5 w-3.5 text-[#2563EB]" />
                          Simpan Proyek
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false)
                          setShowBoqModal(true)
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-medium text-[#0F1115] hover:bg-neutral-50"
                      >
                        <Upload className="h-3.5 w-3.5 text-[#2563EB]" />
                        Import BoQ (.xlsx/.csv)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false)
                          setShowCatalogModal(true)
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-medium text-[#0F1115] hover:bg-neutral-50"
                      >
                        <Plus className="h-3.5 w-3.5 text-[#2563EB]" />
                        Tambah dari Katalog
                      </button>
                      {rows.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreMenu(false)
                              setShowHouse(true)
                            }}
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-medium text-[#0F1115] hover:bg-neutral-50"
                          >
                            <Home className="h-3.5 w-3.5 text-[#2563EB]" />
                            Preview 3D Rumah
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreMenu(false)
                              setShow3D(true)
                            }}
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-medium text-[#0F1115] hover:bg-neutral-50"
                          >
                            <Box3dIcon className="h-3.5 w-3.5 text-[#2563EB]" />
                            Preview 3D Item
                          </button>
                        </>
                      )}
                      <div className="my-1 border-t border-neutral-100" />
                      <button
                        type="button"
                        onClick={handleResetWorkspace}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-medium text-neutral-500 hover:bg-neutral-50 hover:text-[#0F1115]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Mulai Proyek Baru
                      </button>
                    </div>
                  )}
                </div>

                {/* Responsive Toggle Side Panel Button */}
                <button
                  type="button"
                  onClick={() => setIsChatOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    isChatOpen
                      ? 'border-[#0F1115] bg-[#0F1115] text-white'
                      : 'border-neutral-200 bg-white text-[#0F1115] hover:border-[#0F1115]'
                  }`}
                >
                  <EstimatorAgentBadge size="xs" thinking={isStreaming} className="-my-1 -ml-1" />
                  <span>Mandor</span>
                  {isChatOpen ? (
                    <PanelRightClose className="h-3.5 w-3.5 opacity-75" />
                  ) : (
                    <PanelRightOpen className="h-3.5 w-3.5 opacity-75" />
                  )}
                </button>
              </div>
            </div>

            {/* Minimal Tab Strip + Live Total */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 px-5">
              <div className="flex items-center gap-5 text-xs font-semibold">
                {[
                  { id: 'rab', label: `Daftar RAB (${rows.length})` },
                  { id: 'calc', label: 'Analisa Koefisien' },
                  { id: 'rag', label: 'Bukti RAG' },
                  { id: 'audit', label: 'Audit' },
                ].map((t) => {
                  const active = rightTab === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={t.id !== 'rab' && !selectedRow}
                      onClick={() => setRightTab(t.id as 'rab' | 'calc' | 'rag' | 'audit')}
                      className={`border-b-2 py-2.5 transition disabled:opacity-35 ${
                        active
                          ? 'border-[#2563EB] text-[#0F1115]'
                          : 'border-transparent text-neutral-400 hover:text-[#0F1115]'
                      }`}
                    >
                      {t.label}
                    </button>
                  )
                })}
              </div>

              {batchResult && (
                <div className="flex items-baseline gap-2 py-2 text-xs">
                  <span className="text-neutral-400">Grand Total</span>
                  <span className="tabular-nums font-mono text-sm font-bold text-[#0F1115]">
                    {formatIDR(batchResult.grand_total)}
                  </span>
                </div>
              )}
            </div>

            {/* Shimmer Bar During Active Streaming */}
            {isStreaming && rows.length > 0 && (
              <div className="animate-shimmer h-1 w-full shrink-0" />
            )}

            {/* Main Body: Loading Skeleton OR Clean RAB Table OR Inspector */}
            {isStreaming && rows.length === 0 ? (
              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                {Array.from({ length: 6 }, (_, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-4 rounded-xl border border-neutral-100 p-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <div className="animate-shimmer h-9 w-9 rounded-xl" />
                      <div className="space-y-2">
                        <div className="animate-shimmer h-3 w-24 rounded-md" />
                        <div className="animate-shimmer h-3.5 w-64 rounded-md" />
                      </div>
                    </div>
                    <div className="animate-shimmer h-4 w-28 rounded-md" />
                  </div>
                ))}
              </div>
            ) : rows.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <p className="text-sm font-semibold text-[#0F1115]">Belum ada item pekerjaan</p>
                <p className="mt-1 text-xs text-neutral-400">
                  Kirim permintaan lewat panel Mandor atau tambah item dari katalog.
                </p>
              </div>
            ) : rightTab === 'rab' ? (
              <>
                <div
                  className={`flex-1 divide-y divide-neutral-100 overflow-y-auto transition-opacity duration-200 ${
                    isStreaming ? 'opacity-50' : 'opacity-100'
                  }`}
                >
                  {rows.map((row, idx) => {
                    const calc = batchResult?.results[idx]
                    const isSelected = selectedRow?.id === row.id
                    const style = getCategoryStyle(row.selectedHit.item.category)
                    const CatIcon = style.icon

                    return (
                      <div
                        key={`${animBatch}-${row.id}`}
                        onClick={() => setSelectedId(row.id)}
                        style={{
                          animationDelay: `${Math.min(idx * 35, 320)}ms`,
                          animationFillMode: 'both',
                        }}
                        className={`animate-fade-up flex cursor-pointer items-center gap-3 px-5 py-3.5 transition ${
                          isSelected ? 'bg-blue-50/40' : 'hover:bg-neutral-50/80'
                        }`}
                      >
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${style.bg} ${style.text}`}
                        >
                          <CatIcon className="h-4 w-4" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] font-semibold text-[#2563EB]">
                              {row.selectedHit.item.code}
                            </span>
                            <span className="text-[11px] text-neutral-400">{style.shortLabel}</span>
                            {row.selectedHit.evidence.retrieval_mode === '3d_mep_sync' && (
                              <span className="rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                                3D MEP
                              </span>
                            )}
                            {row.unitWarning && (
                              <span
                                title={row.unitWarning}
                                className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                              >
                                Cek satuan
                              </span>
                            )}
                            {row.decision?.status === 'needs_review' && (
                              <span
                                title={row.decision.reason}
                                className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                              >
                                Review
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              setSelectedId(row.id)
                              setRightTab('calc')
                            }}
                            className="mt-0.5 line-clamp-1 text-left text-xs font-medium text-[#0F1115] hover:text-[#2563EB]"
                          >
                            {row.selectedHit.item.name}
                          </button>
                        </div>

                        <div
                          className="inline-flex shrink-0 items-center gap-1.5"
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
                            className="w-16 rounded-lg border border-neutral-200 bg-white px-2 py-1 text-right font-mono text-xs font-medium text-[#0F1115] focus:border-[#2563EB] focus:outline-none"
                          />
                          <span className="w-8 font-mono text-[11px] text-neutral-400">
                            {row.selectedHit.item.unit}
                          </span>
                        </div>

                        <div className="w-32 shrink-0 text-right tabular-nums font-mono text-xs font-semibold text-[#0F1115]">
                          {calc ? formatIDR(calc.total_before_tax) : '—'}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setRows((prev) => prev.filter((r) => r.id !== row.id))
                          }}
                          className="rounded p-1 text-neutral-300 transition hover:bg-rose-50 hover:text-rose-500"
                          title="Hapus item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )
                  })}
                </div>

                {/* Clean Summary & Handoff Footer */}
                {batchResult && (
                  <div className="border-t border-neutral-100 bg-neutral-50/70 px-5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex flex-wrap items-center gap-4 text-neutral-500">
                        <span>
                          Subtotal{' '}
                          <strong className="font-mono text-[#0F1115]">
                            {formatIDR(batchResult.total_before_tax)}
                          </strong>
                        </span>
                        <span>
                          PPN ({batchResult.ppn_pct}%){' '}
                          <strong className="font-mono text-[#0F1115]">
                            {formatIDR(batchResult.total_ppn)}
                          </strong>
                        </span>
                        <span className="hidden text-neutral-400 sm:inline">
                          {currentRegion ? currentRegion.name.split('/')[0].trim() : 'DKI Jakarta'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {onOpenModule2 && (
                          <button
                            type="button"
                            onClick={onOpenModule2}
                            className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#0F1115] transition hover:border-[#0F1115]"
                          >
                            <Package className="h-3 w-3 text-[#2563EB]" />
                            RAP &amp; Belanja
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        )}
                        {onOpenModule3 && (
                          <button
                            type="button"
                            onClick={onOpenModule3}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#2563EB] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-blue-700"
                          >
                            <CalendarRange className="h-3 w-3" />
                            Kurva-S
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex-1 overflow-y-auto p-5">
                {selectedRow && selectedCalc && (
                  <>
                    <div className="mb-4 border-b border-neutral-100 pb-3">
                      <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#2563EB]">
                        {selectedRow.selectedHit.item.code}
                      </span>
                      <h2 className="mt-1.5 text-sm font-bold text-[#0F1115]">
                        {selectedRow.selectedHit.item.name}
                      </h2>
                    </div>

                    {rightTab === 'calc' && (
                      <CalculatorCard
                        result={selectedCalc}
                        onOverridePrice={handleOverridePrice}
                      />
                    )}
                    {rightTab === 'rag' && (
                      <RetrievalCard
                        queryText={selectedRow.queryText}
                        selectedHit={selectedRow.selectedHit}
                        alternatives={selectedRow.alternatives}
                        decision={selectedRow.decision}
                        health={health}
                        onSelectAlternative={handleSelectAlternative}
                      />
                    )}
                    {rightTab === 'audit' && (
                      <AuditTraceView
                        result={selectedCalc}
                        retrievalEvidence={selectedRow.selectedHit.evidence}
                      />
                    )}
                  </>
                )}
              </div>
            )}
          </section>

          {/* COLLAPSIBLE SIDE PANEL: Desktop Inline Side Panel (lg+) */}
          {isChatOpen && (
            <aside className="animate-fade-up hidden w-[380px] shrink-0 overflow-hidden rounded-2xl border border-neutral-200 bg-white lg:block lg:h-[calc(100vh-116px)] xl:w-[410px]">
              {renderChatPanelBody(false)}
            </aside>
          )}

          {/* COLLAPSIBLE SIDE PANEL: Responsive Mobile/Tablet Slide-Over Drawer (< lg) */}
          {isChatOpen && (
            <div className="fixed inset-0 z-40 lg:hidden">
              <div
                onClick={() => setIsChatOpen(false)}
                className="fixed inset-0 bg-black/25 backdrop-blur-xs"
              />
              <aside className="animate-drawer-in fixed inset-y-0 right-0 z-50 w-full max-w-[390px] border-l border-neutral-200 bg-white shadow-2xl">
                {renderChatPanelBody(true)}
              </aside>
            </div>
          )}
        </div>
      )}

      {show3D && rows.length > 0 && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 text-sm text-white">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Memuat 3D...
            </div>
          }
        >
          <Preview3DModal
            rows={rows.map((r, i) => ({
              id: r.id,
              item: r.selectedHit.item,
              volume: r.volume,
              total: batchResult?.results[i]
                ? formatIDR(batchResult.results[i].total_before_tax)
                : undefined,
            }))}
            initialId={selectedRow?.id ?? null}
            onClose={() => setShow3D(false)}
          />
        </Suspense>
      )}

      {showHouse && rows.length > 0 && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 text-sm text-white">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Memuat hasil jadi...
            </div>
          }
        >
          <HousePreviewModal
            rows={rows.map((r, i) => {
              const calc = batchResult?.results[i]
              return {
                id: r.id,
                item: r.selectedHit.item,
                volume: r.volume,
                total: calc ? formatIDR(calc.total_before_tax) : undefined,
                totalNumber: calc ? Number(calc.total_before_tax) : undefined,
                unitPrice: calc ? formatIDR(calc.unit_price_hsp) : undefined,
                unitPriceNumber: calc ? Number(calc.unit_price_hsp) : undefined,
              }
            })}
            catalog={catalog}
            grandTotal={batchResult ? formatIDR(batchResult.grand_total) : undefined}
            grandTotalNumber={batchResult ? Number(batchResult.grand_total) : 0}
            isRecalculating={isCalculatingBatch}
            onSwapRowItem={handleSwapRowItemFrom3D}
            onUpdateRowVolume={handleUpdateRowVolumeFrom3D}
            onFocusRowInRab={handleFocusRowFrom3D}
            onSyncMepToRab={handleSyncMepToRab}
            onClose={() => setShowHouse(false)}
          />
        </Suspense>
      )}

      {showCatalogModal && (
        <CatalogModal
          catalog={catalog}
          onSelect={addCatalogItem}
          onClose={() => setShowCatalogModal(false)}
        />
      )}

      {showBoqModal && (
        <BoQImportModal
          regionId={regionId}
          overheadPct={overheadPct}
          ppnPct={ppnPct}
          priceOverrides={priceOverrides}
          onApplyImport={handleApplyBoqImport}
          onClose={() => setShowBoqModal(false)}
        />
      )}

      {showCompareModal && rows.length > 0 && (
        <ScenarioCompareModal
          projectName={projectName}
          regionId={regionId}
          regions={regions}
          catalog={catalog}
          overheadPct={overheadPct}
          ppnPct={ppnPct}
          priceOverrides={priceOverrides}
          currentItems={rows.map((r) => ({
            ahsp_code: r.selectedHit.item.code,
            volume: r.volume,
            name: r.selectedHit.item.name,
          }))}
          onApplyScenarioB={handleApplyScenarioB}
          onClose={() => setShowCompareModal(false)}
        />
      )}

      {showAuditModal && rows.length > 0 && (
        <RabAuditModal
          projectName={projectName}
          regionId={regionId}
          overheadPct={overheadPct}
          ppnPct={ppnPct}
          priceOverrides={priceOverrides}
          items={rows.map((r) => ({
            ahsp_code: r.selectedHit.item.code,
            volume: r.volume,
          }))}
          onAddRecommendedItem={(code, volume) => {
            const found = catalog.find((c) => c.code.toUpperCase() === code.toUpperCase())
            if (!found) return
            const syntheticHit: AHSPSearchHit = {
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
                retrieval_mode: 'rab_audit_recommendation',
              },
            }
            const newRow: WorkRow = {
              id: `${found.code}-${Date.now()}`,
              queryText: found.name,
              volume: Math.max(0.01, volume),
              unitWarning: null,
              selectedHit: syntheticHit,
              alternatives: [],
            }
            setRows((prev) => [...prev, newRow])
            setSelectedId(newRow.id)
            setSaveToast(`Ditambahkan dari Audit: ${found.code}`)
            window.setTimeout(() => setSaveToast(null), 3000)
          }}
          onClose={() => setShowAuditModal(false)}
        />
      )}

      {showHsdImportModal && (
        <HsdImportModal
          onApplyOverrides={(overrides, matchedCount) => {
            setPriceOverrides((prev) => ({ ...prev, ...overrides }))
            setSaveToast(`Menerapkan ${matchedCount} harga toko lokal (HSD)`)
            window.setTimeout(() => setSaveToast(null), 3500)
          }}
          onClose={() => setShowHsdImportModal(false)}
        />
      )}
    </div>
  )
}
