import type { SavedProjectRecord } from '../api/m1Client'

export interface ExportedProjectBundle {
  schema_version: string
  exported_at: string
  project: {
    project_name: string
    region_id: string
    overhead_pct: number
    ppn_pct: number
    prompt: string
    price_overrides: Record<string, number>
    items: Array<{ ahsp_code: string; volume: number; query_text: string }>
  }
}

export function downloadProjectJson(bundle: ExportedProjectBundle): void {
  const safe = bundle.project.project_name
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40)
  const blob = new Blob([JSON.stringify(bundle, null, 2)], {
    type: 'application/json',
  })
  const url = window.URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${safe || 'proyek'}.ahsp.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.URL.revokeObjectURL(url)
}

export async function parseProjectJsonFile(file: File): Promise<SavedProjectRecord> {
  const text = await file.text()
  const raw = JSON.parse(text) as Partial<ExportedProjectBundle> | Record<string, unknown>
  const proj = ('project' in raw && raw.project ? raw.project : raw) as Record<string, unknown>

  const itemsRaw = Array.isArray(proj.items) ? proj.items : []
  if (itemsRaw.length === 0) {
    throw new Error('File proyek JSON tidak memiliki daftar item pekerjaan.')
  }

  const now = new Date().toISOString()
  return {
    project_id: `imp-${Date.now().toString(36)}`,
    project_name: String(proj.project_name || file.name.replace(/\.ahsp\.json$|\.json$/i, '')),
    region_id: String(proj.region_id || 'dki_jakarta'),
    overhead_pct: String(proj.overhead_pct ?? '10'),
    ppn_pct: String(proj.ppn_pct ?? '11'),
    prompt: String(proj.prompt || ''),
    items: itemsRaw.map((it: Record<string, unknown>) => ({
      ahsp_code: String(it.ahsp_code || ''),
      volume: String(it.volume ?? '1'),
      query_text: String(it.query_text || ''),
    })),
    price_overrides: Object.fromEntries(
      Object.entries((proj.price_overrides as Record<string, unknown>) || {}).map(([k, v]) => [
        k,
        String(v),
      ]),
    ),
    grand_total: '0',
    created_at: now,
    updated_at: now,
  }
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      const commaIdx = result.indexOf(',')
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result)
    }
    reader.onerror = () => reject(new Error('Gagal membaca file.'))
    reader.readAsDataURL(file)
  })
}
