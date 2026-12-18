import type { AHSPItem } from '../../api/m1Client'
import type { ElectricalSummary } from './ElectricalSystem3D'
import type { PlumbingSummary } from './PlumbingSystem3D'
import type { PreviewRow } from './Preview3DModal'

export type InspectableElementId =
  | 'persiapan'
  | 'tanah'
  | 'pondasi'
  | 'struktur'
  | 'dinding'
  | 'finishing'
  | 'lantai'
  | 'plafon'
  | 'atap'
  | 'plumbing'
  | 'elektrikal'

export interface InspectElementMeta {
  id: InspectableElementId
  label: string
  subtitle: string
  dotColor: string
  badgeCls: string
  /** Elements matching in the active RAB when clicking this 3D part */
  matchIds: InspectableElementId[]
}

export const INSPECT_ELEMENT_META: Record<InspectableElementId, InspectElementMeta> = {
  persiapan: {
    id: 'persiapan',
    label: 'Persiapan & Bouwplank',
    subtitle: 'Pengukuran, pembersihan & pagar proyek',
    dotColor: 'bg-amber-600',
    badgeCls: 'bg-amber-50 text-amber-700 border-amber-200',
    matchIds: ['persiapan'],
  },
  tanah: {
    id: 'tanah',
    label: 'Tanah & Tapak',
    subtitle: 'Galian, urugan, pemadatan & drainase',
    dotColor: 'bg-lime-600',
    badgeCls: 'bg-lime-50 text-lime-700 border-lime-200',
    matchIds: ['tanah'],
  },
  pondasi: {
    id: 'pondasi',
    label: 'Pondasi',
    subtitle: 'Batu belah, aanstamping & lantai kerja',
    dotColor: 'bg-stone-600',
    badgeCls: 'bg-stone-100 text-stone-700 border-stone-200',
    matchIds: ['pondasi'],
  },
  struktur: {
    id: 'struktur',
    label: 'Struktur Beton & Besi',
    subtitle: 'Sloof, kolom, balok, pelat & pembesian',
    dotColor: 'bg-slate-600',
    badgeCls: 'bg-slate-100 text-slate-700 border-slate-200',
    matchIds: ['struktur'],
  },
  dinding: {
    id: 'dinding',
    label: 'Dinding & Finishing',
    subtitle: 'Pasangan bata/hebel beserta plester & cat',
    dotColor: 'bg-orange-600',
    badgeCls: 'bg-orange-50 text-orange-700 border-orange-200',
    matchIds: ['dinding', 'finishing'],
  },
  finishing: {
    id: 'finishing',
    label: 'Plester, Cat & Pintu',
    subtitle: 'Plesteran, acian, pengecatan & kusen',
    dotColor: 'bg-orange-500',
    badgeCls: 'bg-orange-50 text-orange-700 border-orange-200',
    matchIds: ['finishing', 'dinding'],
  },
  lantai: {
    id: 'lantai',
    label: 'Lantai & Keramik',
    subtitle: 'Granit, keramik, plint & screed perataan',
    dotColor: 'bg-emerald-600',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    matchIds: ['lantai'],
  },
  plafon: {
    id: 'plafon',
    label: 'Plafon & Rangka',
    subtitle: 'Gypsum board, rangka hollow & pengecatan',
    dotColor: 'bg-indigo-600',
    badgeCls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    matchIds: ['plafon'],
  },
  atap: {
    id: 'atap',
    label: 'Atap & Rangka',
    subtitle: 'Baja ringan, penutup genteng & nok',
    dotColor: 'bg-rose-600',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
    matchIds: ['atap'],
  },
  plumbing: {
    id: 'plumbing',
    label: 'Plumbing & Sanitair',
    subtitle: 'Pipa air bersih/kotor, kloset & bio septic',
    dotColor: 'bg-sky-600',
    badgeCls: 'bg-sky-50 text-sky-700 border-sky-200',
    matchIds: ['plumbing'],
  },
  elektrikal: {
    id: 'elektrikal',
    label: 'Instalasi Listrik',
    subtitle: 'Titik lampu, stop kontak, MCB & armatur',
    dotColor: 'bg-amber-500',
    badgeCls: 'bg-amber-50 text-amber-700 border-amber-200',
    matchIds: ['elektrikal'],
  },
}

export function classifyInspectable(item: AHSPItem): InspectableElementId | null {
  const n = `${item.name} ${item.category}`.toLowerCase()
  const has = (...k: string[]) => k.some((x) => n.includes(x))

  if (has('pipa', 'kloset', 'wastafel', 'floor drain', 'septic', 'sanitair', 'keran')) return 'plumbing'
  if (has('titik lampu', 'stop kontak', 'mcb', 'downlight', 'kabel nym', 'elektrikal')) return 'elektrikal'
  if (has('pengecatan')) return has('plafon') ? 'plafon' : 'finishing'
  if (has('plesteran', 'acian', 'waterproofing', 'kusen', 'pintu', 'kaca', 'kunci')) return 'finishing'
  if (has('plafon')) return 'plafon'
  if (has('keramik', 'granit', 'homogenous', 'screed', 'plint', 'paving')) return 'lantai'
  if (has('atap', 'genteng', 'bubungan')) return 'atap'
  if (has('pondasi', 'batu kosong', 'aanstamping', 'lantai kerja', 'k-100')) return 'pondasi'
  if (has('bekisting', 'pembesian', 'kolom', 'ring balok', 'sloof', 'beton')) return 'struktur'
  if (has('dinding', 'bata', 'batako', 'roster', 'hebel')) return 'dinding'
  if (has('urug', 'galian', 'pemadatan', 'pembersihan', 'pembuangan', 'drainase')) return 'tanah'
  if (has('pagar', 'bouwplank', 'direksi', 'kantor sementara')) return 'persiapan'
  return null
}

export interface QuickSwapOption {
  code: string
  shortLabel: string
  item: AHSPItem
}

const QUICK_SWAP_GROUPS: Array<Array<{ code: string; shortLabel: string }>> = [
  // Dinding (m2)
  [
    { code: 'A.4.4.1.9', shortLabel: 'Bata Merah 1:4' },
    { code: 'A.4.4.1.10', shortLabel: 'Bata Merah 1:5' },
    { code: 'A.4.4.1.25', shortLabel: 'Hebel 10 cm' },
    { code: 'A.4.4.1.18', shortLabel: 'Batako Press' },
    { code: 'A.4.4.1.7', shortLabel: 'Bata Trasraam' },
  ],
  // Lantai (m2)
  [
    { code: 'A.4.4.3.36', shortLabel: 'Granit 60×60' },
    { code: 'A.4.4.3.35', shortLabel: 'Keramik 40×40' },
    { code: 'A.4.4.3.60', shortLabel: 'Screed 3 cm' },
  ],
  // Beton Struktur (m3)
  [
    { code: 'A.4.1.1.5', shortLabel: 'Beton K-175' },
    { code: 'A.4.1.1.7', shortLabel: 'Beton K-225' },
    { code: 'A.4.1.1.8', shortLabel: 'Beton K-250' },
    { code: 'A.4.1.1.10', shortLabel: 'Beton K-300' },
  ],
  // Pondasi (m3)
  [
    { code: 'A.3.2.1.2', shortLabel: 'Batu Belah 1:4' },
    { code: 'A.3.2.1.3', shortLabel: 'Batu Belah 1:5' },
    { code: 'A.3.2.1.9', shortLabel: 'Aanstamping' },
  ],
  // Plesteran (m2)
  [
    { code: 'A.4.4.2.4', shortLabel: 'Plester 1:4' },
    { code: 'A.4.4.2.5', shortLabel: 'Plester 1:5' },
    { code: 'A.4.4.2.1', shortLabel: 'Trasraam 1:2' },
  ],
  // Pengecatan Dinding (m2)
  [
    { code: 'A.4.7.1.11', shortLabel: 'Cat Eksterior' },
    { code: 'A.4.7.1.10', shortLabel: 'Cat Interior' },
  ],
]

export function getQuickSwapOptions(currentCode: string, catalog: AHSPItem[]): QuickSwapOption[] {
  if (catalog.length === 0) return []
  const group = QUICK_SWAP_GROUPS.find((g) => g.some((entry) => entry.code === currentCode))
  if (!group) return []

  const byCode = new Map(catalog.map((c) => [c.code, c]))
  const options: QuickSwapOption[] = []
  for (const entry of group) {
    const item = byCode.get(entry.code)
    if (item) {
      options.push({
        code: entry.code,
        shortLabel: entry.shortLabel,
        item,
      })
    }
  }
  return options.length >= 2 ? options : []
}

export interface MepSyncItem {
  ahsp_code: string
  volume: number
  label: string
  group: 'plumbing' | 'elektrikal'
}

export function buildMepSyncItems({
  includePlumbing,
  includeElectrical,
  stories,
  plumbingSummary,
  electricalSummary,
}: {
  includePlumbing: boolean
  includeElectrical: boolean
  stories: 1 | 2
  plumbingSummary: PlumbingSummary
  electricalSummary: ElectricalSummary
}): MepSyncItem[] {
  const items: MepSyncItem[] = []

  if (includePlumbing) {
    const cleanLen = Math.max(1, Math.ceil(plumbingSummary.cleanMeters))
    const wasteLen = Math.max(
      1,
      Math.ceil(plumbingSummary.greyMeters + plumbingSummary.blackMeters),
    )
    items.push(
      {
        ahsp_code: 'A.5.1.1.25',
        volume: cleanLen,
        label: 'Pipa PVC AW 3/4" (Air Bersih)',
        group: 'plumbing',
      },
      {
        ahsp_code: 'A.5.1.1.32',
        volume: wasteLen,
        label: 'Pipa PVC AW 4" (Air Bekas & Kotor)',
        group: 'plumbing',
      },
      {
        ahsp_code: 'A.5.1.1.19',
        volume: stories,
        label: 'Kloset Duduk Monoblok',
        group: 'plumbing',
      },
      {
        ahsp_code: 'A.5.1.1.20',
        volume: stories,
        label: 'Wastafel Keramik + Keran',
        group: 'plumbing',
      },
      {
        ahsp_code: 'A.5.1.1.22',
        volume: stories * 2 + 2,
        label: 'Floor Drain Stainless & Keran Air',
        group: 'plumbing',
      },
      {
        ahsp_code: 'A.5.1.1.35',
        volume: 1,
        label: 'Bio Septic Tank 1.000 Liter',
        group: 'plumbing',
      },
    )
  }

  if (includeElectrical) {
    const lampCount = Math.max(1, electricalSummary.lampPoints)
    const outletCount = Math.max(
      1,
      electricalSummary.socketPoints + electricalSummary.acPoints + 1,
    )
    items.push(
      {
        ahsp_code: 'A.5.1.1.1',
        volume: lampCount,
        label: 'Instalasi Titik Lampu (NYM + Conduit)',
        group: 'elektrikal',
      },
      {
        ahsp_code: 'A.5.1.1.3',
        volume: lampCount,
        label: 'Lampu LED Downlight 12W',
        group: 'elektrikal',
      },
      {
        ahsp_code: 'A.5.1.1.2',
        volume: outletCount,
        label: 'Instalasi Stop Kontak Inbow (Outlet, AC & Pompa)',
        group: 'elektrikal',
      },
      {
        ahsp_code: 'A.5.1.1.4',
        volume: stories,
        label: 'Box MCB 4-6 Group',
        group: 'elektrikal',
      },
    )
  }

  return items
}

export interface ElementCostSummary {
  meta: InspectElementMeta
  rows: PreviewRow[]
  subtotalNumber: number
  sharePct: number
}

export function getElementCostSummary(
  elementId: InspectableElementId,
  rows: PreviewRow[],
  grandTotalNumber: number,
): ElementCostSummary {
  const meta = INSPECT_ELEMENT_META[elementId]
  const matchSet = new Set<InspectableElementId>(meta.matchIds)
  const matched = rows.filter((r) => {
    const kind = classifyInspectable(r.item)
    return kind !== null && matchSet.has(kind)
  })
  const subtotalNumber = matched.reduce((acc, r) => acc + (r.totalNumber ?? 0), 0)
  const sharePct = grandTotalNumber > 0 ? (subtotalNumber / grandTotalNumber) * 100 : 0

  return {
    meta,
    rows: matched,
    subtotalNumber,
    sharePct,
  }
}
