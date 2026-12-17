import { useEffect, useState } from 'react'
import { ArrowRight, GitCompare, Loader2, TrendingDown, TrendingUp, X } from 'lucide-react'
import {
  m1Api,
  type AHSPItem,
  type RegionPreset,
  type ScenarioCompareResponse,
} from '../../api/m1Client'
import { formatIDR } from '../../utils/format'

interface ScenarioCompareModalProps {
  projectName: string
  regionId: string
  regions: RegionPreset[]
  catalog: AHSPItem[]
  overheadPct: number
  ppnPct: number
  priceOverrides: Record<string, number>
  currentItems: Array<{ ahsp_code: string; volume: number; name: string }>
  onApplyScenarioB: (
    regionId: string,
    items: Array<{ ahsp_code: string; volume: number }>,
  ) => void
  onClose: () => void
}

type PresetMode = 'wall_hebel' | 'floor_keramik' | 'region_ikn' | 'custom'

const VE_REPLACEMENTS: Record<PresetMode, Record<string, string>> = {
  wall_hebel: {
    'A.4.4.1.9': 'A.4.4.1.25', // Bata merah 1:4 -> Bata ringan Hebel + Thinbed
    'A.4.4.1.10': 'A.4.4.1.25',
  },
  floor_keramik: {
    'A.4.4.3.36': 'A.4.4.3.35', // Granit 60x60 -> Keramik 40x40
  },
  region_ikn: {},
  custom: {},
}

export function ScenarioCompareModal({
  projectName,
  regionId,
  regions,
  catalog,
  overheadPct,
  ppnPct,
  priceOverrides,
  currentItems,
  onApplyScenarioB,
  onClose,
}: ScenarioCompareModalProps) {
  const [presetMode, setPresetMode] = useState<PresetMode>('wall_hebel')
  const [labelA, setLabelA] = useState('RAB Aktif (Baseline)')
  const [labelB, setLabelB] = useState('Value Engineering: Dinding Hebel')
  const [regionB, setRegionB] = useState(regionId)
  const [itemsB, setItemsB] = useState<Array<{ ahsp_code: string; volume: number }>>(
    currentItems.map((i) => ({ ahsp_code: i.ahsp_code, volume: i.volume })),
  )
  const [result, setResult] = useState<ScenarioCompareResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const applyPreset = (mode: PresetMode) => {
    setPresetMode(mode)
    if (mode === 'wall_hebel') {
      setLabelA('RAB Aktif (Baseline)')
      setLabelB('Alternatif Hebel 10cm')
      setRegionB(regionId)
      setItemsB(
        currentItems.map((it) => ({
          ahsp_code: VE_REPLACEMENTS.wall_hebel[it.ahsp_code] ?? it.ahsp_code,
          volume: it.volume,
        })),
      )
    } else if (mode === 'floor_keramik') {
      setLabelA('RAB Aktif (Baseline)')
      setLabelB('Alternatif Keramik 40x40')
      setRegionB(regionId)
      setItemsB(
        currentItems.map((it) => ({
          ahsp_code: VE_REPLACEMENTS.floor_keramik[it.ahsp_code] ?? it.ahsp_code,
          volume: it.volume,
        })),
      )
    } else if (mode === 'region_ikn') {
      const target = regionId === 'kalimantan_ikn' ? 'jawa_tengah' : 'kalimantan_ikn'
      const targetName = regions.find((r) => r.region_id === target)?.name ?? target
      setLabelA(regions.find((r) => r.region_id === regionId)?.name ?? regionId)
      setLabelB(targetName)
      setRegionB(target)
      setItemsB(currentItems.map((it) => ({ ahsp_code: it.ahsp_code, volume: it.volume })))
    }
  }

  useEffect(() => {
    applyPreset('wall_hebel')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (currentItems.length === 0 || itemsB.length === 0) return
    let cancelled = false
    setLoading(true)
    setErrorMsg(null)
    m1Api
      .compareScenarios({
        scenario_a: {
          label: labelA,
          project_name: projectName,
          region_id: regionId,
          items: currentItems.map((i) => ({ ahsp_code: i.ahsp_code, volume: i.volume })),
          overhead_pct: overheadPct,
          ppn_pct: ppnPct,
          price_overrides: priceOverrides,
        },
        scenario_b: {
          label: labelB,
          project_name: projectName,
          region_id: regionB,
          items: itemsB,
          overhead_pct: overheadPct,
          ppn_pct: ppnPct,
          price_overrides: priceOverrides,
        },
      })
      .then((res) => {
        if (!cancelled) setResult(res)
      })
      .catch((err: Error) => {
        if (!cancelled) setErrorMsg(err.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [currentItems, itemsB, labelA, labelB, regionId, regionB, overheadPct, ppnPct, priceOverrides, projectName])

  const deltaNum = result ? Number(result.delta_grand_total) : 0
  const isCheaperB = deltaNum < 0

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-neutral-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
              <GitCompare className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#0F1115]">
                Komparasi Skenario &amp; Value Engineering
              </h3>
              <p className="text-xs text-neutral-500">
                Bandingkan 2 spesifikasi material atau wilayah IKK secara deterministik side-by-side.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-[#0F1115]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-neutral-400">Simulasi cepat:</span>
            {[
              { id: 'wall_hebel', label: 'Bata Merah vs Hebel' },
              { id: 'floor_keramik', label: 'Granit 60×60 vs Keramik 40×40' },
              { id: 'region_ikn', label: 'Bandingkan Wilayah IKK' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id as PresetMode)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  presetMode === p.id
                    ? 'border-[#0F1115] bg-[#0F1115] text-white'
                    : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-400'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Scenario B Controls */}
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4 sm:grid-cols-2">
            <div>
              <label className="text-[11px] font-semibold text-neutral-500">Nama Skenario B</label>
              <input
                type="text"
                value={labelB}
                onChange={(e) => {
                  setPresetMode('custom')
                  setLabelB(e.target.value)
                }}
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F1115] focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-neutral-500">Wilayah Skenario B</label>
              <select
                value={regionB}
                onChange={(e) => {
                  setPresetMode('custom')
                  setRegionB(e.target.value)
                }}
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0F1115] focus:border-[#2563EB] focus:outline-none"
              >
                {regions.map((r) => (
                  <option key={r.region_id} value={r.region_id}>
                    {r.name} ({r.ikk_multiplier}×)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Editable Item Mapping for Scenario B */}
          <div className="max-h-48 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200">
            {currentItems.map((orig, idx) => {
              const targetCode = itemsB[idx]?.ahsp_code ?? orig.ahsp_code
              const changed = targetCode !== orig.ahsp_code
              return (
                <div key={`${orig.ahsp_code}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-[11px] text-neutral-400">{orig.ahsp_code}</span>
                    <p className="truncate font-medium text-[#0F1115]">{orig.name}</p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-neutral-300" />
                  <select
                    value={targetCode}
                    onChange={(e) => {
                      setPresetMode('custom')
                      const nextCode = e.target.value
                      setItemsB((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, ahsp_code: nextCode } : it)),
                      )
                    }}
                    className={`max-w-[270px] rounded-lg border px-2.5 py-1 text-xs focus:border-[#2563EB] focus:outline-none ${
                      changed
                        ? 'border-blue-300 bg-blue-50/50 font-semibold text-[#2563EB]'
                        : 'border-neutral-200 bg-white text-neutral-700'
                    }`}
                  >
                    {catalog.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} · {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )
            })}
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-8 text-xs text-neutral-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#2563EB]" />
              Menghitung komparasi skenario...
            </div>
          ) : (
            result && (
              <div className="space-y-4">
                {/* Summary KPI Strip */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-neutral-200 p-4">
                    <p className="text-[11px] font-medium text-neutral-400">{result.label_a}</p>
                    <p className="mt-1 tabular-nums font-mono text-base font-bold text-[#0F1115]">
                      {formatIDR(result.batch_a.grand_total)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-neutral-200 p-4">
                    <p className="text-[11px] font-medium text-neutral-400">{result.label_b}</p>
                    <p className="mt-1 tabular-nums font-mono text-base font-bold text-[#2563EB]">
                      {formatIDR(result.batch_b.grand_total)}
                    </p>
                  </div>
                  <div
                    className={`rounded-xl border p-4 ${
                      isCheaperB
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : deltaNum > 0
                          ? 'border-amber-200 bg-amber-50/40'
                          : 'border-neutral-200'
                    }`}
                  >
                    <p className="text-[11px] font-medium text-neutral-500">Selisih Grand Total</p>
                    <div className="mt-1 flex items-center gap-1.5 tabular-nums font-mono text-base font-bold text-[#0F1115]">
                      {isCheaperB ? (
                        <TrendingDown className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <TrendingUp className="h-4 w-4 text-amber-600" />
                      )}
                      <span>
                        {deltaNum > 0 ? '+' : ''}
                        {formatIDR(result.delta_grand_total)} ({result.delta_pct}%)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Category Breakdown Table */}
                <div className="overflow-hidden rounded-xl border border-neutral-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500">
                      <tr>
                        <th className="px-4 py-2.5">Kategori Pekerjaan</th>
                        <th className="px-4 py-2.5 text-right">{result.label_a}</th>
                        <th className="px-4 py-2.5 text-right">{result.label_b}</th>
                        <th className="px-4 py-2.5 text-right">Selisih</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {result.category_diffs.map((cd) => {
                        const d = Number(cd.delta)
                        return (
                          <tr key={cd.category}>
                            <td className="px-4 py-2 font-medium text-[#0F1115]">{cd.category}</td>
                            <td className="px-4 py-2 text-right tabular-nums font-mono text-neutral-600">
                              {formatIDR(cd.cost_a)}
                            </td>
                            <td className="px-4 py-2 text-right tabular-nums font-mono text-neutral-800">
                              {formatIDR(cd.cost_b)}
                            </td>
                            <td
                              className={`px-4 py-2 text-right tabular-nums font-mono font-semibold ${
                                d < 0 ? 'text-emerald-700' : d > 0 ? 'text-amber-700' : 'text-neutral-400'
                              }`}
                            >
                              {d > 0 ? '+' : ''}
                              {formatIDR(cd.delta)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-neutral-100 bg-neutral-50/60 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={() => {
              onApplyScenarioB(regionB, itemsB)
              onClose()
            }}
            className="rounded-xl bg-[#0F1115] px-4 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800"
          >
            Terapkan Skenario B ke RAB Aktif
          </button>
        </div>
      </div>
    </div>
  )
}
