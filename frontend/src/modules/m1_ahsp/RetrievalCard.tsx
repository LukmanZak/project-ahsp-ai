import { AlertTriangle, Award, BookOpen, Check, Cpu, ShieldCheck } from 'lucide-react'
import type { AHSPSearchHit, HealthResponse, MatchDecision } from '../../api/m1Client'

interface RetrievalCardProps {
  queryText: string
  selectedHit: AHSPSearchHit
  alternatives: AHSPSearchHit[]
  decision?: MatchDecision
  health: HealthResponse | null
  onSelectAlternative: (hit: AHSPSearchHit) => void
}

export function RetrievalCard({
  queryText,
  selectedHit,
  alternatives,
  decision,
  health,
  onSelectAlternative,
}: RetrievalCardProps) {
  const { item, evidence } = selectedHit
  const bm25Pct = Math.min(100, Math.round(evidence.bm25_score * 100))
  const vecPct = Math.min(100, Math.round(evidence.vector_score * 100))
  const isLiveGemini = health?.llm_live_gemini ?? false
  const bench = health?.eval_benchmark

  return (
    <div className="space-y-5">
      {/* Plain-Language Architecture Explanation */}
      <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
        <p className="text-xs font-semibold text-blue-950">
          AI hanya mencarikan koefisien standar — tidak pernah menebak angka.
        </p>
        <p className="mt-1 text-xs leading-relaxed text-blue-900/75">
          Dari input <span className="font-semibold text-blue-950">&ldquo;{queryText}&rdquo;</span>,
          Hybrid RAG memilih standar{' '}
          <span className="font-mono font-semibold text-blue-950">{item.code}</span> melalui
          gabungan kecocokan kata kunci (BM25) dan makna (Vector).
        </p>
      </div>

      {/* 2-Tier Cascading Decision Gate */}
      {decision && (
        <div
          className={`rounded-xl border p-4 text-xs ${
            decision.status === 'needs_review'
              ? 'border-amber-200 bg-amber-50/70 text-amber-950'
              : 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              {decision.status === 'needs_review' ? (
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              )}
              {decision.tier === 'tier1_deterministic_pass' && 'Tier 1 · Deterministic Pass'}
              {decision.tier === 'tier2_llm_verifier' && 'Tier 2 · LLM Semantic Verified'}
              {decision.tier === 'tier2_offline_hitl' && 'Tier 2 · Perlu Konfirmasi (HITL)'}
            </span>
            <span className="rounded-md bg-white/80 px-2 py-0.5 font-mono text-[11px] text-slate-700">
              {decision.model_used}
            </span>
          </div>
          <p className="mt-1.5 leading-relaxed opacity-85">{decision.reason}</p>
        </div>
      )}

      {/* Engine Status & Verified RAG Benchmark */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-blue-600" />
          <span className="font-medium text-slate-700">
            Mode AI:{' '}
            <strong className="text-slate-900">
              {isLiveGemini ? 'Live Gemini API' : 'Local Hybrid (Zero-Key)'}
            </strong>
          </span>
        </div>
        {bench && (
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-700">
            <Award className="h-3.5 w-3.5" />
            Eval {bench.queries} query: Recall@1 {Math.round(bench.recall_at_1 * 100)}% · MRR{' '}
            {bench.mrr.toFixed(2)}
          </div>
        )}
      </div>

      {/* BM25 vs Vector Bars */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">Kecocokan Kata Kunci (BM25)</span>
            <span className="font-mono font-semibold text-slate-900">{bm25Pct}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-blue-600 transition-all"
              style={{ width: `${Math.max(5, bm25Pct)}%` }}
            />
          </div>
          <p className="mt-2 text-[11px] text-slate-400">Peringkat #{evidence.bm25_rank}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">Kecocokan Makna (Vector)</span>
            <span className="font-mono font-semibold text-slate-900">{vecPct}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-slate-800 transition-all"
              style={{ width: `${Math.max(5, vecPct)}%` }}
            />
          </div>
          <p className="mt-2 text-[11px] text-slate-400">Peringkat #{evidence.vector_rank}</p>
        </div>
      </div>

      {/* Citation & Matched Tokens */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
        <div className="flex items-center gap-2 font-medium text-slate-700">
          <BookOpen className="h-3.5 w-3.5 text-slate-400" />
          <span>{item.regulation_ref}</span>
        </div>
        {evidence.matched_tokens.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400">Kata kunci cocok:</span>
            {evidence.matched_tokens.map((tok) => (
              <span
                key={tok}
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700"
              >
                {tok}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Human-in-the-Loop Alternatives */}
      {alternatives.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-semibold text-slate-700">
            Kandidat standar lain (klik jika ingin mengganti)
          </h4>
          <div className="space-y-2">
            {alternatives.map((alt) => (
              <button
                key={alt.item.code}
                type="button"
                onClick={() => onSelectAlternative(alt)}
                className="group flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition hover:border-blue-400 hover:bg-blue-50/40"
              >
                <div className="min-w-0">
                  <span className="font-mono text-xs font-semibold text-blue-600">
                    {alt.item.code}
                  </span>
                  <p className="mt-0.5 truncate text-xs text-slate-700">{alt.item.name}</p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 group-hover:border-blue-600 group-hover:bg-blue-600 group-hover:text-white">
                  <Check className="h-3 w-3" />
                  Pilih
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
