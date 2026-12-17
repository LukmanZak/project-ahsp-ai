import type { EngineMetadata, ResourceType } from './m1Client'

export interface ProcurementRule {
  resource_id: string
  market_unit: string
  pack_size: string
  conversion_note: string
}

export interface ResourceSourceContribution {
  ahsp_code: string
  ahsp_name: string
  category: string
  work_unit: string
  work_volume: string
  coefficient: string
  contributed_qty: string
}

export interface RAPResourceLine {
  resource_id: string
  type: ResourceType
  name: string
  base_unit: string
  raw_quantity: string
  waste_pct: string
  qty_with_waste: string
  market_unit: string
  pack_size: string
  conversion_note: string
  market_pack_qty: string
  equivalent_order_qty: string
  rab_unit_price: string
  rap_unit_price: string
  is_rap_price_overridden: boolean
  is_waste_overridden: boolean
  rab_net_cost: string
  rap_net_cost: string
  rap_order_cost: string
  sources: ResourceSourceContribution[]
}

export interface WorkforceCrewEstimate {
  resource_id: string
  name: string
  total_oh: string
  rounded_oh: string
  recommended_workers: number
  rap_order_cost: string
}

export interface CostComposition {
  tenaga_pct: string
  bahan_pct: string
  peralatan_pct: string
}

export interface RAPAnalysisRequest {
  project_name: string
  region_id: string
  items: Array<{ ahsp_code: string; volume: number }>
  overhead_pct: number
  ppn_pct: number
  price_overrides: Record<string, number>
  default_material_waste_pct: number
  waste_overrides: Record<string, number>
  rap_discount_pct: number
  rap_price_overrides: Record<string, number>
  cement_bag_kg: 40 | 50
  rebar_diameter_mm: 8 | 10 | 12
  target_duration_days: number
}

export interface RAPAnalysisResponse {
  project_name: string
  region_id: string
  region_name: string
  ikk_multiplier: string
  overhead_pct: string
  ppn_pct: string
  default_material_waste_pct: string
  rap_discount_pct: string
  cement_bag_kg: number
  rebar_diameter_mm: number
  target_duration_days: number
  bahan_lines: RAPResourceLine[]
  tenaga_lines: RAPResourceLine[]
  peralatan_lines: RAPResourceLine[]
  rab_direct_cost: string
  rab_before_tax: string
  rab_ppn: string
  rab_grand_total: string
  rap_bahan_net: string
  rap_tenaga_net: string
  rap_peralatan_net: string
  rap_total_net: string
  rap_bahan_order: string
  rap_tenaga_order: string
  rap_peralatan_order: string
  rap_total_order: string
  projected_gross_margin: string
  projected_margin_pct: string
  projected_net_margin: string
  projected_net_margin_pct: string
  cost_composition: CostComposition
  total_labor_oh: string
  total_labor_rounded_oh: string
  recommended_total_crew: number
  workforce_breakdown: WorkforceCrewEstimate[]
  audit_log: string[]
  engine_metadata: EngineMetadata
}

export interface M2HealthResponse {
  status: string
  module: string
  version: string
  hsd_resources: number
  deterministic: boolean
  llm_math_used: boolean
}

export interface POPDFRequest extends RAPAnalysisRequest {
  company_name: string
  supplier_name: string
  delivery_address: string
  notes: string
}

const BASE = '/api/v1/m2'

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

export const m2Api = {
  health: () => requestJson<M2HealthResponse>(`${BASE}/health`),
  listProcurementRules: (cement_bag_kg: 40 | 50 = 50, rebar_diameter_mm: 8 | 10 | 12 = 10) =>
    requestJson<ProcurementRule[]>(
      `${BASE}/procurement-rules?cement_bag_kg=${cement_bag_kg}&rebar_diameter_mm=${rebar_diameter_mm}`,
    ),
  analyze: (payload: RAPAnalysisRequest) =>
    requestJson<RAPAnalysisResponse>(`${BASE}/analyze`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  exportXlsx: async (payload: RAPAnalysisRequest): Promise<void> => {
    const res = await fetch(`${BASE}/export-xlsx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      throw new Error(`Gagal export RAP Excel (HTTP ${res.status})`)
    }
    const blob = await res.blob()
    const disposition = res.headers.get('Content-Disposition') || ''
    const match = disposition.match(/filename="?([^"]+)"?/)
    const filename = match ? match[1] : 'RAP_PO_Deterministic.xlsx'

    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.URL.revokeObjectURL(url)
  },
  exportPdf: async (payload: POPDFRequest): Promise<void> => {
    const res = await fetch(`${BASE}/export-pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      throw new Error(`Gagal export PDF PO (HTTP ${res.status})`)
    }
    const blob = await res.blob()
    const disposition = res.headers.get('Content-Disposition') || ''
    const match = disposition.match(/filename="?([^"]+)"?/)
    const filename = match ? match[1] : 'PO_Material_AHSP.pdf'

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
