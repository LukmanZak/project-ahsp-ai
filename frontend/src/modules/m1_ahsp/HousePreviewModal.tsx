import { useEffect, useMemo, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, Grid, OrbitControls } from '@react-three/drei'
import {
  Building2,
  Camera,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  Home,
  Info,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Sunset,
  X,
} from 'lucide-react'
import type { PreviewRow } from './Preview3DModal'
import {
  buildConfig,
  getFootprint,
  House,
  STAGES,
  type StageId,
  type ViewLayer,
} from './HouseScene3D'

type CameraPreset = 'iso' | 'front' | 'top'
type MoodMode = 'day' | 'sunset'

/* ---------------- modal ---------------- */

interface HouseModalProps {
  rows: PreviewRow[]
  grandTotal?: string
  onClose: () => void
}

export default function HousePreviewModal({ rows, grandTotal, onClose }: HouseModalProps) {
  const cfg = useMemo(() => buildConfig(rows), [rows])
  const present = useMemo(() => STAGES.filter((s) => cfg.stageCounts[s.id] > 0), [cfg])
  const n = present.length

  const [stories, setStories] = useState<1 | 2>(cfg.defaultStories)
  const [viewLayer, setViewLayer] = useState<ViewLayer>('full')
  const [progress, setProgress] = useState(Math.max(n, 1))
  const [playing, setPlaying] = useState(false)
  const [autoRotate, setAutoRotate] = useState(true)
  const [mood, setMood] = useState<MoodMode>('day')
  const [camPreset, setCamPreset] = useState<CameraPreset>('iso')
  const [resetKey, setResetKey] = useState(0)

  // Sync default story count if rows change
  useEffect(() => {
    setStories(cfg.defaultStories)
    setViewLayer('full')
  }, [cfg.defaultStories])

  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => {
      setProgress((p) => {
        if (p >= n) {
          setPlaying(false)
          return p
        }
        return p + 1
      })
    }, 1000)
    return () => clearInterval(t)
  }, [playing, n])

  const { W, D } = useMemo(() => getFootprint(cfg.floorArea, stories), [cfg.floorArea, stories])

  const visible = (id: StageId) => {
    const idx = present.findIndex((s) => s.id === id)
    return idx !== -1 && idx < progress
  }

  const current = present[Math.min(progress, n) - 1]
  const maxSide = Math.max(W, D)
  const isTwoStory = stories === 2
  const camMult = isTwoStory ? 1.24 : 1.0

  const cameraPos: [number, number, number] =
    camPreset === 'front'
      ? [0.4, isTwoStory ? 4.4 : 3.2, (maxSide * 1.9 + 3.5) * camMult]
      : camPreset === 'top'
        ? [0, (maxSide * 1.85 + 4.2) * (isTwoStory ? 1.15 : 1), 2.3]
        : [
            (maxSide * 1.35 + 3.2) * camMult,
            (maxSide * 0.78 + 2.8) * (isTwoStory ? 1.35 : 1),
            (maxSide * 1.48 + 3.4) * camMult,
          ]

  const isSunset = mood === 'sunset'
  const targetY = isTwoStory && viewLayer !== 'floor1' ? 2.9 : 1.55

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex h-full max-h-[820px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              {isTwoStory ? <Building2 className="h-4 w-4" /> : <Home className="h-4 w-4" />}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Preview Hasil Jadi · Rumah {stories} Lantai
              </h3>
              <p className="text-xs text-slate-400">
                Miniatur 3D lengkap dengan perabot dari {rows.length} item RAB ({n}/9 tahap aktif)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* 1 Lantai / 2 Lantai Switcher */}
            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setStories(1)
                  if (viewLayer === 'floor2') setViewLayer('floor1')
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                  stories === 1 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Home className="h-3.5 w-3.5" />
                1 Lantai
              </button>
              <button
                type="button"
                onClick={() => {
                  setStories(2)
                  setViewLayer('full')
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                  stories === 2 ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Building2 className="h-3.5 w-3.5" />
                2 Lantai
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Stage list */}
          <aside className="max-h-44 shrink-0 overflow-y-auto border-b border-slate-100 p-3 md:max-h-none md:w-60 md:border-r md:border-b-0">
            <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Tahap pembangunan
            </p>
            <div className="space-y-1">
              {STAGES.map((s) => {
                const count = cfg.stageCounts[s.id]
                const idx = present.findIndex((p) => p.id === s.id)
                const isPresent = idx !== -1
                const shown = isPresent && idx < progress
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={!isPresent}
                    onClick={() => {
                      setPlaying(false)
                      setProgress(idx + 1)
                    }}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      !isPresent ? 'cursor-default opacity-45' : 'hover:bg-slate-50'
                    } ${current?.id === s.id ? 'bg-emerald-50/70 ring-1 ring-emerald-200' : ''}`}
                  >
                    {shown ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-800">{s.label}</p>
                      <p className="text-[11px] text-slate-400">
                        {isPresent ? `${count} item di RAB` : 'Belum ada di RAB'}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </aside>

          {/* 3D ArchViz Canvas */}
          <div
            className={`relative min-h-[360px] flex-1 transition-colors duration-500 ${
              isSunset
                ? 'bg-gradient-to-b from-slate-800 via-amber-900/40 to-orange-200/70'
                : 'bg-gradient-to-b from-sky-100/80 via-slate-50 to-slate-200/70'
            }`}
          >
            <Canvas
              key={`${W}-${D}-${stories}-${camPreset}-${resetKey}`}
              shadows
              dpr={[1, 2]}
              camera={{ position: cameraPos, fov: 38 }}
            >
              <hemisphereLight
                args={[
                  isSunset ? '#fed7aa' : '#ffffff',
                  isSunset ? '#475569' : '#cbd5e1',
                  isSunset ? 0.55 : 0.85,
                ]}
              />
              <directionalLight
                position={isSunset ? [-12, 9, 10] : [12, 18, 10]}
                color={isSunset ? '#fdba74' : '#fffdf8'}
                intensity={isSunset ? 1.8 : 1.55}
                castShadow
                shadow-mapSize={[2048, 2048]}
                shadow-bias={-0.0004}
                shadow-camera-left={-16}
                shadow-camera-right={16}
                shadow-camera-top={16}
                shadow-camera-bottom={-16}
              />
              <directionalLight
                position={[-8, 6, -8]}
                color={isSunset ? '#93c5fd' : '#e0f2fe'}
                intensity={isSunset ? 0.45 : 0.35}
              />

              <House
                W={W}
                D={D}
                stories={stories}
                cfg={cfg}
                visible={visible}
                viewLayer={viewLayer}
                sunset={isSunset}
              />

              <ContactShadows position={[0, -0.34, 0.45]} opacity={0.35} scale={36} blur={2.4} far={12} />
              <Grid
                position={[0, -0.35, 0]}
                args={[75, 75]}
                cellSize={1}
                sectionSize={5}
                cellColor={isSunset ? '#64748b' : '#cbd5e1'}
                sectionColor="#94a3b8"
                fadeDistance={46}
                infiniteGrid
              />
              <OrbitControls
                makeDefault
                autoRotate={autoRotate}
                autoRotateSpeed={0.75}
                target={[0, targetY, 0.3]}
                maxPolarAngle={Math.PI / 2.04}
                minDistance={4.5}
                maxDistance={52}
              />
            </Canvas>

            {/* Top-Right Controls */}
            <div className="absolute right-3 top-3 flex flex-wrap justify-end gap-1.5">
              {/* Camera presets */}
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white/90 p-0.5 text-[11px] font-medium text-slate-700 shadow-xs backdrop-blur">
                {(
                  [
                    ['iso', 'Perspektif'],
                    ['front', 'Fasad'],
                    ['top', 'Denah'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setCamPreset(id)
                      if (id === 'top') {
                        setViewLayer((prev) =>
                          prev === 'full' ? (isTwoStory ? 'floor2' : 'floor1') : prev,
                        )
                        setAutoRotate(false)
                      } else if (id === 'front') {
                        setViewLayer('full')
                        setAutoRotate(false)
                      }
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition ${
                      camPreset === id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {id === 'iso' && <Camera className="h-3 w-3" />}
                    {label}
                  </button>
                ))}
              </div>

              {/* Cutaway switcher: 2-story gets Utuh | Lt. 2 | Lt. 1, 1-story gets Buka/Tutup */}
              {isTwoStory ? (
                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white/90 p-0.5 text-[11px] font-medium text-slate-700 shadow-xs backdrop-blur">
                  <Layers className="mx-1.5 h-3 w-3 text-slate-400" />
                  {(
                    [
                      ['full', 'Utuh'],
                      ['floor2', 'Lt. 2'],
                      ['floor1', 'Lt. 1'],
                    ] as const
                  ).map(([layer, label]) => (
                    <button
                      key={layer}
                      type="button"
                      onClick={() => setViewLayer(layer)}
                      className={`rounded-md px-2 py-1 transition ${
                        viewLayer === layer
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setViewLayer((v) => (v === 'full' ? 'floor1' : 'full'))}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs backdrop-blur transition hover:bg-white"
                >
                  {viewLayer === 'full' ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {viewLayer === 'full' ? 'Buka atap & plafon' : 'Tutup atap & plafon'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setMood((m) => (m === 'day' ? 'sunset' : 'day'))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs backdrop-blur transition hover:bg-white"
              >
                {isSunset ? (
                  <>
                    <Sun className="h-3.5 w-3.5 text-amber-500" />
                    Siang
                  </>
                ) : (
                  <>
                    <Sunset className="h-3.5 w-3.5 text-orange-500" />
                    Senja
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs backdrop-blur transition hover:bg-white"
              >
                {autoRotate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {autoRotate ? 'Jeda' : 'Putar'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setCamPreset('iso')
                  setViewLayer('full')
                  setResetKey((k) => k + 1)
                }}
                title="Reset kamera"
                className="inline-flex items-center rounded-lg border border-slate-200 bg-white/90 p-1.5 text-slate-700 shadow-xs backdrop-blur transition hover:bg-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Top-Left Architectural Spec Card */}
            <div className="absolute left-3 top-3 max-w-[235px] rounded-xl border border-white/60 bg-white/85 px-3.5 py-2.5 shadow-sm backdrop-blur-md">
              <p className="text-xs font-bold text-slate-900">
                Miniatur Rumah {stories} Lantai
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                ± {W.toFixed(1)} × {D.toFixed(1)} m · {(W * D * stories).toFixed(0)} m² ({stories} Lt)
              </p>
              {grandTotal && (
                <p className="mt-1 font-mono text-xs font-semibold text-emerald-700">
                  {grandTotal}
                </p>
              )}
            </div>

            {/* Bottom Construction Progress Bar */}
            <div className="absolute inset-x-3 bottom-3 rounded-xl border border-white/60 bg-white/88 px-4 py-3 shadow-sm backdrop-blur-md">
              {n === 0 ? (
                <p className="text-xs text-slate-500">
                  Belum ada pekerjaan yang dapat divisualisasikan. Tambahkan item atau pilih preset rumah.
                </p>
              ) : (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (playing) {
                        setPlaying(false)
                      } else {
                        setProgress(progress >= n ? 1 : progress)
                        setPlaying(true)
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                  >
                    {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {playing ? 'Jeda' : 'Putar pembangunan'}
                  </button>
                  <input
                    type="range"
                    min={1}
                    max={n}
                    step={1}
                    value={Math.min(progress, n)}
                    onChange={(e) => {
                      setPlaying(false)
                      setProgress(Number(e.target.value))
                    }}
                    className="h-1.5 w-full cursor-pointer accent-emerald-600"
                  />
                  <span className="shrink-0 text-xs font-medium text-slate-700">
                    {Math.min(progress, n)}/{n} · {current?.label}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-[11px] text-slate-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span>
            Visualisasi arsitektur konseptual dari item RAB yang aktif (bukan gambar kerja/DED).
            {isTwoStory
              ? ' Gunakan Utuh · Lt. 2 · Lt. 1 atau Denah untuk mengintip interior meja makan, dapur, ruang tamu, tangga & kamar di tiap lantai.'
              : ' Klik Denah atau Buka atap & plafon untuk melihat interior meja makan, dapur, ruang tamu, meja kerja & kamar tidur.'}
          </span>
        </div>
      </div>
    </div>
  )
}
