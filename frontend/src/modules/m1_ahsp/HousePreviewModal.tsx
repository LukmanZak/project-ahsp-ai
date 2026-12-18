import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, Grid, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import {
  ArrowLeftRight,
  Building2,
  Calculator,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Compass,
  DoorOpen,
  Droplets,
  Eye,
  EyeOff,
  Footprints,
  Home,
  Info,
  Layers,
  Loader2,
  MousePointerClick,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Sunset,
  X,
  Zap,
} from 'lucide-react'
import type { AHSPItem } from '../../api/m1Client'
import { formatIDR } from '../../utils/format'
import type { PreviewRow } from './Preview3DModal'
import {
  buildMepSyncItems,
  getElementCostSummary,
  getQuickSwapOptions,
  INSPECT_ELEMENT_META,
  type InspectableElementId,
  type MepSyncItem,
} from './costInspector'
import {
  buildConfig,
  House,
  STAGES,
  type StageId,
  type ViewLayer,
} from './HouseScene3D'
import {
  EYE_HEIGHT_CROUCH,
  EYE_HEIGHT_STAND,
  getFootprint,
  getRoomPresets,
  ORBIT_FOV,
} from './houseLayout'
import { type DoorId, FirstPersonController, type FpsHudState } from './FirstPersonController'
import { computePlumbingRoutes, type PlumbingFilter } from './PlumbingSystem3D'
import { computeElectricalRoutes, type ElectricalFilter } from './ElectricalSystem3D'

type CameraPreset = 'iso' | 'front' | 'top' | 'fps'
type MoodMode = 'day' | 'sunset'

interface OrbitRigProps {
  cameraPos: [number, number, number]
  targetY: number
  autoRotate: boolean
  syncKey: string
}

function OrbitRig({ cameraPos, targetY, autoRotate, syncKey }: OrbitRigProps) {
  const { camera } = useThree()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const controlsRef = useRef<any>(null)

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = ORBIT_FOV
      camera.near = 0.1
      camera.far = 200
      camera.updateProjectionMatrix()
    }
    camera.position.set(cameraPos[0], cameraPos[1], cameraPos[2])
    if (controlsRef.current) {
      controlsRef.current.target.set(0, targetY, 0.3)
      controlsRef.current.update()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncKey])

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      autoRotate={autoRotate}
      autoRotateSpeed={0.75}
      target={[0, targetY, 0.3]}
      maxPolarAngle={Math.PI / 2.04}
      minDistance={4.5}
      maxDistance={52}
    />
  )
}

/* ---------------- modal ---------------- */

interface HouseModalProps {
  rows: PreviewRow[]
  catalog?: AHSPItem[]
  grandTotal?: string
  grandTotalNumber?: number
  isRecalculating?: boolean
  onSwapRowItem?: (rowId: string, newItem: AHSPItem) => void
  onUpdateRowVolume?: (rowId: string, volume: number) => void
  onFocusRowInRab?: (rowId: string) => void
  onSyncMepToRab?: (items: MepSyncItem[]) => void
  onClose: () => void
}

export default function HousePreviewModal({
  rows,
  catalog = [],
  grandTotal,
  grandTotalNumber = 0,
  isRecalculating = false,
  onSwapRowItem,
  onUpdateRowVolume,
  onFocusRowInRab,
  onSyncMepToRab,
  onClose,
}: HouseModalProps) {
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
  const [showStageSidebar, setShowStageSidebar] = useState(false)

  // Unified MEP (Air & Listrik) highlight state
  const [mepPanelOpen, setMepPanelOpen] = useState(false)
  const [showPlumbing, setShowPlumbing] = useState(false)
  const [plumbingFilter, setPlumbingFilter] = useState<PlumbingFilter>('all')
  const [showElectrical, setShowElectrical] = useState(false)
  const [electricalFilter, setElectricalFilter] = useState<ElectricalFilter>('all')
  const [plumbingXRay, setPlumbingXRay] = useState(true)
  const [plumbingArrows, setPlumbingArrows] = useState(true)
  const [mepSyncNotice, setMepSyncNotice] = useState<string | null>(null)

  // Interactive 3D Cost Inspector (Mini 5D-BIM) state
  const [selectedElement, setSelectedElement] = useState<InspectableElementId | null>(null)
  const [hoveredElement, setHoveredElement] = useState<InspectableElementId | null>(null)
  const [swapFeedback, setSwapFeedback] = useState<{ beforeTotal: number; toLabel: string } | null>(null)

  // FPS Walkthrough state
  const [mainDoorOpen, setMainDoorOpen] = useState(false)
  const [backTerraceDoorOpen, setBackTerraceDoorOpen] = useState(false)
  const [balconyDoorOpen, setBalconyDoorOpen] = useState(false)
  const [backBalconyDoorOpen, setBackBalconyDoorOpen] = useState(false)
  const [isPointerLocked, setIsPointerLocked] = useState(false)
  const [showTouchPad, setShowTouchPad] = useState(false)
  const [teleportTarget, setTeleportTarget] = useState<{ id: string; seq: number } | null>(null)
  const [fpsHud, setFpsHud] = useState<FpsHudState>({
    zone: 'Teras Depan',
    floor: 1,
    crouched: false,
    nearDoor: 'main',
    aimedElement: null,
  })
  const touchMoveRef = useRef({ forward: 0, right: 0 })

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

  // Escape closes modal only when NOT in FPS mode (browser uses Escape to unlock pointer)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && camPreset !== 'fps') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [camPreset, onClose])

  const { W, D } = useMemo(() => getFootprint(cfg.floorArea, stories), [cfg.floorArea, stories])
  const roomPresets = useMemo(() => getRoomPresets(W, D, stories), [W, D, stories])
  const plumbingSummary = useMemo(
    () => computePlumbingRoutes(W, D, stories).summary,
    [W, D, stories],
  )
  const electricalSummary = useMemo(
    () => computeElectricalRoutes(W, D, stories).summary,
    [W, D, stories],
  )
  const activeMepSyncItems = useMemo(
    () =>
      buildMepSyncItems({
        includePlumbing: showPlumbing,
        includeElectrical: showElectrical,
        stories,
        plumbingSummary,
        electricalSummary,
      }),
    [showPlumbing, showElectrical, stories, plumbingSummary, electricalSummary],
  )
  const activeSummary = useMemo(
    () =>
      selectedElement
        ? getElementCostSummary(selectedElement, rows, grandTotalNumber)
        : null,
    [selectedElement, rows, grandTotalNumber],
  )

  const isXrayActive = (showPlumbing || showElectrical) && plumbingXRay

  const handleToggleFpsXRay = useCallback(() => {
    const currentlyXray = (showPlumbing || showElectrical) && plumbingXRay
    if (currentlyXray) {
      setPlumbingXRay(false)
    } else {
      setPlumbingXRay(true)
      if (!showPlumbing && !showElectrical) {
        setShowPlumbing(true)
        setShowElectrical(true)
      }
      setSelectedElement((prev) =>
        prev === 'plumbing' || prev === 'elektrikal' ? prev : null,
      )
    }
  }, [showPlumbing, showElectrical, plumbingXRay])

  const triggerMepSync = useCallback(
    (items: MepSyncItem[], label: string) => {
      if (!onSyncMepToRab || items.length === 0) return
      onSyncMepToRab(items)
      setMepSyncNotice(`${items.length} item ${label} tersinkron ke RAB`)
      window.setTimeout(() => setMepSyncNotice(null), 3000)
    },
    [onSyncMepToRab],
  )

  const handleHoverElement = useCallback((id: InspectableElementId) => {
    setHoveredElement(id)
  }, [])

  const handleUnhoverElement = useCallback((id: InspectableElementId) => {
    setHoveredElement((prev) => (prev === id ? null : prev))
  }, [])

  const handleSelectElement = useCallback((id: InspectableElementId) => {
    setSelectedElement((prev) => (prev === id ? null : id))
    setSwapFeedback(null)
  }, [])

  const swapDelta =
    swapFeedback && !isRecalculating && grandTotalNumber > 0
      ? grandTotalNumber - swapFeedback.beforeTotal
      : null

  const visible = useCallback(
    (id: StageId) => {
      const idx = present.findIndex((s) => s.id === id)
      return idx !== -1 && idx < progress
    },
    [present, progress],
  )

  const current = present[Math.min(progress, n) - 1]
  const maxSide = Math.max(W, D)
  const isTwoStory = stories === 2
  const camMult = isTwoStory ? 1.24 : 1.0

  const orbitCameraPos: [number, number, number] =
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
  const isFps = camPreset === 'fps'
  const targetY = isTwoStory && viewLayer !== 'floor1' ? 2.9 : 1.55

  useEffect(() => {
    document.body.style.cursor = !isFps && hoveredElement ? 'pointer' : 'auto'
    return () => {
      document.body.style.cursor = 'auto'
    }
  }, [isFps, hoveredElement])

  const enterFpsMode = useCallback(() => {
    setCamPreset('fps')
    setViewLayer('full')
    setAutoRotate(false)
    setPlaying(false)
    setMainDoorOpen(true)
    setBackTerraceDoorOpen(true)
    setBalconyDoorOpen(true)
    setBackBalconyDoorOpen(true)
    setTeleportTarget((prev) => ({ id: 'porch', seq: (prev?.seq ?? 0) + 1 }))
  }, [])

  const exitFpsMode = useCallback(() => {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock()
      } catch {
        // Ignore
      }
    }
    setCamPreset('iso')
    setMainDoorOpen(false)
    setBackTerraceDoorOpen(false)
    setBalconyDoorOpen(false)
    setBackBalconyDoorOpen(false)
    setResetKey((k) => k + 1)
  }, [])

  const handleToggleDoor = useCallback((door: DoorId) => {
    if (door === 'main') setMainDoorOpen((v) => !v)
    else if (door === 'backTerrace') setBackTerraceDoorOpen((v) => !v)
    else if (door === 'balcony') setBalconyDoorOpen((v) => !v)
    else setBackBalconyDoorOpen((v) => !v)
  }, [])

  const setPadMove = (forward: number, right: number) => {
    touchMoveRef.current.forward = forward
    touchMoveRef.current.right = right
  }

  const eyeLabel = fpsHud.crouched
    ? `${EYE_HEIGHT_CROUCH.toFixed(2).replace('.', ',')} m (jongkok)`
    : `${EYE_HEIGHT_STAND.toFixed(2).replace('.', ',')} m`

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs sm:p-6"
      onClick={() => {
        if (!isPointerLocked) onClose()
      }}
    >
      <div
        className="flex h-full max-h-[820px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              {isFps ? (
                <Footprints className="h-4 w-4" />
              ) : isTwoStory ? (
                <Building2 className="h-4 w-4" />
              ) : (
                <Home className="h-4 w-4" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {isFps
                  ? `Tur Virtual (POV Manusia) · Rumah ${stories} Lantai`
                  : `Studio 3D Interaktif · Rumah ${stories} Lantai`}
              </h3>
              <p className="text-xs text-slate-500">
                {isFps ? (
                  <>
                    Skala 1:1 ({W.toFixed(1)} × {D.toFixed(1)} m) · Mata {eyeLabel}
                    {grandTotal && (
                      <span className="ml-2 font-mono font-semibold text-emerald-700">
                        · {grandTotal}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    ± {W.toFixed(1)} × {D.toFixed(1)} m · {(W * D * stories).toFixed(0)} m² ({stories} Lt) ·{' '}
                    {rows.length} item RAB
                    {grandTotal && (
                      <span className="ml-2 font-mono font-semibold text-emerald-700">
                        · {grandTotal}
                      </span>
                    )}
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isFps && (
              <button
                type="button"
                onClick={() => setShowStageSidebar((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                  showStageSidebar
                    ? 'border-blue-300 bg-blue-50 text-[#2563EB]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
                title="Tampilkan / sembunyikan daftar tahap pembangunan"
              >
                {showStageSidebar ? (
                  <PanelLeftClose className="h-3.5 w-3.5" />
                ) : (
                  <PanelLeftOpen className="h-3.5 w-3.5" />
                )}
                <span>Tahap ({n}/9)</span>
              </button>
            )}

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

        {/* Dedicated Clean Toolbar Bar (no canvas overlap) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/75 px-4 py-2">
          {/* Camera presets + Masuk (FPS) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-medium text-slate-700 shadow-2xs">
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
                    if (isFps) {
                      setMainDoorOpen(false)
                      setBackTerraceDoorOpen(false)
                      setBalconyDoorOpen(false)
                      setBackBalconyDoorOpen(false)
                    }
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
              <button
                type="button"
                onClick={() => (isFps ? exitFpsMode() : enterFpsMode())}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                  isFps
                    ? 'bg-[#2563EB] text-white shadow-2xs'
                    : 'text-[#2563EB] hover:bg-blue-50'
                }`}
              >
                <Footprints className="h-3 w-3" />
                Masuk (FPS)
              </button>
            </div>

            {!isFps ? (
              isTwoStory ? (
                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-medium text-slate-700 shadow-2xs">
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
                >
                  {viewLayer === 'full' ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {viewLayer === 'full' ? 'Buka atap & plafon' : 'Tutup atap & plafon'}
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={handleToggleFpsXRay}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold shadow-2xs transition ${
                  isXrayActive
                    ? 'border-[#2563EB] bg-[#2563EB] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
                title="Bidik jalur Air & Listrik menembus dinding (tombol X)"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>{isXrayActive ? 'X-Ray MEP Aktif [X]' : 'X-Ray MEP [X]'}</span>
              </button>
            )}
          </div>

          {/* Right Controls: Air & Listrik, Mood, Rotate, Reset */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (mepPanelOpen) {
                  setMepPanelOpen(false)
                  setShowPlumbing(false)
                  setShowElectrical(false)
                } else {
                  setMepPanelOpen(true)
                  setPlumbingXRay(true)
                  if (!showPlumbing && !showElectrical) {
                    setShowPlumbing(true)
                  }
                  if (!isFps) setViewLayer('full')
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold shadow-2xs transition ${
                mepPanelOpen || showPlumbing || showElectrical
                  ? 'border-sky-500 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Droplets
                className={`h-3.5 w-3.5 ${showPlumbing ? 'text-sky-400' : mepPanelOpen ? 'text-slate-300' : 'text-sky-500'}`}
              />
              <Zap
                className={`-ml-0.5 h-3.5 w-3.5 ${showElectrical ? 'text-amber-400' : mepPanelOpen ? 'text-slate-300' : 'text-amber-500'}`}
              />
              <span>
                {showPlumbing && showElectrical
                  ? 'Air + Listrik'
                  : showElectrical
                    ? 'Listrik'
                    : showPlumbing
                      ? 'Air'
                      : 'Air & Listrik'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMood((m) => (m === 'day' ? 'sunset' : 'day'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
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

            {!isFps && (
              <>
                <button
                  type="button"
                  onClick={() => setAutoRotate((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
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
                  className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 shadow-2xs transition hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Collapsible Stage list (hidden by default for clean viewport & hidden in FPS) */}
          <aside
            className={`max-h-44 shrink-0 overflow-y-auto border-b border-slate-100 p-3 md:max-h-none md:w-56 md:border-r md:border-b-0 ${
              isFps || !showStageSidebar ? 'hidden' : ''
            }`}
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Tahap pembangunan
              </p>
              <button
                type="button"
                onClick={() => setShowStageSidebar(false)}
                className="rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                title="Sembunyikan panel tahap"
              >
                <PanelLeftClose className="h-3.5 w-3.5" />
              </button>
            </div>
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
                      setSelectedElement(s.id)
                      setSwapFeedback(null)
                    }}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      !isPresent ? 'cursor-default opacity-45' : 'hover:bg-slate-50'
                    } ${
                      selectedElement === s.id
                        ? 'bg-blue-50/80 ring-1 ring-blue-300'
                        : current?.id === s.id
                          ? 'bg-emerald-50/70 ring-1 ring-emerald-200'
                          : ''
                    }`}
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
            className={`relative min-h-[380px] flex-1 select-none transition-colors duration-500 ${
              isSunset
                ? 'bg-gradient-to-b from-slate-800 via-amber-900/40 to-orange-200/70'
                : 'bg-gradient-to-b from-sky-100/80 via-slate-50 to-slate-200/70'
            }`}
          >
            <Canvas
              key={`${W.toFixed(2)}-${D.toFixed(2)}-${stories}-${resetKey}`}
              shadows
              dpr={[1, 2]}
              camera={{ position: orbitCameraPos, fov: ORBIT_FOV }}
              onPointerMissed={() => {
                if (!isFps) setSelectedElement(null)
              }}
            >
              {isFps && <ambientLight intensity={isSunset ? 0.24 : 0.34} />}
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
                mainDoorOpen={mainDoorOpen}
                backTerraceDoorOpen={backTerraceDoorOpen}
                balconyDoorOpen={balconyDoorOpen}
                backBalconyDoorOpen={backBalconyDoorOpen}
                fpsActive={isFps}
                showPlumbing={showPlumbing}
                plumbingFilter={plumbingFilter}
                showElectrical={showElectrical}
                electricalFilter={electricalFilter}
                plumbingXRay={plumbingXRay}
                plumbingArrows={plumbingArrows}
                inspectEnabled={true}
                mepOnlyInspect={isXrayActive}
                selectedElement={selectedElement}
                hoveredElement={isFps ? fpsHud.aimedElement : hoveredElement}
                onHoverElement={handleHoverElement}
                onUnhoverElement={handleUnhoverElement}
                onSelectElement={handleSelectElement}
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

              {isFps ? (
                <FirstPersonController
                  W={W}
                  D={D}
                  stories={stories}
                  hasWalls={visible('dinding')}
                  tiled={visible('lantai')}
                  mainDoorOpen={mainDoorOpen}
                  backTerraceDoorOpen={backTerraceDoorOpen}
                  balconyDoorOpen={balconyDoorOpen}
                  backBalconyDoorOpen={backBalconyDoorOpen}
                  teleportTarget={teleportTarget}
                  touchMoveRef={touchMoveRef}
                  onLockChange={setIsPointerLocked}
                  onHudUpdate={setFpsHud}
                  onToggleDoor={handleToggleDoor}
                  mepOnlyInspect={isXrayActive}
                  onToggleXRay={handleToggleFpsXRay}
                  onInspectElement={(el) => {
                    setSelectedElement(el)
                    setSwapFeedback(null)
                  }}
                />
              ) : (
                <OrbitRig
                  cameraPos={orbitCameraPos}
                  targetY={targetY}
                  autoRotate={autoRotate}
                  syncKey={`${camPreset}-${stories}-${resetKey}`}
                />
              )}
            </Canvas>

            {/* Top-Left Compact HUD (FPS Location / X-Ray Indicator & Optional Utility Panel) */}
            <div className="pointer-events-none absolute left-3 top-3 flex max-w-[275px] flex-col gap-2">
              {isFps && (
                <div className="inline-flex flex-col gap-0.5 rounded-xl border border-white/70 bg-white/90 px-3 py-2 shadow-sm backdrop-blur-md">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                    <p className="text-xs font-bold text-slate-900">{fpsHud.zone}</p>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                      Lt.{fpsHud.floor}
                    </span>
                  </div>
                  {isXrayActive && (
                    <p className="text-[10px] font-semibold text-[#2563EB]">
                      Mode X-Ray: bidik langsung Air &amp; Listrik
                    </p>
                  )}
                </div>
              )}

              {mepPanelOpen && (
                <div className="pointer-events-auto max-h-[62vh] overflow-y-auto rounded-xl border border-slate-200/90 bg-white/94 p-2.5 shadow-md backdrop-blur-md">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-900">
                      Jalur Utilitas 3D
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPlumbingXRay((v) => !v)}
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition ${
                          plumbingXRay
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        X-Ray
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlumbingArrows((v) => !v)}
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition ${
                          plumbingArrows
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        Panah
                      </button>
                    </div>
                  </div>

                  {/* Primary toggles: Air, Listrik, or Both */}
                  <div className="mt-2 grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={() => setShowPlumbing((v) => !v)}
                      className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-semibold transition ${
                        showPlumbing
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <Droplets className="h-3 w-3" />
                      Air
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowElectrical((v) => !v)}
                      className={`inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-semibold transition ${
                        showElectrical
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <Zap className="h-3 w-3" />
                      Listrik
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const bothOn = showPlumbing && showElectrical
                        setShowPlumbing(!bothOn)
                        setShowElectrical(!bothOn)
                      }}
                      className={`rounded-md px-1.5 py-1 text-[10px] font-semibold transition ${
                        showPlumbing && showElectrical
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      Keduanya
                    </button>
                  </div>

                  {/* Water Sub-Filters & Legend */}
                  {showPlumbing && (
                    <div className="mt-2 border-t border-slate-100 pt-2">
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            ['all', 'Semua', 'bg-slate-900 text-white'],
                            ['clean', 'Bersih', 'bg-sky-600 text-white'],
                            ['grey', 'Bekas', 'bg-emerald-600 text-white'],
                            ['black', 'Kotor', 'bg-orange-600 text-white'],
                          ] as const
                        ).map(([id, label, activeCls]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setPlumbingFilter(id)}
                            className={`rounded-md px-1.5 py-1 text-[10px] font-semibold transition ${
                              plumbingFilter === id
                                ? activeCls
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-[10px] text-slate-600">
                        {(plumbingFilter === 'all' || plumbingFilter === 'clean') && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full bg-sky-500" />
                              Air Bersih (PDAM → Toren)
                            </span>
                            <span className="font-mono font-semibold text-slate-800">
                              ±{Math.round(plumbingSummary.cleanMeters)} m&apos;
                            </span>
                          </div>
                        )}
                        {(plumbingFilter === 'all' || plumbingFilter === 'grey') && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full bg-emerald-500" />
                              Air Bekas (Bak Kontrol → Got)
                            </span>
                            <span className="font-mono font-semibold text-slate-800">
                              ±{Math.round(plumbingSummary.greyMeters)} m&apos;
                            </span>
                          </div>
                        )}
                        {(plumbingFilter === 'all' || plumbingFilter === 'black') && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full bg-orange-500" />
                              Air Kotor (Bio Septic)
                            </span>
                            <span className="font-mono font-semibold text-slate-800">
                              ±{Math.round(plumbingSummary.blackMeters)} m&apos;
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Electrical Sub-Filters & Legend */}
                  {showElectrical && (
                    <div className="mt-2 border-t border-slate-100 pt-2">
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            ['all', 'Semua', 'bg-slate-900 text-white'],
                            ['lighting', 'Lampu', 'bg-amber-500 text-white'],
                            ['socket', 'Outlet', 'bg-purple-600 text-white'],
                            ['heavy', 'AC/Pmp', 'bg-rose-600 text-white'],
                          ] as const
                        ).map(([id, label, activeCls]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setElectricalFilter(id)}
                            className={`rounded-md px-1.5 py-1 text-[10px] font-semibold transition ${
                              electricalFilter === id
                                ? activeCls
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-[10px] text-slate-600">
                        {(electricalFilter === 'all' || electricalFilter === 'lighting') && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full bg-amber-400" />
                              Lampu ({electricalSummary.lampPoints} ttk)
                            </span>
                            <span className="font-mono font-semibold text-slate-800">
                              ±{Math.round(electricalSummary.lightingMeters)} m&apos;
                            </span>
                          </div>
                        )}
                        {(electricalFilter === 'all' || electricalFilter === 'socket') && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full bg-purple-600" />
                              Stop Kontak ({electricalSummary.socketPoints} ttk)
                            </span>
                            <span className="font-mono font-semibold text-slate-800">
                              ±{Math.round(electricalSummary.socketMeters)} m&apos;
                            </span>
                          </div>
                        )}
                        {(electricalFilter === 'all' || electricalFilter === 'heavy') && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 rounded-full bg-rose-500" />
                              AC &amp; Pompa ({electricalSummary.acPoints} AC)
                            </span>
                            <span className="font-mono font-semibold text-slate-800">
                              ±{Math.round(electricalSummary.heavyMeters)} m&apos;
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Feature 2: Auto-Sync 3D MEP Estimate to Active RAB */}
                  {onSyncMepToRab && activeMepSyncItems.length > 0 && (
                    <div className="mt-2.5 border-t border-slate-100 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          triggerMepSync(
                            activeMepSyncItems,
                            showPlumbing && showElectrical
                              ? 'Air & Listrik'
                              : showElectrical
                                ? 'Listrik'
                                : 'Air',
                          )
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-xs transition hover:bg-blue-700"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>
                          {showPlumbing && showElectrical
                            ? `Masukkan Air & Listrik (${activeMepSyncItems.length} item)`
                            : showElectrical
                              ? `Masukkan Listrik ke RAB (${activeMepSyncItems.length} item)`
                              : `Masukkan Air ke RAB (${activeMepSyncItems.length} item)`}
                        </span>
                      </button>
                      {mepSyncNotice ? (
                        <p className="mt-1 text-center text-[10px] font-semibold text-emerald-600">
                          ✓ {mepSyncNotice}
                        </p>
                      ) : (
                        <p className="mt-1 text-center text-[10px] text-slate-400">
                          Hitung otomatis ke AHSP PUPR (Zero LLM Math)
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Subtle Hover Indicator in Orbit Mode */}
            {!isFps && hoveredElement && !selectedElement && (
              <div className="pointer-events-none absolute bottom-16 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-blue-200 bg-white/94 px-3 py-1 text-[11px] font-semibold text-slate-800 shadow-sm backdrop-blur-md">
                <MousePointerClick className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>
                  Klik <span className="text-[#2563EB]">{INSPECT_ELEMENT_META[hoveredElement].label}</span>{' '}
                  untuk cek biaya
                </span>
              </div>
            )}

            {/* Interactive 3D Cost Inspector Floating Card (Mini 5D-BIM) */}
            {activeSummary && (
              <div
                className="pointer-events-auto absolute right-3 top-3 z-20 flex max-h-[62vh] w-[330px] max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-2xl border border-slate-200/95 bg-white/96 shadow-xl backdrop-blur-md"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${activeSummary.meta.dotColor}`} />
                      <h4 className="truncate text-xs font-bold text-slate-900">
                        {activeSummary.meta.label}
                      </h4>
                      <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                        {activeSummary.rows.length} item
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[10px] text-slate-400">
                      {activeSummary.meta.subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedElement(null)
                      setSwapFeedback(null)
                    }}
                    className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    title="Tutup Cost Inspector"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {isFps && isPointerLocked && (
                  <div className="border-b border-blue-100 bg-blue-50/90 px-3.5 py-1.5 text-[10px] font-semibold text-[#2563EB]">
                    Tekan [CTRL] untuk munculkan kursor &amp; klik tombol
                  </div>
                )}

                {/* Element Subtotal & Swap Delta Summary */}
                <div className="border-b border-slate-100 bg-slate-50/80 px-3.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                        Subtotal Elemen
                      </p>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {activeSummary.rows.length > 0
                            ? formatIDR(activeSummary.subtotalNumber)
                            : 'Rp 0'}
                        </span>
                        {isRecalculating && (
                          <Loader2 className="h-3 w-3 animate-spin text-[#2563EB]" />
                        )}
                      </div>
                    </div>
                    {activeSummary.rows.length > 0 && grandTotalNumber > 0 && (
                      <div className="text-right">
                        <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#2563EB]">
                          {activeSummary.sharePct.toFixed(1)}% dari RAB
                        </span>
                      </div>
                    )}
                  </div>

                  {swapDelta !== null && Math.abs(swapDelta) >= 1 && (
                    <div
                      className={`mt-1.5 flex items-center justify-between rounded-lg border px-2 py-1 text-[10px] font-semibold ${
                        swapDelta < 0
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-amber-200 bg-amber-50 text-amber-700'
                      }`}
                    >
                      <span>Diganti ke {swapFeedback?.toLabel}</span>
                      <span className="font-mono">
                        {swapDelta < 0
                          ? `Hemat ${formatIDR(Math.abs(swapDelta))}`
                          : `+ ${formatIDR(swapDelta)}`}
                      </span>
                    </div>
                  )}
                </div>

                {/* Matched RAB Lines + Inline Volume + Quick Swap */}
                <div className="flex-1 space-y-2 overflow-y-auto p-3">
                  {activeSummary.rows.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-4 text-center">
                      <p className="text-xs font-semibold text-slate-700">
                        Belum ada item di RAB aktif
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {selectedElement === 'plumbing' || selectedElement === 'elektrikal'
                          ? 'Sinkronkan langsung panjang pipa/kabel & titik instalasi 3D ini ke RAB aktif.'
                          : `Tambahkan pekerjaan ${activeSummary.meta.label.toLowerCase()} lewat Mandor atau Katalog AHSP untuk menghitung biayanya.`}
                      </p>
                      {onSyncMepToRab &&
                        (selectedElement === 'plumbing' || selectedElement === 'elektrikal') && (
                          <button
                            type="button"
                            onClick={() => {
                              const syncItems = buildMepSyncItems({
                                includePlumbing: selectedElement === 'plumbing',
                                includeElectrical: selectedElement === 'elektrikal',
                                stories,
                                plumbingSummary,
                                electricalSummary,
                              })
                              triggerMepSync(
                                syncItems,
                                selectedElement === 'plumbing' ? 'Air' : 'Listrik',
                              )
                            }}
                            className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-blue-700"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>
                              Masukkan Estimasi{' '}
                              {selectedElement === 'plumbing' ? 'Air' : 'Listrik'} ke RAB
                            </span>
                          </button>
                        )}
                    </div>
                  ) : (
                    activeSummary.rows.map((row) => {
                      const swapOptions = getQuickSwapOptions(row.item.code, catalog)
                      return (
                        <div
                          key={row.id}
                          className="rounded-xl border border-slate-200/80 bg-white p-2.5 shadow-2xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#2563EB]">
                                {row.item.code}
                              </span>
                              <p className="mt-1 line-clamp-2 text-[11px] font-semibold leading-snug text-slate-800">
                                {row.item.name}
                              </p>
                            </div>
                            {onFocusRowInRab && (
                              <button
                                type="button"
                                onClick={() => onFocusRowInRab(row.id)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] font-semibold text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-[#2563EB]"
                                title="Buka analisa koefisien AHSP"
                              >
                                <Calculator className="h-3 w-3" />
                                Analisa
                              </button>
                            )}
                          </div>

                          {/* Unit Price + Inline Volume + Line Subtotal */}
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                            <div className="flex items-center gap-1.5">
                              {onUpdateRowVolume ? (
                                <input
                                  type="number"
                                  min={0.01}
                                  step={0.5}
                                  value={row.volume}
                                  onChange={(e) => {
                                    const next = Number(e.target.value)
                                    if (Number.isFinite(next) && next > 0) {
                                      setSwapFeedback(null)
                                      onUpdateRowVolume(row.id, next)
                                    }
                                  }}
                                  className="w-16 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono text-[11px] font-semibold text-slate-900 focus:border-[#2563EB] focus:outline-none"
                                />
                              ) : (
                                <span className="font-mono text-[11px] font-semibold text-slate-900">
                                  {row.volume}
                                </span>
                              )}
                              <span className="font-mono text-[10px] text-slate-400">
                                {row.item.unit}
                              </span>
                              {row.unitPrice && (
                                <span className="font-mono text-[10px] text-slate-400">
                                  × {row.unitPrice}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[11px] font-bold text-slate-900">
                              {row.total ?? '—'}
                            </span>
                          </div>

                          {/* 2-Way Quick Swap Material Pills */}
                          {swapOptions.length >= 2 && onSwapRowItem && (
                            <div className="mt-2 border-t border-slate-100 pt-2">
                              <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                                <ArrowLeftRight className="h-3 w-3 text-[#2563EB]" />
                                <span>Quick Swap Material (Zero LLM Math)</span>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {swapOptions.map((opt) => {
                                  const isCurrent = opt.code === row.item.code
                                  return (
                                    <button
                                      key={opt.code}
                                      type="button"
                                      disabled={isCurrent}
                                      onClick={() => {
                                        setSwapFeedback({
                                          beforeTotal: grandTotalNumber,
                                          toLabel: opt.shortLabel,
                                        })
                                        onSwapRowItem(row.id, opt.item)
                                      }}
                                      className={`rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                                        isCurrent
                                          ? 'bg-[#2563EB] text-white shadow-2xs'
                                          : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-[#2563EB]'
                                      }`}
                                    >
                                      {opt.shortLabel}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )}

            {/* FPS Center Crosshair, Unlocked Hint, & Door Prompt */}
            {isFps && (
              <>
                {isPointerLocked && (
                  <div className="pointer-events-none absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-900/60 bg-white/95 shadow-xs" />
                )}

                {!isPointerLocked && (
                  <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-slate-200/80 bg-white/92 px-3 py-1 text-[11px] font-medium text-slate-700 shadow-xs backdrop-blur-md">
                    Klik layar untuk kontrol mouse penuh · atau geser (drag) untuk menoleh
                  </div>
                )}

                {fpsHud.nearDoor && (
                  <div className="pointer-events-none absolute left-1/2 top-[56%] -translate-x-1/2 rounded-full border border-slate-200 bg-slate-900/85 px-3 py-1 text-xs font-semibold text-white shadow-md backdrop-blur">
                    Tekan [E] untuk{' '}
                    {fpsHud.nearDoor === 'main'
                      ? mainDoorOpen
                        ? 'tutup Pintu Depan'
                        : 'buka Pintu Depan'
                      : fpsHud.nearDoor === 'backTerrace'
                        ? backTerraceDoorOpen
                          ? 'tutup Pintu Teras Blkg'
                          : 'buka Pintu Teras Blkg'
                        : fpsHud.nearDoor === 'balcony'
                          ? balconyDoorOpen
                            ? 'tutup Pintu Balkon Depan'
                            : 'buka Pintu Balkon Depan'
                          : backBalconyDoorOpen
                            ? 'tutup Pintu Balkon Blkg'
                            : 'buka Pintu Balkon Blkg'}
                  </div>
                )}

                {fpsHud.aimedElement && (
                  <div
                    className={`pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-full border border-blue-200/90 bg-white/94 px-3 py-1 text-[11px] font-semibold text-slate-800 shadow-sm backdrop-blur-md ${
                      fpsHud.nearDoor ? 'top-[63%]' : 'top-[56%]'
                    }`}
                  >
                    <span className="text-[#2563EB]">
                      {INSPECT_ELEMENT_META[fpsHud.aimedElement].label}
                    </span>{' '}
                    · Klik / [I] cek biaya
                  </div>
                )}

                {/* Optional Touch / Mouse D-Pad */}
                {showTouchPad && (
                  <div className="absolute bottom-20 right-3 z-20 grid grid-cols-3 gap-1 rounded-2xl border border-white/70 bg-white/90 p-1.5 shadow-md backdrop-blur-md">
                    <div />
                    <button
                      type="button"
                      onPointerDown={() => setPadMove(1, 0)}
                      onPointerUp={() => setPadMove(0, 0)}
                      onPointerLeave={() => setPadMove(0, 0)}
                      onPointerCancel={() => setPadMove(0, 0)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 active:bg-[#2563EB] active:text-white"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <div />
                    <button
                      type="button"
                      onPointerDown={() => setPadMove(0, -1)}
                      onPointerUp={() => setPadMove(0, 0)}
                      onPointerLeave={() => setPadMove(0, 0)}
                      onPointerCancel={() => setPadMove(0, 0)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 active:bg-[#2563EB] active:text-white"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => setPadMove(-1, 0)}
                      onPointerUp={() => setPadMove(0, 0)}
                      onPointerLeave={() => setPadMove(0, 0)}
                      onPointerCancel={() => setPadMove(0, 0)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 active:bg-[#2563EB] active:text-white"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onPointerDown={() => setPadMove(0, 1)}
                      onPointerUp={() => setPadMove(0, 0)}
                      onPointerLeave={() => setPadMove(0, 0)}
                      onPointerCancel={() => setPadMove(0, 0)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 active:bg-[#2563EB] active:text-white"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </>
            )}

            {/* Bottom Bar: FPS Teleport & Door Controls OR Construction Progress Slider */}
            <div className="absolute inset-x-3 bottom-3 rounded-xl border border-white/60 bg-white/90 px-3.5 py-2.5 shadow-sm backdrop-blur-md">
              {isFps ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0">
                    <span className="inline-flex shrink-0 items-center gap-1 pr-1 text-[11px] font-semibold text-slate-400">
                      <Compass className="h-3.5 w-3.5" />
                      Lt.1:
                    </span>
                    {roomPresets
                      .filter((rp) => rp.floor === 1)
                      .map((rp) => (
                        <button
                          key={rp.id}
                          type="button"
                          onClick={() =>
                            setTeleportTarget((prev) => ({ id: rp.id, seq: (prev?.seq ?? 0) + 1 }))
                          }
                          className="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-[#2563EB]"
                        >
                          {rp.label}
                        </button>
                      ))}
                    {isTwoStory && (
                      <>
                        <span className="shrink-0 pl-1.5 pr-1 text-[11px] font-semibold text-emerald-600">
                          Lt.2:
                        </span>
                        {roomPresets
                          .filter((rp) => rp.floor === 2)
                          .map((rp) => (
                            <button
                              key={rp.id}
                              type="button"
                              onClick={() =>
                                setTeleportTarget((prev) => ({ id: rp.id, seq: (prev?.seq ?? 0) + 1 }))
                              }
                              className="shrink-0 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50/50 px-2 py-1 text-[11px] font-medium text-emerald-800 transition hover:border-emerald-400 hover:bg-emerald-100"
                            >
                              {rp.label}
                            </button>
                          ))}
                      </>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const allOpen =
                          mainDoorOpen && backTerraceDoorOpen && balconyDoorOpen && backBalconyDoorOpen
                        const next = !allOpen
                        setMainDoorOpen(next)
                        setBackTerraceDoorOpen(next)
                        setBalconyDoorOpen(next)
                        setBackBalconyDoorOpen(next)
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
                    >
                      <DoorOpen className="h-3.5 w-3.5 text-[#2563EB]" />
                      {mainDoorOpen ? 'Tutup Pintu' : 'Buka Pintu'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowTouchPad((v) => !v)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        showTouchPad
                          ? 'border-blue-300 bg-blue-50 text-[#2563EB]'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      D-Pad
                    </button>

                    <button
                      type="button"
                      onClick={exitFpsMode}
                      className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-800"
                    >
                      Keluar FPS
                    </button>
                  </div>
                </div>
              ) : n === 0 ? (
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
            {isFps
              ? 'Kontrol FPS: W/A/S/D berjalan · Shift lari · C jongkok · E pintu · X mode X-Ray · Klik / [I] cek biaya · CTRL / ESC munculkan kursor.'
              : isTwoStory
                ? 'Klik elemen bangunan di 3D untuk cek rincian biaya & Quick Swap material (Zero LLM Math). Gunakan Tahap di kanan atas bila perlu.'
                : 'Klik elemen bangunan di 3D untuk cek rincian biaya & Quick Swap material (Zero LLM Math). Klik Masuk (FPS) untuk berjalan di dalam bangunan.'}
          </span>
        </div>
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent
}
