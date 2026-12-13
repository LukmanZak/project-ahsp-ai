import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Search, X } from 'lucide-react'
import type { AHSPItem } from '../../api/m1Client'
import { getCategoryStyle } from './categoryMeta'

interface CatalogModalProps {
  catalog: AHSPItem[]
  onSelect: (item: AHSPItem) => void
  onClose: () => void
}

const PAGE_SIZE = 6

export function CatalogModal({ catalog, onSelect, onClose }: CatalogModalProps) {
  const [query, setQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua')
  const [page, setPage] = useState(1)

  const categories = useMemo(() => {
    const uniq = Array.from(new Set(catalog.map((c) => c.category)))
    return ['Semua', ...uniq]
  }, [catalog])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return catalog.filter((item) => {
      if (selectedCategory !== 'Semua' && item.category !== selectedCategory) return false
      if (!q) return true
      return (
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.aliases.some((a) => a.toLowerCase().includes(q))
      )
    })
  }, [catalog, query, selectedCategory])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Katalog Standar AHSP PUPR
            </h3>
            <p className="text-xs text-slate-500">
              Pilih pekerjaan untuk ditambahkan ke daftar RAB ({filtered.length} tersedia)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search */}
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(1)
            }}
            placeholder="Cari pekerjaan (mis. beton K-250, bata merah, granit, baja ringan)..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        {/* Category Filter Pills */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setSelectedCategory(cat)
                setPage(1)
              }}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat.replace('Pekerjaan ', '')}
            </button>
          ))}
        </div>

        {/* Paginated Results */}
        <div className="mt-4 min-h-[300px] space-y-2">
          {pageItems.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Tidak ada item AHSP yang cocok dengan pencarianmu.
            </div>
          ) : (
            pageItems.map((item) => {
              const style = getCategoryStyle(item.category)
              const Icon = style.icon
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => onSelect(item)}
                  className="group flex w-full items-center justify-between gap-3 rounded-xl border border-slate-100 bg-white px-3.5 py-2.5 text-left transition hover:border-blue-300 hover:bg-blue-50/40"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${style.bg} ${style.text}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-blue-600">
                          {item.code}
                        </span>
                        <span className="text-[11px] text-slate-400">per {item.unit}</span>
                      </div>
                      <p className="truncate text-xs font-medium text-slate-800">{item.name}</p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition group-hover:border-blue-600 group-hover:bg-blue-600 group-hover:text-white">
                    <Plus className="h-3 w-3" />
                    Tambah
                  </span>
                </button>
              )
            })
          )}
        </div>

        {/* Clean Pagination Footer */}
        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
          <span>
            Halaman <strong className="text-slate-800">{safePage}</strong> dari {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Berikutnya
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
