import type { EngineMetadata } from './m1Client'

export interface StageOverride {
  stage_id: string
  start_week: number
  duration_weeks: number
}

export interface TerminMilestone {
  label: string
  week: number
  pct_of_contract: number
}

export interface ScheduledWorkItem {
  ahsp_code: string
  ahsp_name: string
  category: string
  volume: string
  unit: string
  rab_cost: string
  weight_pct: string
}

export interface ScheduledStage {
  stage_id: string
  stage_label: string
  order: number
  start_week: number
  duration_weeks: number
  end_week: number
  item_count: number
  rab_cost: string
  rap_material_cost: string
  rap_labor_equip_cost: string
  weight_pct: string
  items: ScheduledWorkItem[]
  weekly_weights: string[]
}

export interface WeeklyCashflowPoint {
  week: number
  weekly_weight_pct: string
  cumulative_weight_pct: string
  weekly_rab_value: string
  cash_in_termin: string
  termin_label: string | null
  cash_out_material: string
  cash_out_labor_equip: string
  total_cash_out: string
  net_cashflow: string
  cumulative_cashflow: string
}

export interface ScheduleAnalysisRequest {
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
}

export interface SchedulePDFRequest extends ScheduleAnalysisRequest {
  company_name?: string
  client_name?: string
  project_manager?: string
  notes?: string
}

export interface ScheduleAnalysisResponse {
  project_name: string
  region_id: string
  region_name: string
  total_weeks: number
  material_lead_weeks: number
  rab_before_tax: string
  rab_grand_total: string
  rap_total_order: string
  stages: ScheduledStage[]
  termin_schedule: Array<{ label: string; week: number; pct_of_contract: string }>
  weekly_timeline: WeeklyCashflowPoint[]
  peak_weekly_outflow: string
  peak_week: number
  min_cash_balance: string
  min_cash_week: number
  working_capital_needed: string
  ending_cash_balance: string
  audit_log: string[]
  engine_metadata: EngineMetadata
}

const BASE = '/api/v1/m3'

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

export const m3Api = {
  analyze: (payload: ScheduleAnalysisRequest) =>
    requestJson<ScheduleAnalysisResponse>(`${BASE}/analyze`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  exportXlsx: async (payload: ScheduleAnalysisRequest): Promise<void> => {
    const res = await fetch(`${BASE}/export-xlsx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      throw new Error(`Gagal export Kurva-S Excel (HTTP ${res.status})`)
    }
    const blob = await res.blob()
    const disposition = res.headers.get('Content-Disposition') || ''
    const match = disposition.match(/filename="?([^"]+)"?/)
    const filename = match ? match[1] : 'KurvaS_Cashflow.xlsx'

    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.URL.revokeObjectURL(url)
  },
  exportPdf: async (payload: SchedulePDFRequest): Promise<void> => {
    const res = await fetch(`${BASE}/export-pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      throw new Error(`Gagal export PDF Kurva-S (HTTP ${res.status})`)
    }
    const blob = await res.blob()
    const disposition = res.headers.get('Content-Disposition') || ''
    const match = disposition.match(/filename="?([^"]+)"?/)
    const filename = match ? match[1] : 'KurvaS_Gantt.pdf'

    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.URL.revokeObjectURL(url)
  },
}
