import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import type { CalculationLineItem, CalculationResult, RetrievalEvidence } from '../../api/m1Client'
import { formatCoef, formatIDR } from '../../utils/format'

interface CalculatorCardProps {
  result: CalculationResult
  onOverridePrice: (resourceId: string, price: number | null) => void
}

export function CalculatorCard({ result, onOverridePrice }: CalculatorCardProps) {
  const [filterType, setFilterType] = useState<'all' | 'tenaga' | 'bahan' | 'peralatan'>('all')

  const direct = Math.max(1, Number(result.direct_cost))
  const pctTenaga = Math.round((Number(result.subtotal_tenaga) / direct) * 100)
  const pctBahan = Math.round((Number(result.subtotal_bahan) / direct) * 100)
  const pctAlat = Math.max(0, 100 - pctTenaga - pctBahan)

  const rawSections: Array<{
    key: 'tenaga' | 'bahan' | 'peralatan'
    title: string
    dotColor: string
    items: CalculationLineItem[]
    subtotal: string
  }> = [
    {
      key: 'tenaga',
      title: 'Tenaga Kerja',
      dotColor: 'bg-blue-500',
      items: result.tenaga_items,
      subtotal: result.subtotal_tenaga,
    },
    {
      key: 'bahan',
      title: 'Bahan & Material',
      dotColor: 'bg-emerald-500',
      items: result.bahan_items,
      subtotal: result.subtotal_bahan,
    },
    {
      key: 'peralatan',
      title: 'Peralatan',
      dotColor: 'bg-slate-400',
      items: result.peralatan_items,
      subtotal: result.subtotal_peralatan,
    },
  ]
  const allSections = rawSections.filter((s) => s.items.length > 0)

  const visibleSections =
    filterType === 'all' ? allSections : allSections.filter((s) => s.key === filterType)

  return (
    <div className="space-y-5">
      {/* Visual Cost Composition Bar — instantly understandable to laypeople */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-800">
            Komposisi Biaya per 1 {result.unit}
          </span>
          <span className="text-[11px] text-slate-500">
            Wilayah: <strong className="text-slate-700">{result.region_name}</strong> (
            {result.ikk_multiplier}×)
          </span>
        </div>

        <div className="mt-2.5 flex h-2.5 overflow-hidden rounded-full bg-slate-200">
          {pctTenaga > 0 && (
            <div
              className="bg-blue-500 transition-all"
              style={{ width: `${pctTenaga}%` }}
              title={`Tenaga Kerja ${pctTenaga}%`}
            />
          )}
          {pctBahan > 0 && (
            <div
              className="bg-emerald-500 transition-all"
              style={{ width: `${pctBahan}%` }}
              title={`Bahan ${pctBahan}%`}
            />
          )}
          {pctAlat > 0 && (
            <div
              className="bg-slate-400 transition-all"
              style={{ width: `${pctAlat}%` }}
              title={`Peralatan ${pctAlat}%`}
            />
          )}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-blue-500" />
              Tenaga {pctTenaga}%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Bahan {pctBahan}%
            </span>
            {Number(result.subtotal_peralatan) > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-slate-400" />
                Alat {pctAlat}%
              </span>
            )}
          </div>

          {/* Clean Filter Pills */}
          <div className="flex items-center gap-1">
            {(
              [
                ['all', 'Semua'],
                ['tenaga', 'Tenaga'],
                ['bahan', 'Bahan'],
                ['peralatan', 'Alat'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilterType(k)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  filterType === k
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-500 hover:bg-slate-200/70'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Component Tables */}
      {visibleSections.map((sec) => (
        <div key={sec.title}>
          <div className="mb-2 flex items-center justify-between">
            <h4 className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
              <span className={`h-2 w-2 rounded-full ${sec.dotColor}`} />
              {sec.title}
            </h4>
            <span className="font-mono text-xs font-semibold text-slate-700">
              {formatIDR(sec.subtotal)}
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-medium text-slate-500">
                <tr>
                  <th className="px-3.5 py-2.5">Komponen</th>
                  <th className="px-3.5 py-2.5 text-right">Koefisien</th>
                  <th className="px-3.5 py-2.5 text-right">Harga Satuan (Ubah)</th>
                  <th className="px-3.5 py-2.5 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sec.items.map((line) => (
                  <tr key={line.resource_id} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-slate-800">{line.name}</span>
                        {line.is_overridden && (
                          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                            Custom
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-slate-600">
                      {formatCoef(line.coefficient)}{' '}
                      <span className="text-slate-400">{line.unit}</span>
                    </td>
                    <td className="px-3.5 py-1.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <input
                          type="number"
                          min={0}
                          step={500}
                          defaultValue={Number(line.unit_price)}
                          key={`${line.resource_id}-${line.unit_price}`}
                          onBlur={(e) => {
                            const v = Number(e.target.value)
                            if (
                              Number.isFinite(v) &&
                              v >= 0 &&
                              v !== Number(line.unit_price)
                            ) {
                              onOverridePrice(line.resource_id, v)
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                          }}
                          className="w-24 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-right font-mono text-xs text-slate-800 transition focus:border-blue-500 focus:bg-white focus:outline-none"
                        />
                        {line.is_overridden && (
                          <button
                            type="button"
                            title="Reset ke harga wilayah"
                            onClick={() => onOverridePrice(line.resource_id, null)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-medium text-slate-900">
                      {formatIDR(line.subtotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {/* Clean Compact Cost Rollup */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
        <div className="space-y-1.5">
          <div className="flex justify-between text-slate-600">
            <span>Biaya Langsung (Tenaga + Bahan + Alat)</span>
            <span className="font-mono">{formatIDR(result.direct_cost)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Overhead &amp; Keuntungan ({result.overhead_pct}%)</span>
            <span className="font-mono">{formatIDR(result.overhead_profit_amount)}</span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold text-slate-900">
            <span>Harga Satuan Pekerjaan (per 1 {result.unit})</span>
            <span className="font-mono">{formatIDR(result.unit_price_hsp)}</span>
          </div>
          <div className="flex justify-between pt-1 text-sm font-bold text-emerald-700">
            <span>
              Total ({result.volume} {result.unit} + PPN {result.ppn_pct}%)
            </span>
            <span className="font-mono">{formatIDR(result.grand_total)}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

interface AuditTraceViewProps {
  result: CalculationResult
  retrievalEvidence?: RetrievalEvidence
}

export function AuditTraceView({ result, retrievalEvidence }: AuditTraceViewProps) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h4 className="mb-3 text-xs font-semibold text-slate-800">
          Langkah Perhitungan Deterministik (Python Decimal)
        </h4>
        <ol className="space-y-1.5 font-mono text-xs text-slate-600">
          {result.formula_audit_log.map((line, i) => (
            <li
              key={i}
              className={
                i === result.formula_audit_log.length - 1
                  ? 'mt-2 border-t border-slate-100 pt-2 font-semibold text-emerald-700'
                  : ''
              }
            >
              {line}
            </li>
          ))}
        </ol>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-900 p-4">
        <div className="mb-2 flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>Architecture Trace (JSON)</span>
          <span className="text-emerald-400">llm_math_used: false</span>
        </div>
        <pre className="max-h-64 overflow-auto font-mono text-[11px] leading-relaxed text-slate-200">
          {JSON.stringify(
            {
              ai_retrieval_layer: retrievalEvidence ?? { mode: 'direct_catalog' },
              deterministic_code_layer: {
                ...result.engine_metadata,
                region: result.region_name,
                ikk_multiplier: result.ikk_multiplier,
                ahsp_code: result.ahsp_code,
                unit_price_hsp: result.unit_price_hsp,
                volume: result.volume,
                grand_total: result.grand_total,
              },
            },
            null,
            2,
          )}
        </pre>
      </div>
    </div>
  )
}
