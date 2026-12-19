import type { EngineMetadata } from './m1Client'
import type { StageOverride, TerminMilestone } from './m3Client'

export type OpnamePreset = 'on_track' | 'delayed_overbudget' | 'ahead_efficient'

export interface ItemProgressEntry {
  ahsp_code: string
  prev_pct: number
  actual_pct: number
  actual_cost_override?: number | null
  field_note?: string
  photo_label?: string
}

export interface OpnameAnalysisRequest {
  project_name: string
  region_id: string
  items: Array<{ ahsp_code: string; volume: number }>
  overhead_pct: number
  ppn_pct: number
  price_overrides: Record<string, number>
  total_weeks: number
  stage_overrides: StageOverride[]
  termin_schedule: TerminMilestone[]
  default_material_waste_pct: number
  rap_discount_pct: number
  material_lead_weeks: number
  report_week: number
  period_no: number
  progress_entries: ItemProgressEntry[]
  actual_cost_spent?: number | null
  dp_pct: number
  retention_pct: number
}

export interface OpnamePDFRequest extends OpnameAnalysisRequest {
  company_name?: string
  client_name?: string
  contract_number?: string
  site_location?: string
  contractor_signer?: string
  supervisor_signer?: string
  owner_signer?: string
  notes?: string
}

export interface OpnameItemLine {
  ahsp_code: string
  ahsp_name: string
  category: string
  stage_id: string
  stage_label: string
  volume: string
  unit: string
  rab_cost: string
  weight_pct: string
  planned_pct: string
  prev_pct: string
  actual_pct: string
  delta_pct: string
  deviation_pct: string
  pv_value: string
  prev_ev_value: string
  ev_value: string
  ac_value: string
  is_ac_overridden: boolean
  field_note: string
  photo_label: string
}

export interface OpnameStageSummary {
  stage_id: string
  stage_label: string
  start_week: number
  end_week: number
  rab_cost: string
  weight_pct: string
  planned_pct: string
  actual_pct: string
  deviation_pct: string
  pv_value: string
  ev_value: string
  ac_value: string
}

export interface SCurveComparisonPoint {
  week: number
  planned_weekly_pct: string
  planned_cum_pct: string
  pv_cum: string
  actual_cum_pct: string | null
  ev_cum: string | null
  ac_cum: string | null
}

export interface EVMMetrics {
  bac: string
  rap_bac: string
  pv: string
  ev: string
  ac: string
  planned_pct: string
  actual_pct: string
  progress_deviation_pct: string
  sv: string
  cv: string
  spi: string
  cpi: string
  eac: string
  etc: string
  vac: string
  tcpi: string
  forecast_completion_weeks: number
  schedule_status: string
  cost_status: string
}

export interface BeritaAcaraBilling {
  period_no: number
  report_week: number
  cumulative_gross_value: string
  previous_gross_value: string
  period_gross_value: string
  dp_pct: string
  dp_deduction_amount: string
  retention_pct: string
  retention_amount: string
  net_billable_before_ppn: string
  ppn_pct: string
  ppn_amount: string
  total_payable_this_period: string
}

export interface OpnameAnalysisResponse {
  project_name: string
  region_id: string
  region_name: string
  total_weeks: number
  report_week: number
  period_no: number
  evm: EVMMetrics
  billing: BeritaAcaraBilling
  stages: OpnameStageSummary[]
  item_lines: OpnameItemLine[]
  s_curve_comparison: SCurveComparisonPoint[]
  alerts: string[]
  audit_log: string[]
  engine_metadata: EngineMetadata
}

export interface OpnameSimulatePresetRequest {
  project_name: string
  region_id: string
  items: Array<{ ahsp_code: string; volume: number }>
  overhead_pct: number
  ppn_pct: number
  price_overrides: Record<string, number>
  total_weeks: number
  stage_overrides?: StageOverride[]
  default_material_waste_pct?: number
  rap_discount_pct?: number
  material_lead_weeks?: number
  report_week: number
  preset: OpnamePreset
}

export interface OpnameSimulatePresetResponse {
  report_week: number
  period_no: number
  preset: OpnamePreset
  preset_label: string
  summary_note: string
  progress_entries: Array<{
    ahsp_code: string
    prev_pct: string
    actual_pct: string
    actual_cost_override?: string | null
    field_note: string
    photo_label: string
  }>
  actual_cost_spent: string
}

const BASE = '/api/v1/m4'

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

async function downloadBlob(url: string, payload: unknown, fallbackName: string): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    throw new Error(`Gagal mengunduh file (HTTP ${res.status})`)
  }
  const blob = await res.blob()
  const disposition = res.headers.get('Content-Disposition') || ''
  const match = disposition.match(/filename="?([^"]+)"?/)
  const filename = match ? match[1] : fallbackName

  const objUrl = window.URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = objUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.URL.revokeObjectURL(objUrl)
}

export const m4Api = {
  health: () => requestJson<{ status: string; module: string; catalog_items: number }>(`${BASE}/health`),
  analyze: (payload: OpnameAnalysisRequest) =>
    requestJson<OpnameAnalysisResponse>(`${BASE}/analyze`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  simulatePreset: (payload: OpnameSimulatePresetRequest) =>
    requestJson<OpnameSimulatePresetResponse>(`${BASE}/simulate-preset`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  exportXlsx: (payload: OpnameAnalysisRequest) =>
    downloadBlob(`${BASE}/export-xlsx`, payload, 'Opname_EVM.xlsx'),
  exportPdf: (payload: OpnamePDFRequest) =>
    downloadBlob(`${BASE}/export-pdf`, payload, 'BeritaAcara_Opname.pdf'),
}
