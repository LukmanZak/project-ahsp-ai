export type ResourceType = 'tenaga' | 'bahan' | 'peralatan'

export interface HealthResponse {
  status: string
  module: string
  version: string
  catalog_items: number
  hsd_resources: number
  retrieval_mode: string
  llm_live_gemini: boolean
  chat_model?: string
  embed_model?: string
  decision_model?: string
  ahsp_source: string
  hsd_region: string
  eval_benchmark?: {
    queries: number
    recall_at_1: number
    recall_at_3: number
    mrr: number
  }
}

export interface RegionPreset {
  region_id: string
  name: string
  ikk_multiplier: string
  notes: string
}

export interface HSDResource {
  resource_id: string
  type: ResourceType
  name: string
  unit: string
  unit_price: string
}

export interface AHSPComponent {
  type: ResourceType
  resource_id: string
  name: string
  unit: string
  coefficient: string
}

export interface AHSPItem {
  code: string
  category: string
  name: string
  unit: string
  regulation_ref: string
  aliases: string[]
  components: AHSPComponent[]
}

export interface RetrievalEvidence {
  rank: number
  bm25_score: number
  bm25_raw_score?: number
  bm25_rank: number
  vector_score: number
  vector_rank: number
  rrf_score: number
  exact_code_boost: number
  token_coverage?: number
  matched_tokens: string[]
  retrieval_mode: string
}

export interface MatchDecision {
  status: 'verified' | 'needs_review' | 'rejected'
  tier:
    | 'tier1_deterministic_pass'
    | 'tier1_deterministic_reject'
    | 'tier2_llm_verifier'
    | 'tier2_offline_hitl'
  model_used: string
  reason: string
}

export interface AHSPSearchHit {
  item: AHSPItem
  evidence: RetrievalEvidence
}

export interface SearchResponse {
  query: string
  retrieval_mode: string
  total_catalog_items: number
  hits: AHSPSearchHit[]
}

export interface CalculationLineItem {
  type: ResourceType
  resource_id: string
  name: string
  unit: string
  coefficient: string
  unit_price: string
  is_overridden: boolean
  subtotal: string
  formula_str: string
}

export interface EngineMetadata {
  deterministic: boolean
  llm_math_used: boolean
  arithmetic_precision: string
  formula_version: string
}

export interface CalculationResult {
  ahsp_code: string
  ahsp_name: string
  category: string
  unit: string
  regulation_ref: string
  region_id: string
  region_name: string
  ikk_multiplier: string
  volume: string
  overhead_pct: string
  ppn_pct: string
  tenaga_items: CalculationLineItem[]
  bahan_items: CalculationLineItem[]
  peralatan_items: CalculationLineItem[]
  subtotal_tenaga: string
  subtotal_bahan: string
  subtotal_peralatan: string
  direct_cost: string
  overhead_profit_amount: string
  unit_price_hsp: string
  total_before_tax: string
  ppn_amount: string
  grand_total: string
  formula_audit_log: string[]
  engine_metadata: EngineMetadata
}

export interface ParsedWorkLine {
  work_query: string
  volume: string
  detected_unit: string | null
  unit_warning: string | null
  decision: MatchDecision
  selected_hit: AHSPSearchHit | null
  alternative_hits: AHSPSearchHit[]
  calculation: CalculationResult | null
}

export interface NaturalLanguageEstimateResponse {
  prompt: string
  region_id: string
  region_name: string
  parser_mode: string
  retrieval_mode: string
  lines: ParsedWorkLine[]
  total_before_tax: string
  total_ppn: string
  grand_total: string
  architecture_guarantee: string
  engine_metadata: EngineMetadata
}

export interface BatchCalculationResponse {
  project_name: string
  region_id: string
  region_name: string
  ikk_multiplier: string
  overhead_pct: string
  ppn_pct: string
  results: CalculationResult[]
  total_before_tax: string
  total_ppn: string
  grand_total: string
  engine_metadata: EngineMetadata
}

export interface SavedProjectRecord {
  project_id: string
  project_name: string
  region_id: string
  overhead_pct: string
  ppn_pct: string
  prompt: string
  items: Array<{ ahsp_code: string; volume: string; query_text: string }>
  price_overrides: Record<string, string>
  grand_total: string
  created_at: string
  updated_at: string
}

export interface BoQImportResponse extends NaturalLanguageEstimateResponse {
  filename: string
  rows_read: number
  matched_count: number
  rejected_count: number
}

export interface ScenarioInput {
  label: string
  project_name: string
  region_id: string
  items: Array<{ ahsp_code: string; volume: number }>
  overhead_pct: number
  ppn_pct: number
  price_overrides: Record<string, number>
}

export interface CategoryDiff {
  category: string
  cost_a: string
  cost_b: string
  delta: string
  delta_pct: string
}

export interface ScenarioCompareResponse {
  label_a: string
  label_b: string
  batch_a: BatchCalculationResponse
  batch_b: BatchCalculationResponse
  delta_before_tax: string
  delta_grand_total: string
  delta_pct: string
  cheaper_scenario: string
  category_diffs: CategoryDiff[]
  engine_metadata: EngineMetadata
}

export interface AgentTraceStep {
  step: 'thinking' | 'vfs' | 'rag' | 'guardrail' | 'calc'
  title: string
  detail: string
  path?: string | null
  status: 'done' | 'warn'
  ms: number
}

export interface ChatStreamResult {
  action: 'replace' | 'append' | 'swap' | 'region' | 'remove'
  reply: string
  region_id: string
  region_name: string
  parser_mode: string
  retrieval_mode: string
  lines: ParsedWorkLine[]
  total_before_tax: string
  total_ppn: string
  grand_total: string
  traces: AgentTraceStep[]
  engine_metadata: EngineMetadata
}

const BASE = '/api/v1/m1'

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) {
    const errText = await res.text()
    throw new Error(errText || `HTTP ${res.status}`)
  }
  return res.json() as Promise<T>
}

export const m1Api = {
  health: () => requestJson<HealthResponse>(`${BASE}/health`),
  listRegions: () => requestJson<RegionPreset[]>(`${BASE}/regions`),
  listCatalog: () => requestJson<AHSPItem[]>(`${BASE}/catalog`),
  listHsd: () => requestJson<HSDResource[]>(`${BASE}/hsd`),
  search: (query: string, top_k = 10, category?: string) =>
    requestJson<SearchResponse>(`${BASE}/search`, {
      method: 'POST',
      body: JSON.stringify({ query, top_k, category: category || null }),
    }),
  calculateBatch: (payload: {
    project_name: string
    region_id: string
    items: Array<{ ahsp_code: string; volume: number }>
    overhead_pct: number
    ppn_pct: number
    price_overrides: Record<string, number>
  }) =>
    requestJson<BatchCalculationResponse>(`${BASE}/calculate-batch`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  estimateNL: (payload: {
    prompt: string
    region_id: string
    top_k?: number
    overhead_pct: number
    ppn_pct: number
    price_overrides: Record<string, number>
  }) =>
    requestJson<NaturalLanguageEstimateResponse>(`${BASE}/estimate-nl`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  exportXlsx: async (payload: {
    project_name: string
    region_id: string
    items: Array<{ ahsp_code: string; volume: number }>
    overhead_pct: number
    ppn_pct: number
    price_overrides: Record<string, number>
  }): Promise<void> => {
    const res = await fetch(`${BASE}/export-xlsx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      throw new Error(`Gagal export Excel (HTTP ${res.status})`)
    }
    const blob = await res.blob()
    const disposition = res.headers.get('Content-Disposition') || ''
    const match = disposition.match(/filename="?([^"]+)"?/)
    const filename = match ? match[1] : 'RAB_AHSP_Deterministic.xlsx'

    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.URL.revokeObjectURL(url)
  },
  exportPdf: async (payload: {
    project_name: string
    region_id: string
    items: Array<{ ahsp_code: string; volume: number }>
    overhead_pct: number
    ppn_pct: number
    price_overrides: Record<string, number>
    company_name: string
    client_name: string
    valid_days: number
    notes: string
  }): Promise<void> => {
    const res = await fetch(`${BASE}/export-pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      throw new Error(`Gagal export PDF Penawaran (HTTP ${res.status})`)
    }
    const blob = await res.blob()
    const disposition = res.headers.get('Content-Disposition') || ''
    const match = disposition.match(/filename="?([^"]+)"?/)
    const filename = match ? match[1] : 'Penawaran_RAB_AHSP.pdf'

    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.URL.revokeObjectURL(url)
  },
  downloadBoqTemplate: async (): Promise<void> => {
    const res = await fetch(`${BASE}/boq-template-xlsx`)
    if (!res.ok) {
      throw new Error(`Gagal mengunduh template BoQ (HTTP ${res.status})`)
    }
    const blob = await res.blob()
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'Template_BoQ_AHSP.xlsx'
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.URL.revokeObjectURL(url)
  },
  importBoq: (payload: {
    filename: string
    content_base64: string
    region_id: string
    overhead_pct: number
    ppn_pct: number
    price_overrides: Record<string, number>
  }) =>
    requestJson<BoQImportResponse>(`${BASE}/import-boq`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  compareScenarios: (payload: { scenario_a: ScenarioInput; scenario_b: ScenarioInput }) =>
    requestJson<ScenarioCompareResponse>(`${BASE}/compare-scenarios`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  chatStream: async (
    payload: {
      message: string
      region_id: string
      overhead_pct: number
      ppn_pct: number
      price_overrides: Record<string, number>
      current_items: Array<{ ahsp_code: string; volume: number; query_text: string }>
      mode?: 'auto' | 'replace' | 'append'
    },
    onTrace?: (step: AgentTraceStep) => void,
  ): Promise<ChatStreamResult> => {
    const res = await fetch(`${BASE}/chat-stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => '')
      throw new Error(errText || `Gagal memproses chat stream (HTTP ${res.status})`)
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''
    let finalResult: ChatStreamResult | null = null

    const dispatchBlock = (block: string) => {
      const trimmed = block.trim()
      if (!trimmed) return
      let eventName = 'message'
      const dataLines: string[] = []
      for (const line of trimmed.split(/\r?\n/)) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim()
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim())
        }
      }
      if (dataLines.length === 0) return
      const parsed = JSON.parse(dataLines.join('\n'))
      if (eventName === 'trace' && onTrace) {
        onTrace(parsed as AgentTraceStep)
      } else if (eventName === 'result') {
        finalResult = parsed as ChatStreamResult
      }
    }

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const blocks = buffer.split(/\r?\n\r?\n/)
      buffer = blocks.pop() ?? ''
      for (const blk of blocks) {
        dispatchBlock(blk)
      }
    }
    if (buffer.trim()) {
      dispatchBlock(buffer)
    }
    if (!finalResult) {
      throw new Error('Stream selesai tanpa hasil perhitungan.')
    }
    return finalResult
  },
  listProjects: async (): Promise<SavedProjectRecord[]> => {
    let remote: SavedProjectRecord[] = []
    try {
      remote = await requestJson<SavedProjectRecord[]>(`${BASE}/projects`)
    } catch {
      remote = []
    }
    const local = readLocalProjects()
    const merged = new Map<string, SavedProjectRecord>()
    for (const p of local) merged.set(p.project_id, p)
    for (const p of remote) merged.set(p.project_id, p)
    const list = Array.from(merged.values()).sort((a, b) =>
      b.updated_at.localeCompare(a.updated_at),
    )
    writeLocalProjects(list)
    return list
  },
  saveProject: async (payload: {
    project_id?: string | null
    project_name: string
    region_id: string
    overhead_pct: number
    ppn_pct: number
    prompt: string
    items: Array<{ ahsp_code: string; volume: number; query_text: string }>
    price_overrides: Record<string, number>
  }): Promise<SavedProjectRecord> => {
    const saved = await requestJson<SavedProjectRecord>(`${BASE}/projects`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    const next = [
      saved,
      ...readLocalProjects().filter((p) => p.project_id !== saved.project_id),
    ]
    writeLocalProjects(next)
    return saved
  },
  deleteProject: async (projectId: string): Promise<{ deleted: boolean }> => {
    writeLocalProjects(readLocalProjects().filter((p) => p.project_id !== projectId))
    try {
      return await requestJson<{ deleted: boolean }>(`${BASE}/projects/${projectId}`, {
        method: 'DELETE',
      })
    } catch {
      return { deleted: true }
    }
  },
  auditRab: (payload: {
    project_name: string
    region_id: string
    items: Array<{ ahsp_code: string; volume: number }>
    overhead_pct: number
    ppn_pct: number
    price_overrides: Record<string, number>
  }) =>
    requestJson<RABAuditResponse>(`${BASE}/audit-rab`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  downloadHsdTemplate: async (): Promise<void> => {
    const res = await fetch(`${BASE}/hsd-template-xlsx`)
    if (!res.ok) {
      throw new Error(`Gagal mengunduh template HSD (HTTP ${res.status})`)
    }
    const blob = await res.blob()
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'Template_HSD_Toko_AHSP.xlsx'
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.URL.revokeObjectURL(url)
  },
  importHsd: (payload: { filename: string; content_base64: string }) =>
    requestJson<HSDImportResponse>(`${BASE}/import-hsd`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
}

export interface RABAuditFinding {
  finding_id: string
  severity: 'critical' | 'warning' | 'info'
  category: string
  title: string
  description: string
  recommended_ahsp_code: string | null
  recommended_ahsp_name: string | null
  recommended_volume: string | null
  recommendation_reason: string
}

export interface RABAuditResponse {
  project_name: string
  total_items_checked: number
  score: number
  grade: string
  critical_count: number
  warning_count: number
  info_count: number
  summary: string
  findings: RABAuditFinding[]
  engine_metadata: EngineMetadata
}

export interface HSDImportLine {
  resource_id: string
  resource_type: string
  name: string
  unit: string
  baseline_price: string
  local_price: string
  delta_amount: string
  delta_pct: string
}

export interface HSDImportResponse {
  filename: string
  rows_read: number
  matched_count: number
  skipped_count: number
  unmatched_rows: string[]
  matched_lines: HSDImportLine[]
  price_overrides: Record<string, string>
  engine_metadata: EngineMetadata
}

const STORAGE_KEY = 'ahsp_saved_projects_v1'

function readLocalProjects(): SavedProjectRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as SavedProjectRecord[]) : []
  } catch {
    return []
  }
}

function writeLocalProjects(projects: SavedProjectRecord[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(projects.slice(0, 30)))
  } catch {
    // ignore storage quota/privacy errors
  }
}
