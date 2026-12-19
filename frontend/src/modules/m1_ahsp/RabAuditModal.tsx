import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react'
import { m1Api, type RABAuditResponse } from '../../api/m1Client'

interface RabAuditModalProps {
  projectName: string
  regionId: string
  overheadPct: number
  ppnPct: number
  priceOverrides: Record<string, number>
  items: Array<{ ahsp_code: string; volume: number }>
  onAddRecommendedItem: (ahspCode: string, volume: number) => void
  onClose: () => void
}

export function RabAuditModal({
  projectName,
  regionId,
  overheadPct,
  ppnPct,
  priceOverrides,
  items,
  onAddRecommendedItem,
  onClose,
}: RabAuditModalProps) {
  const [audit, setAudit] = useState<RABAuditResponse | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const runAudit = useCallback(async () => {
    if (items.length === 0) return
    setIsLoading(true)
    setErrorMsg(null)
    try {
      const res = await m1Api.auditRab({
        project_name: projectName,
        region_id: regionId,
        overhead_pct: overheadPct,
        ppn_pct: ppnPct,
        price_overrides: priceOverrides,
        items,
      })
      setAudit(res)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menjalankan audit RAB')
    } finally {
      setIsLoading(false)
    }
  }, [projectName, regionId, overheadPct, ppnPct, priceOverrides, items])

  useEffect(() => {
    void runAudit()
  }, [runAudit])

  const scoreColor = !audit
    ? 'text-[#0F1115]'
    : audit.score >= 85
      ? 'text-emerald-700'
      : audit.score >= 60
        ? 'text-amber-700'
        : 'text-rose-600'

  const scoreBadgeBg = !audit
    ? 'bg-neutral-100 border-neutral-200'
    : audit.score >= 85
      ? 'bg-emerald-50 border-emerald-200'
      : audit.score >= 60
        ? 'bg-amber-50 border-amber-200'
        : 'bg-rose-50 border-rose-200'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0F1115]">
                Audit Kelengkapan &amp; Kewajaran RAB
              </h2>
              <p className="text-[11px] text-neutral-500">
                Ceklis deterministik teknik sipil · Zero LLM Math
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void runAudit()}
              className="rounded-full border border-neutral-200 p-1.5 text-neutral-500 hover:border-[#0F1115] hover:text-[#0F1115]"
              title="Jalankan ulang audit"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-[#0F1115]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

          {isLoading && !audit && (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-neutral-500">
              <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
              Memeriksa kelengkapan {items.length} item RAB...
            </div>
          )}

          {audit && (
            <>
              {/* Score Banner */}
              <div className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${scoreBadgeBg}`}>
                <div>
                  <span className={`text-[11px] font-bold uppercase tracking-wider ${scoreColor}`}>
                    Skor Kelengkapan RAB · {audit.grade}
                  </span>
                  <p className="mt-1 text-xs text-neutral-700">{audit.summary}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-semibold">
                    <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-rose-700">
                      {audit.critical_count} Kritis
                    </span>
                    <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-amber-700">
                      {audit.warning_count} Peringatan
                    </span>
                    <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-blue-700">
                      {audit.info_count} Info
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className={`tabular-nums font-mono text-4xl font-extrabold ${scoreColor}`}>
                    {audit.score}
                  </div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                    dari 100
                  </div>
                </div>
              </div>

              {/* Findings List */}
              {audit.findings.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50/50 py-10 text-center">
                  <CheckCircle2 className="h-8 w-8 text-emerald-600" />
                  <p className="mt-2 text-sm font-bold text-emerald-900">
                    Tidak ada item penting yang terlewat
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-700">
                    RAB sudah siap dikirim ke klien atau lanjut ke RAP &amp; Kurva-S.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {audit.findings.map((f) => {
                    const style =
                      f.severity === 'critical'
                        ? {
                            border: 'border-rose-200 bg-rose-50/40',
                            badge: 'bg-rose-100 text-rose-700',
                            label: 'Kritis',
                            Icon: AlertTriangle,
                          }
                        : f.severity === 'warning'
                          ? {
                              border: 'border-amber-200 bg-amber-50/40',
                              badge: 'bg-amber-100 text-amber-800',
                              label: 'Peringatan',
                              Icon: AlertTriangle,
                            }
                          : {
                              border: 'border-neutral-200 bg-neutral-50/60',
                              badge: 'bg-blue-50 text-[#2563EB]',
                              label: 'Info',
                              Icon: Info,
                            }
                    const SevIcon = style.Icon
                    return (
                      <div
                        key={f.finding_id}
                        className={`rounded-2xl border p-4 ${style.border}`}
                      >
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${style.badge}`}
                              >
                                <SevIcon className="h-2.5 w-2.5" />
                                {style.label}
                              </span>
                              <span className="text-[11px] font-medium text-neutral-500">
                                {f.category}
                              </span>
                            </div>
                            <h3 className="text-xs font-bold text-[#0F1115]">{f.title}</h3>
                            <p className="text-[11px] leading-relaxed text-neutral-600">
                              {f.description}
                            </p>
                            {f.recommended_ahsp_code && f.recommended_volume && (
                              <p className="text-[11px] text-neutral-500">
                                Saran: <span className="font-mono font-semibold text-[#0F1115]">{f.recommended_ahsp_code}</span>{' '}
                                ({f.recommended_ahsp_name}) — {f.recommendation_reason}
                              </p>
                            )}
                          </div>

                          {f.recommended_ahsp_code && f.recommended_volume && (
                            <button
                              type="button"
                              onClick={() =>
                                onAddRecommendedItem(
                                  f.recommended_ahsp_code!,
                                  Number(f.recommended_volume),
                                )
                              }
                              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#0F1115] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]"
                            >
                              <Plus className="h-3 w-3" />
                              Tambah ({Number(f.recommended_volume)})
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-neutral-100 bg-neutral-50/70 px-6 py-3 text-[11px] text-neutral-500">
          <span>Menambahkan saran item akan otomatis menghitung ulang skor audit.</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-neutral-200 bg-white px-4 py-1.5 text-xs font-semibold text-[#0F1115] hover:border-[#0F1115]"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  )
}
