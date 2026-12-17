import { useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react'
import { m1Api, type BoQImportResponse } from '../../api/m1Client'
import { formatIDR } from '../../utils/format'
import { fileToBase64 } from '../../utils/projectStorage'

interface BoQImportModalProps {
  regionId: string
  overheadPct: number
  ppnPct: number
  priceOverrides: Record<string, number>
  onApplyImport: (resp: BoQImportResponse) => void
  onClose: () => void
}

export function BoQImportModal({
  regionId,
  overheadPct,
  ppnPct,
  priceOverrides,
  onApplyImport,
  onClose,
}: BoQImportModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [dragging, setDragging] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [preview, setPreview] = useState<BoQImportResponse | null>(null)

  const processFile = async (file: File) => {
    setIsLoading(true)
    setErrorMsg(null)
    try {
      const content_base64 = await fileToBase64(file)
      const res = await m1Api.importBoq({
        filename: file.name,
        content_base64,
        region_id: regionId,
        overhead_pct: overheadPct,
        ppn_pct: ppnPct,
        price_overrides: priceOverrides,
      })
      setPreview(res)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file BoQ.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-neutral-100 px-6 py-4">
          <div>
            <h3 className="text-sm font-bold text-[#0F1115]">Import BoQ (.xlsx / .csv)</h3>
            <p className="text-xs text-neutral-500">
              Unggah Bill of Quantities — sistem memetakan tiap baris ke standar AHSP PUPR tanpa LLM math.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-[#0F1115]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {/* Template & Upload Dropzone */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50/70 px-4 py-3">
            <div className="text-xs text-neutral-600">
              Kolom didukung: <span className="font-mono font-semibold text-[#0F1115]">Kode_AHSP</span> (opsional),{' '}
              <span className="font-mono font-semibold text-[#0F1115]">Uraian_Pekerjaan</span>,{' '}
              <span className="font-mono font-semibold text-[#0F1115]">Volume</span>,{' '}
              <span className="font-mono font-semibold text-[#0F1115]">Satuan</span>.
            </div>
            <button
              type="button"
              onClick={() => m1Api.downloadBoqTemplate().catch((e) => setErrorMsg(e.message))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F1115] transition hover:border-[#0F1115]"
            >
              <Download className="h-3.5 w-3.5 text-[#2563EB]" />
              Unduh Template .xlsx
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              const f = e.dataTransfer.files?.[0]
              if (f) processFile(f)
            }}
            onClick={() => inputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
              dragging
                ? 'border-[#2563EB] bg-blue-50/40'
                : 'border-neutral-200 bg-white hover:border-neutral-400'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xlsm,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) processFile(f)
                e.target.value = ''
              }}
            />
            {isLoading ? (
              <div className="flex items-center gap-2 text-xs font-semibold text-[#2563EB]">
                <Loader2 className="h-4 w-4 animate-spin" />
                Membaca &amp; memetakan BoQ ke katalog AHSP...
              </div>
            ) : (
              <>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-neutral-100 text-[#0F1115]">
                  <Upload className="h-5 w-5" />
                </div>
                <p className="mt-3 text-xs font-semibold text-[#0F1115]">
                  Klik atau seret file <span className="font-mono">.xlsx</span> /{' '}
                  <span className="font-mono">.csv</span> ke sini
                </p>
                <p className="mt-1 text-[11px] text-neutral-400">
                  Seluruh angka volume dan harga dihitung deterministik via Python Decimal.
                </p>
              </>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

          {preview && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-[#2563EB]" />
                  <span className="font-semibold text-[#0F1115]">{preview.filename}</span>
                  <span className="text-neutral-500">
                    · {preview.rows_read} baris dibaca ·{' '}
                    <strong className="text-emerald-700">{preview.matched_count} cocok</strong>
                    {preview.rejected_count > 0 && (
                      <>, <strong className="text-amber-700">{preview.rejected_count} ditolak</strong></>
                    )}
                  </span>
                </div>
                <span className="tabular-nums font-mono font-bold text-[#0F1115]">
                  {formatIDR(preview.grand_total)}
                </span>
              </div>

              <div className="max-h-64 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200">
                {preview.lines.map((ln, idx) => (
                  <div key={`${ln.work_query}-${idx}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {ln.selected_hit ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                        )}
                        <span className="truncate font-semibold text-[#0F1115]">{ln.work_query}</span>
                        {ln.unit_warning && (
                          <span title={ln.unit_warning} className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700">
                            <AlertTriangle className="h-3 w-3" />
                            Satuan
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate pl-5 text-[11px] text-neutral-500">
                        {ln.selected_hit
                          ? `${ln.selected_hit.item.code} · ${ln.selected_hit.item.name}`
                          : ln.decision.reason}
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono">
                      <div className="text-[11px] text-neutral-500">
                        {ln.volume} {ln.selected_hit?.item.unit ?? ln.detected_unit ?? ''}
                      </div>
                      <div className="font-semibold text-[#0F1115]">
                        {ln.calculation ? formatIDR(ln.calculation.total_before_tax) : 'Ditolak'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-neutral-100 bg-neutral-50/60 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!preview || preview.matched_count === 0}
            onClick={() => {
              if (preview) {
                onApplyImport(preview)
                onClose()
              }
            }}
            className="rounded-xl bg-[#0F1115] px-4 py-2 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-40"
          >
            Terapkan ke RAB ({preview?.matched_count ?? 0} item)
          </button>
        </div>
      </div>
    </div>
  )
}
