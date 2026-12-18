import { useMemo, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, Grid, OrbitControls } from '@react-three/drei'
import { Box as BoxIcon, Info, Pause, Play, RotateCcw, X } from 'lucide-react'
import type { AHSPItem } from '../../api/m1Client'
import { getCategoryStyle } from './categoryMeta'
import { buildSpec, Model } from './Model3D'

export interface PreviewRow {
  id: string
  item: AHSPItem
  volume: number
  total?: string
  totalNumber?: number
  unitPrice?: string
  unitPriceNumber?: number
}

interface Preview3DModalProps {
  rows: PreviewRow[]
  initialId: string | null
  onClose: () => void
}

export default function Preview3DModal({ rows, initialId, onClose }: Preview3DModalProps) {
  const [activeId, setActiveId] = useState<string>(initialId ?? rows[0]?.id ?? '')
  const [autoRotate, setAutoRotate] = useState(true)
  const [resetKey, setResetKey] = useState(0)

  const active = rows.find((r) => r.id === activeId) ?? rows[0]
  const spec = useMemo(() => (active ? buildSpec(active.item, active.volume) : null), [active])

  if (!active || !spec) return null

  const maxDim = Math.max(spec.w, spec.h, spec.d)
  const scale = 6 / maxDim

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex h-full max-h-[760px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <BoxIcon className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Preview 3D Pekerjaan</h3>
              <p className="text-xs text-slate-400">Putar dengan drag, zoom dengan scroll</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Item list */}
          <aside className="max-h-40 shrink-0 overflow-y-auto border-b border-slate-100 p-3 md:max-h-none md:w-64 md:border-r md:border-b-0">
            <div className="space-y-1.5">
              {rows.map((r) => {
                const st = getCategoryStyle(r.item.category)
                const Icon = st.icon
                const isActive = r.id === active.id
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveId(r.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${
                      isActive
                        ? 'border-blue-300 bg-blue-50/70'
                        : 'border-transparent hover:bg-slate-50'
                    }`}
                  >
                    <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${st.bg} ${st.text}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-800">
                        {buildSpec(r.item, r.volume).title}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        {r.volume} {r.item.unit}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </aside>

          {/* 3D Canvas */}
          <div className="relative min-h-[320px] flex-1 bg-gradient-to-b from-slate-50 to-slate-200/70">
            <Canvas
              key={`${active.id}-${resetKey}`}
              shadows
              dpr={[1, 2]}
              camera={{ position: [8, 5.5, 9], fov: 40 }}
            >
              <hemisphereLight args={['#ffffff', '#cbd5e1', 0.7]} />
              <directionalLight
                position={[6, 10, 6]}
                intensity={1.4}
                castShadow
                shadow-mapSize={[1024, 1024]}
                shadow-camera-left={-10}
                shadow-camera-right={10}
                shadow-camera-top={10}
                shadow-camera-bottom={-10}
              />
              <group scale={scale}>
                <Model spec={spec} />
              </group>
              <ContactShadows position={[0, 0.001, 0]} opacity={0.35} scale={20} blur={2.4} far={6} />
              <Grid
                position={[0, -0.002, 0]}
                args={[40, 40]}
                cellSize={0.5}
                sectionSize={2.5}
                cellColor="#cbd5e1"
                sectionColor="#94a3b8"
                fadeDistance={28}
                infiniteGrid
              />
              <OrbitControls
                makeDefault
                autoRotate={autoRotate}
                autoRotateSpeed={1.2}
                target={[0, (spec.h * scale) / 2, 0]}
                maxPolarAngle={Math.PI / 2.05}
                minDistance={3}
                maxDistance={30}
              />
            </Canvas>

            {/* Floating controls */}
            <div className="absolute right-3 top-3 flex gap-1.5">
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs backdrop-blur transition hover:bg-white"
              >
                {autoRotate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {autoRotate ? 'Jeda putar' : 'Putar otomatis'}
              </button>
              <button
                type="button"
                onClick={() => setResetKey((k) => k + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs backdrop-blur transition hover:bg-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset kamera
              </button>
            </div>

            {/* Info card */}
            <div className="absolute bottom-3 left-3 max-w-sm rounded-xl border border-white/60 bg-white/80 px-4 py-3 shadow-sm backdrop-blur-md">
              <p className="font-mono text-[11px] font-semibold text-blue-600">{active.item.code}</p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900">{spec.title}</p>
              <p className="mt-0.5 font-mono text-xs text-slate-600">{spec.dimsLabel}</p>
              {active.total && (
                <p className="mt-1 font-mono text-xs font-semibold text-emerald-700">{active.total}</p>
              )}
            </div>
          </div>
        </div>

        {/* Footer disclaimer */}
        <div className="flex items-start gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-[11px] text-slate-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span>
            Ilustrasi parametrik dari jenis pekerjaan &amp; volume, bukan gambar teknik. Dimensi dihitung dari
            volume dengan asumsi proporsi umum; model yang sangat panjang/lebar dipotong untuk tampilan.
            {spec.note ? ` ${spec.note}` : ''}
          </span>
        </div>
      </div>
    </div>
  )
}
