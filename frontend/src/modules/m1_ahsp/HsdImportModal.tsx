import { useState } from 'react'
import { Download, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react'
import { m1Api, type HSDImportResponse } from '../../api/m1Client'
import { formatIDR } from '../../utils/format'
import { fileToBase64 } from '../../utils/projectStorage'

interface HsdImportModalProps {
  onApplyOverrides: (overrides: Record<string, number>, matchedCount: number) => void
  onClose: () => void
}

export function HsdImportModal({ onApplyOverrides, onClose }: HsdImportModalProps) {
  const [isDownloading, setIsDownloading] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [preview, setPreview] = useState<HSDImportResponse | null>(null)

  const handleDownloadTemplate = async () => {
    setIsDownloading(true)
    setErrorMsg(null)
    try {
      await m1Api.downloadHsdTemplate()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunduh template HSD')
    } finally {
      setIsDownloading(false)
    }
  }

  const handleFileChange = async (file: File | null) => {
    if (!file) return
    setIsUploading(true)
    setErrorMsg(null)
    setPreview(null)
    try {
      const b64 = await fileToBase64(file)
      const res = await m1Api.importHsd({ filename: file.name, content_base64: b64 })
      setPreview(res)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file HSD')
    } finally {
      setIsUploading(false)
    }
  }

  const handleApply = () => {
    if (!preview) return
    const next: Record<string, number> = {}
    Object.entries(preview.price_overrides).forEach(([k, v]) => {
      const num = Number(v)
      if (Number.isFinite(num) && num > 0) {
        next[k] = num
      }
    })
    onApplyOverrides(next, preview.matched_count)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0F1115]">
                Import Harga Toko Lokal (HSD .xlsx / .csv)
              </h2>
              <p className="text-[11px] text-neutral-500">
                Gunakan daftar harga supplier langganan Anda untuk override harga Jakarta.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-[#0F1115]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={isDownloading}
              onClick={handleDownloadTemplate}
              className="flex items-center justify-center gap-2 rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3.5 text-xs font-semibold text-[#0F1115] transition hover:border-[#0F1115]"
            >
              {isDownloading ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
              ) : (
                <Download className="h-4 w-4 text-[#2563EB]" />
              )}
              1. Unduh Template HSD (.xlsx)
            </button>

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[#2563EB] bg-blue-50/40 px-4 py-3.5 text-xs font-semibold text-[#2563EB] transition hover:bg-blue-50">
              {isUploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              2. Upload Harga Toko (.xlsx/.csv)
              <input
                type="file"
                accept=".xlsx,.csv"
                className="hidden"
                onChange={(e) => void handleFileChange(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

          {preview && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2.5 text-xs">
                <span className="font-semibold text-[#0F1115]">{preview.filename}</span>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-700">
                    {preview.matched_count} cocok
                  </span>
                  <span className="rounded-full bg-neutral-200 px-2 py-0.5 font-medium text-neutral-600">
                    {preview.skipped_count} kosong dilewati
                  </span>
                  {preview.unmatched_rows.length > 0 && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                      {preview.unmatched_rows.length} tak dikenal
                    </span>
                  )}
                </div>
              </div>

              {preview.matched_lines.length > 0 && (
                <div className="max-h-64 overflow-auto rounded-xl border border-neutral-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-neutral-50 text-[11px] font-semibold text-neutral-500">
                      <tr className="border-b border-neutral-200">
                        <th className="px-3 py-2">Kode &amp; Item</th>
                        <th className="px-3 py-2 text-right">Baseline JKT</th>
                        <th className="px-3 py-2 text-right">Harga Toko</th>
                        <th className="px-3 py-2 text-right">Selisih</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {preview.matched_lines.map((ln) => {
                        const dp = Number(ln.delta_pct)
                        return (
                          <tr key={ln.resource_id}>
                            <td className="px-3 py-2">
                              <span className="font-mono text-[10px] font-bold text-[#2563EB]">
                                {ln.resource_id}
                              </span>
                              <p className="text-[11px] font-medium text-[#0F1115]">{ln.name}</p>
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[11px] text-neutral-500">
                              {formatIDR(ln.baseline_price)}/{ln.unit}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[11px] font-bold text-[#0F1115]">
                              {formatIDR(ln.local_price)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono text-[11px] font-semibold ${
                                dp > 0
                                  ? 'text-rose-600'
                                  : dp < 0
                                    ? 'text-emerald-700'
                                    : 'text-neutral-500'
                              }`}
                            >
                              {dp > 0 ? '+' : ''}
                              {ln.delta_pct}%
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-neutral-100 bg-neutral-50/70 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-neutral-200 bg-white px-4 py-2 text-xs font-semibold text-neutral-600 hover:text-[#0F1115]"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!preview || preview.matched_count === 0}
            onClick={handleApply}
            className="rounded-full bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
          >
            Terapkan {preview ? preview.matched_count : 0} Harga Toko
          </button>
        </div>
      </div>
    </div>
  )
}
