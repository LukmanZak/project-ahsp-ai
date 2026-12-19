import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, Grid, OrbitControls, PerformanceMonitor } from '@react-three/drei'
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
  CloudRain,
  Compass,
  DoorOpen,
  Droplets,
  Eye,
  EyeOff,
  Footprints,
  Home,
  Info,
  Layers,
  Lightbulb,
  LightbulbOff,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  MousePointerClick,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Sunrise,
  Sunset,
  Wind,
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
import { LightingEnvironment3D } from './LightingEnvironment3D'
import {
  COMPASS_OPTIONS,
  computeActiveLightingPower,
  computeEnvironmentSnapshot,
  createAllZones,
  createDefaultLightingState,
  formatClockHour,
  getActiveTimePreset,
  isDuskOrNight,
  LAMP_KELVIN_META,
  LIGHT_ZONES,
  mapFpsZoneToLightZone,
  resolveHouseLighting,
  TIME_PRESETS,
  type LampKelvin,
  type LightingControlState,
  type LightZoneId,
} from './lightingSimulation'
import {
  computeWindSimulation,
  createDefaultWindState,
  WIND_DIR_PRESETS,
  WIND_SPEED_PRESETS,
  type WindControlState,
  type WindSide,
} from './windSimulation'
import {
  computeRainAnalytics,
  createDefaultRainState,
  RAIN_INTENSITY_META,
  type RainControlState,
  type RainIntensity,
  type WetDisplayMode,
} from './rainSimulation'

type CameraPreset = 'iso' | 'front' | 'top' | 'fps'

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
  const [lightingState, setLightingState] = useState<LightingControlState>(() =>
    createDefaultLightingState(),
  )
  const [lightPanelOpen, setLightPanelOpen] = useState(false)
  const [timeLapsePlaying, setTimeLapsePlaying] = useState(false)
  const prevIsDuskRef = useRef<boolean>(isDuskOrNight(12.5))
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

  // Interactive 3D Cost Inspector (Mini 5D-BIM) state — opt-in OFF by default to keep scene clean
  const [inspectMode, setInspectMode] = useState(false)
  const [selectedElement, setSelectedElement] = useState<InspectableElementId | null>(null)
  const [hoveredElement, setHoveredElement] = useState<InspectableElementId | null>(null)
  const [swapFeedback, setSwapFeedback] = useState<{ beforeTotal: number; toLabel: string } | null>(null)

  // Wind & Cross-Ventilation simulation state
  const [windState, setWindState] = useState<WindControlState>(() => createDefaultWindState())
  const [windPanelOpen, setWindPanelOpen] = useState(false)

  // Rain simulation state
  const [rainState, setRainState] = useState<RainControlState>(() => createDefaultRainState())
  const [rainPanelOpen, setRainPanelOpen] = useState(false)
  const [showRainInfo, setShowRainInfo] = useState(false)

  // Fullscreen modal state
  const modalContainerRef = useRef<HTMLDivElement | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [canvasDpr, setCanvasDpr] = useState(1.5)

  // Compact (i) info toggles to keep floating panels ultra-clean
  const [showWindInfo, setShowWindInfo] = useState(false)
  const [showLightInfo, setShowLightInfo] = useState(false)
  const [showHeaderHelp, setShowHeaderHelp] = useState(false)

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

  // Sync fullscreenchange listener with native browser Fullscreen API
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const toggleFullscreen = useCallback(async () => {
    if (!isFullscreen) {
      try {
        if (modalContainerRef.current?.requestFullscreen) {
          await modalContainerRef.current.requestFullscreen()
          setIsFullscreen(true)
          return
        }
      } catch {
        // Fallback to CSS edge-to-edge fullscreen if browser blocks native fullscreen
      }
      setIsFullscreen(true)
    } else {
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen()
        }
      } catch {
        // Ignore
      }
      setIsFullscreen(false)
    }
  }, [isFullscreen])

  const handleCloseModal = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {
        // Ignore
      })
    }
    setIsFullscreen(false)
    onClose()
  }, [onClose])

  // Escape closes modal only when NOT in FPS mode and NOT in fullscreen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && camPreset !== 'fps' && !isFullscreen && !document.fullscreenElement) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [camPreset, isFullscreen, onClose])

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

  const isFps = camPreset === 'fps'
  const rainFactor = rainState.enabled ? RAIN_INTENSITY_META[rainState.intensity].cloudFactor : 0
  const envSnapshot = useMemo(
    () => computeEnvironmentSnapshot(lightingState.hour, lightingState.compass, isFps, rainFactor),
    [lightingState.hour, lightingState.compass, isFps, rainFactor],
  )
  const houseLighting = useMemo(
    () => resolveHouseLighting(lightingState, envSnapshot),
    [lightingState, envSnapshot],
  )
  const activeTimePreset = getActiveTimePreset(lightingState.hour)
  const lightingPower = useMemo(
    () => computeActiveLightingPower(lightingState, stories),
    [lightingState, stories],
  )
  const isSunset = envSnapshot.duskFactor > 0.45
  const windResult = useMemo(
    () =>
      windState.enabled
        ? computeWindSimulation(W, D, stories, windState, {
            main: mainDoorOpen,
            backTerrace: backTerraceDoorOpen,
            balcony: balconyDoorOpen,
            backBalcony: backBalconyDoorOpen,
          })
        : null,
    [W, D, stories, windState, mainDoorOpen, backTerraceDoorOpen, balconyDoorOpen, backBalconyDoorOpen],
  )
  const rainAnalytics = useMemo(
    () =>
      rainState.enabled
        ? computeRainAnalytics(
            W,
            D,
            stories,
            rainState,
            windState.angleDeg,
            {
              main: mainDoorOpen,
              backTerrace: backTerraceDoorOpen,
              balcony: balconyDoorOpen,
              backBalcony: backBalconyDoorOpen,
            },
            windState.windowsOpen,
          )
        : null,
    [W, D, stories, rainState, windState.angleDeg, windState.windowsOpen, mainDoorOpen, backTerraceDoorOpen, balconyDoorOpen, backBalconyDoorOpen],
  )
  const targetY = isTwoStory && viewLayer !== 'floor1' ? 2.9 : 1.55

  // Smooth 24h time-lapse simulation
  useEffect(() => {
    if (!timeLapsePlaying) return
    const timer = window.setInterval(() => {
      setLightingState((prev) => {
        const nextHour = (prev.hour + 0.08) % 24
        const nowDusk = isDuskOrNight(nextHour)
        let nextMaster = prev.masterOn
        if (prev.autoDusk && nowDusk !== prevIsDuskRef.current) {
          nextMaster = nowDusk
        }
        prevIsDuskRef.current = nowDusk
        return { ...prev, hour: nextHour, masterOn: nextMaster }
      })
    }, 60)
    return () => window.clearInterval(timer)
  }, [timeLapsePlaying])

  const setHour = useCallback((nextHourRaw: number) => {
    const nextHour = ((nextHourRaw % 24) + 24) % 24
    setLightingState((prev) => {
      const nowDusk = isDuskOrNight(nextHour)
      let nextMaster = prev.masterOn
      if (prev.autoDusk) {
        nextMaster = nowDusk
      }
      prevIsDuskRef.current = nowDusk
      return { ...prev, hour: nextHour, masterOn: nextMaster }
    })
  }, [])

  const toggleMasterLights = useCallback(() => {
    setLightingState((prev) => {
      const nextMaster = !prev.masterOn
      const anyZoneOn = Object.values(prev.zones).some(Boolean)
      return {
        ...prev,
        autoDusk: false,
        masterOn: nextMaster,
        zones: nextMaster && !anyZoneOn ? createAllZones(true) : prev.zones,
      }
    })
  }, [])

  const toggleZoneLight = useCallback((zoneId: LightZoneId) => {
    setLightingState((prev) => {
      if (!prev.masterOn) {
        return {
          ...prev,
          autoDusk: false,
          masterOn: true,
          zones: { ...createAllZones(false), [zoneId]: true },
        }
      }
      const nextVal = !prev.zones[zoneId]
      const nextZones = { ...prev.zones, [zoneId]: nextVal }
      return {
        ...prev,
        autoDusk: false,
        zones: nextZones,
      }
    })
  }, [])

  useEffect(() => {
    document.body.style.cursor = !isFps && inspectMode && hoveredElement ? 'pointer' : 'auto'
    return () => {
      document.body.style.cursor = 'auto'
    }
  }, [isFps, inspectMode, hoveredElement])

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
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex items-center justify-center bg-slate-950 p-0'
          : 'fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs sm:p-6'
      }
      onClick={() => {
        if (!isPointerLocked && !isFullscreen) handleCloseModal()
      }}
    >
      <div
        ref={modalContainerRef}
        className={
          isFullscreen
            ? 'flex h-screen w-screen max-h-none max-w-none flex-col overflow-hidden rounded-none border-0 bg-white'
            : 'flex h-full max-h-[820px] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl'
        }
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
              <h2 className="text-sm font-semibold text-slate-900">
                {isFps
                  ? `Tur Virtual (POV Manusia) · Rumah ${stories} Lantai`
                  : `Studio 3D Interaktif · Rumah ${stories} Lantai`}
              </h2>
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
              <>
                <button
                  type="button"
                  onClick={() => setShowHeaderHelp((v) => !v)}
                  title="Panduan kontrol 3D"
                  aria-label="Panduan kontrol 3D"
                  className={`rounded-lg border p-1.5 transition ${
                    showHeaderHelp
                      ? 'border-blue-300 bg-blue-50 text-[#2563EB]'
                      : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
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
              </>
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
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh (Fullscreen)'}
              aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
              className={`rounded-lg border p-1.5 transition ${
                isFullscreen
                  ? 'border-blue-300 bg-blue-50 text-[#2563EB]'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700'
              }`}
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleCloseModal}
              aria-label="Tutup Studio 3D"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Dedicated Single-Row Clean Toolbar Bar */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto border-b border-slate-100 bg-slate-50/75 px-4 py-1.5">
          {/* Left: Camera presets + Floor Layer */}
          <div className="flex shrink-0 items-center gap-1.5">
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-medium text-slate-700 shadow-2xs">
              {(
                [
                  ['iso', 'Iso'],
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
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition ${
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
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 font-semibold transition ${
                  isFps
                    ? 'bg-[#2563EB] text-white shadow-2xs'
                    : 'text-[#2563EB] hover:bg-blue-50'
                }`}
              >
                <Footprints className="h-3 w-3" />
                FPS
              </button>
            </div>

            {!isFps ? (
              isTwoStory ? (
                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-medium text-slate-700 shadow-2xs">
                  <Layers className="mx-1 h-3 w-3 text-slate-400" />
                  {(
                    [
                      ['full', 'Utuh'],
                      ['floor2', 'Lt.2'],
                      ['floor1', 'Lt.1'],
                    ] as const
                  ).map(([layer, label]) => (
                    <button
                      key={layer}
                      type="button"
                      onClick={() => setViewLayer(layer)}
                      className={`whitespace-nowrap rounded-md px-2 py-1 transition ${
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
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
                >
                  {viewLayer === 'full' ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {viewLayer === 'full' ? 'Buka Atap' : 'Tutup Atap'}
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={handleToggleFpsXRay}
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-semibold shadow-2xs transition ${
                  isXrayActive
                    ? 'border-[#2563EB] bg-[#2563EB] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
                title="Bidik jalur Air & Listrik menembus dinding (tombol X)"
              >
                <Eye className="h-3 w-3" />
                <span>X-Ray [X]</span>
              </button>
            )}
          </div>

          {/* Right: Clean Single-Row Feature Controls */}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (mepPanelOpen) {
                  setMepPanelOpen(false)
                  setShowPlumbing(false)
                  setShowElectrical(false)
                } else {
                  setMepPanelOpen(true)
                  setLightPanelOpen(false)
                  setWindPanelOpen(false)
                  setRainPanelOpen(false)
                  setPlumbingXRay(true)
                  if (!showPlumbing && !showElectrical) {
                    setShowPlumbing(true)
                  }
                  if (!isFps) setViewLayer('full')
                }
              }}
              title="Jalur Pipa Air & Kabel Listrik 3D"
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold shadow-2xs transition ${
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
              <span>Utilitas</span>
            </button>

            {/* Compact Cahaya & Waktu Trigger */}
            <button
              type="button"
              onClick={() => {
                setLightPanelOpen((v) => !v)
                setMepPanelOpen(false)
                setWindPanelOpen(false)
                setRainPanelOpen(false)
              }}
              title="Simulasi cahaya Pagi/Siang/Sore/Malam & saklar per ruangan"
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold shadow-2xs transition ${
                lightPanelOpen
                  ? 'border-[#2563EB] bg-[#2563EB] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {activeTimePreset === 'morning' && (
                <Sunrise className={`h-3.5 w-3.5 ${lightPanelOpen ? 'text-amber-200' : 'text-amber-500'}`} />
              )}
              {activeTimePreset === 'noon' && (
                <Sun className={`h-3.5 w-3.5 ${lightPanelOpen ? 'text-yellow-200' : 'text-yellow-500'}`} />
              )}
              {activeTimePreset === 'sunset' && (
                <Sunset className={`h-3.5 w-3.5 ${lightPanelOpen ? 'text-orange-200' : 'text-orange-500'}`} />
              )}
              {activeTimePreset === 'night' && (
                <Moon className={`h-3.5 w-3.5 ${lightPanelOpen ? 'text-indigo-200' : 'text-indigo-500'}`} />
              )}
              <span>{TIME_PRESETS.find((t) => t.id === activeTimePreset)?.label}</span>
              <span className={`font-mono text-[10px] ${lightPanelOpen ? 'text-blue-100' : 'text-slate-400'}`}>
                {formatClockHour(lightingState.hour)}
              </span>
            </button>

            {/* 1-Click Master Lamp Switch */}
            <button
              type="button"
              onClick={toggleMasterLights}
              title={
                lightingState.masterOn
                  ? `Matikan semua lampu (${lightingPower.activePoints} titik nyala)`
                  : 'Nyalakan semua lampu rumah & taman'
              }
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-semibold shadow-2xs transition ${
                lightingState.masterOn
                  ? 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {lightingState.masterOn ? (
                <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
              ) : (
                <LightbulbOff className="h-3.5 w-3.5 text-slate-400" />
              )}
              <span>{lightingState.masterOn ? 'ON' : 'OFF'}</span>
            </button>

            {/* Wind & Cross-Ventilation Button */}
            <button
              type="button"
              onClick={() => {
                if (windPanelOpen) {
                  setWindPanelOpen(false)
                } else {
                  setWindPanelOpen(true)
                  setLightPanelOpen(false)
                  setMepPanelOpen(false)
                  setRainPanelOpen(false)
                  if (!windState.enabled) {
                    setWindState((prev) => ({ ...prev, enabled: true }))
                    setMainDoorOpen(true)
                    setBackTerraceDoorOpen(true)
                  }
                }
              }}
              title="Simulasi hembusan angin, ventilasi silang & pola tusuk sate"
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold shadow-2xs transition ${
                windState.enabled
                  ? 'border-cyan-500 bg-cyan-950 text-cyan-200 hover:bg-cyan-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Wind className={`h-3.5 w-3.5 ${windState.enabled ? 'text-cyan-400' : 'text-slate-400'}`} />
              <span>Angin</span>
            </button>

            {/* Rain Simulation Button */}
            <button
              type="button"
              onClick={() => {
                if (rainPanelOpen) {
                  setRainPanelOpen(false)
                } else {
                  setRainPanelOpen(true)
                  setLightPanelOpen(false)
                  setMepPanelOpen(false)
                  setWindPanelOpen(false)
                  if (!rainState.enabled) {
                    setRainState((prev) => ({ ...prev, enabled: true }))
                  }
                }
              }}
              title="Simulasi hujan biasa, lebat, hujan angin & peta area basah"
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold shadow-2xs transition ${
                rainState.enabled
                  ? rainState.intensity === 'storm'
                    ? 'border-indigo-500 bg-indigo-950 text-indigo-100 hover:bg-indigo-900'
                    : 'border-sky-600 bg-sky-600 text-white hover:bg-sky-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <CloudRain
                className={`h-3.5 w-3.5 ${
                  rainState.enabled
                    ? rainState.intensity === 'storm'
                      ? 'text-indigo-300'
                      : 'text-sky-100'
                    : 'text-slate-400'
                }`}
              />
              <span>Hujan</span>
              {rainState.enabled && rainState.intensity === 'storm' && (
                <span className="rounded bg-indigo-500/40 px-1 py-0.2 text-[9px] font-bold">
                  Badai
                </span>
              )}
            </button>

            {/* Opt-In Cost Inspector Mode */}
            <button
              type="button"
              onClick={() => {
                setInspectMode((prev) => {
                  const next = !prev
                  if (!next) {
                    setSelectedElement(null)
                    setHoveredElement(null)
                    setSwapFeedback(null)
                  }
                  return next
                })
              }}
              title="Aktifkan mode klik elemen 3D untuk cek biaya RAB"
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold shadow-2xs transition ${
                inspectMode
                  ? 'border-[#2563EB] bg-[#2563EB] text-white hover:bg-blue-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <MousePointerClick className="h-3.5 w-3.5" />
              <span>Biaya</span>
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
                    setRainState(createDefaultRainState())
                    setRainPanelOpen(false)
                    setResetKey((k) => k + 1)
                  }}
                  title="Reset kamera"
                  aria-label="Reset kamera"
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
                      setInspectMode(true)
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
              dpr={[1, canvasDpr]}
              gl={{
                antialias: true,
                powerPreference: 'high-performance',
                toneMapping: THREE.ACESFilmicToneMapping,
              }}
              camera={{ position: orbitCameraPos, fov: ORBIT_FOV }}
              onPointerMissed={() => {
                if (!isFps) setSelectedElement(null)
              }}
            >
              <PerformanceMonitor
                onDecline={() => setCanvasDpr(1)}
                onIncline={() => setCanvasDpr(1.5)}
              />
              <LightingEnvironment3D env={envSnapshot} />

              <House
                W={W}
                D={D}
                stories={stories}
                cfg={cfg}
                visible={visible}
                viewLayer={viewLayer}
                sunset={isSunset}
                lighting={houseLighting}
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
                showWind={windState.enabled}
                windResult={windResult}
                windSpeedMs={windState.speedMs}
                windXRay={windState.xrayWalls}
                rainState={rainState}
                rainAnalytics={rainAnalytics}
                windAngleDeg={windState.angleDeg}
                inspectEnabled={inspectMode}
                mepOnlyInspect={isXrayActive}
                selectedElement={inspectMode ? selectedElement : null}
                hoveredElement={inspectMode ? (isFps ? fpsHud.aimedElement : hoveredElement) : null}
                onHoverElement={handleHoverElement}
                onUnhoverElement={handleUnhoverElement}
                onSelectElement={handleSelectElement}
              />

              <ContactShadows
                key={`cs-${stories}-${progress}-${viewLayer}`}
                frames={1}
                resolution={256}
                position={[0, -0.34, 0.45]}
                opacity={envSnapshot.contactShadowOpacity}
                scale={36}
                blur={2.4}
                far={12}
              />
              <Grid
                position={[0, -0.35, 0]}
                args={[75, 75]}
                cellSize={1}
                sectionSize={5}
                cellColor={envSnapshot.gridCellColor}
                sectionColor={envSnapshot.gridSectionColor}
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
                  onToggleRoomLight={() => toggleZoneLight(mapFpsZoneToLightZone(fpsHud.zone))}
                  onToggleAllLights={toggleMasterLights}
                  inspectEnabled={inspectMode}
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

            {/* Top-Left Compact HUD — bounded above bottom timeline so panels NEVER overlap */}
            <div className="pointer-events-none absolute bottom-[68px] left-3 top-3 z-20 flex max-w-[276px] flex-col gap-2">
              {showHeaderHelp && (
                <div className="pointer-events-auto rounded-xl border border-slate-200 bg-white/95 p-2.5 text-[10.5px] leading-relaxed text-slate-600 shadow-lg backdrop-blur-md">
                  <div className="mb-1 flex items-center justify-between font-bold text-slate-900">
                    <span>Panduan Kontrol 3D</span>
                    <button
                      type="button"
                      onClick={() => setShowHeaderHelp(false)}
                      aria-label="Tutup panduan kontrol 3D"
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <p>
                    {isFps
                      ? 'W/A/S/D jalan · Shift lari · C jongkok · E pintu · L lampu ruang · Shift+L semua · X X-Ray.'
                      : 'Drag untuk putar · Scroll untuk zoom · Klik tombol Biaya bila ingin inspeksi harga elemen.'}
                  </p>
                </div>
              )}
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
                  <button
                    type="button"
                    onClick={() => toggleZoneLight(mapFpsZoneToLightZone(fpsHud.zone))}
                    className="pointer-events-auto mt-0.5 inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-amber-50 hover:text-amber-800"
                  >
                    <Lightbulb
                      className={`h-3 w-3 ${
                        houseLighting.activeZones[mapFpsZoneToLightZone(fpsHud.zone)]
                          ? 'text-amber-500'
                          : 'text-slate-400'
                      }`}
                    />
                    [L] Lampu{' '}
                    {houseLighting.activeZones[mapFpsZoneToLightZone(fpsHud.zone)] ? 'ON' : 'OFF'}
                    <span className="text-slate-400">· Shift+L semua</span>
                  </button>
                </div>
              )}

              {lightPanelOpen && (
                <div className="pointer-events-auto max-h-full w-[256px] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-lg backdrop-blur-md">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-900">Cahaya</span>
                      <span className="font-mono text-[10px] font-semibold text-[#2563EB]">
                        {formatClockHour(lightingState.hour)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setTimeLapsePlaying((p) => !p)}
                        title="Putar siklus 24 jam"
                        className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition ${
                          timeLapsePlaying
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {timeLapsePlaying ? (
                          <Pause className="h-2.5 w-2.5" />
                        ) : (
                          <Play className="h-2.5 w-2.5" />
                        )}
                        24j
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowLightInfo((v) => !v)}
                        title="Info & daya lampu"
                        aria-label="Info dan daya lampu"
                        className={`rounded p-0.5 transition ${
                          showLightInfo ? 'bg-blue-50 text-[#2563EB]' : 'text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setLightPanelOpen(false)}
                        aria-label="Tutup panel cahaya"
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {showLightInfo && (
                    <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50/70 px-2 py-1.5 text-[10px] leading-snug text-blue-900">
                      Daya aktif: <strong>{lightingPower.activePoints}/{lightingPower.totalPoints} titik</strong> (~{lightingPower.activeWatts}W). Di mode FPS tekan <strong>L</strong> untuk lampu ruangan.
                    </div>
                  )}

                  {/* Quick Time Presets */}
                  <div className="mt-2 grid grid-cols-4 gap-1">
                    {TIME_PRESETS.map((p) => {
                      const active = activeTimePreset === p.id
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setTimeLapsePlaying(false)
                            setHour(p.hour)
                          }}
                          className={`rounded-md border px-1 py-1 text-[10px] font-semibold transition ${
                            active
                              ? 'border-[#0F1115] bg-[#0F1115] text-white'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {p.label}
                        </button>
                      )
                    })}
                  </div>

                  {/* 24h Solar Slider */}
                  <div className="mt-2">
                    <input
                      type="range"
                      min={0}
                      max={24}
                      step={0.15}
                      value={lightingState.hour}
                      onChange={(e) => {
                        setTimeLapsePlaying(false)
                        setHour(Number(e.target.value))
                      }}
                      className="w-full accent-[#2563EB]"
                    />
                    <div className="flex justify-between font-mono text-[9px] text-slate-400">
                      <span>00</span>
                      <span>06</span>
                      <span>12</span>
                      <span>18</span>
                      <span>24</span>
                    </div>
                  </div>

                  {/* Compass Orientation */}
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-slate-500">Hadap</span>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                      {COMPASS_OPTIONS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          title={c.title}
                          onClick={() => setLightingState((p) => ({ ...p, compass: c.id }))}
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                            lightingState.compass === c.id
                              ? 'bg-[#0F1115] text-white'
                              : 'text-slate-500 hover:text-slate-900'
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Lamp Controls */}
                  <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={toggleMasterLights}
                        className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                          lightingState.masterOn
                            ? 'border-amber-400 bg-amber-50 text-amber-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {lightingState.masterOn ? 'Semua ON' : 'Semua OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLightingState((p) => {
                            const nextAuto = !p.autoDusk
                            return {
                              ...p,
                              autoDusk: nextAuto,
                              masterOn: nextAuto ? isDuskOrNight(p.hour) : p.masterOn,
                            }
                          })
                        }
                        className={`rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                          lightingState.autoDusk
                            ? 'border-blue-300 bg-blue-50 text-[#2563EB]'
                            : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                        }`}
                      >
                        Auto: {lightingState.autoDusk ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {/* Kelvin Color Temperature */}
                    <div className="grid grid-cols-3 gap-1">
                      {(['warm', 'neutral', 'cool'] as LampKelvin[]).map((k) => {
                        const meta = LAMP_KELVIN_META[k]
                        const active = lightingState.kelvin === k
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setLightingState((p) => ({ ...p, kelvin: k }))}
                            className={`flex items-center justify-center gap-1 rounded-lg border px-1 py-1 text-[10px] font-semibold transition ${
                              active
                                ? 'border-[#0F1115] bg-[#0F1115] text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className="h-2 w-2 rounded-full border border-black/10"
                              style={{ backgroundColor: meta.hex }}
                            />
                            {meta.kelvin}
                          </button>
                        )
                      })}
                    </div>

                    {/* Dimmer */}
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0.3}
                        max={1}
                        step={0.05}
                        value={lightingState.brightness}
                        onChange={(e) =>
                          setLightingState((p) => ({ ...p, brightness: Number(e.target.value) }))
                        }
                        className="w-full accent-amber-500"
                      />
                      <span className="w-8 shrink-0 text-right font-mono text-[10px] font-semibold text-slate-700">
                        {Math.round(lightingState.brightness * 100)}%
                      </span>
                    </div>

                    {/* Per-room Switches */}
                    <div className="grid grid-cols-2 gap-1">
                      {LIGHT_ZONES.filter((z) => stories === 2 || z.floor !== 2).map((z) => {
                        const isOn = houseLighting.activeZones[z.id]
                        return (
                          <button
                            key={z.id}
                            type="button"
                            onClick={() => toggleZoneLight(z.id)}
                            className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-[10px] font-medium transition ${
                              isOn
                                ? 'border-amber-300 bg-amber-50/90 text-amber-900'
                                : 'border-slate-200/80 bg-slate-50 text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                isOn ? 'bg-amber-400 shadow-[0_0_5px_#fbbf24]' : 'bg-slate-300'
                              }`}
                            />
                            <span className="truncate">{z.shortLabel}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}

              {windPanelOpen && (
                <div className="pointer-events-auto max-h-full w-[262px] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-lg backdrop-blur-md">
                  {/* Crisp Single-Line Header with Solid | X-Ray segmented toggle + (i) */}
                  <div className="flex items-center justify-between gap-1.5 border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-1.5">
                      <Wind className="h-3.5 w-3.5 shrink-0 text-cyan-600" />
                      <span className="whitespace-nowrap text-[11px] font-bold text-slate-900">
                        Angin
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setWindState((p) => ({ ...p, enabled: !p.enabled }))}
                        className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-bold transition ${
                          windState.enabled
                            ? 'bg-cyan-600 text-white'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {windState.enabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowWindInfo((v) => !v)}
                        title="Info legenda & analisis angin"
                        className={`rounded p-0.5 transition ${
                          showWindInfo ? 'bg-cyan-50 text-cyan-700' : 'text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setWindPanelOpen(false)}
                        aria-label="Tutup panel angin"
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Explicit Solid vs X-Ray Mode Switcher */}
                  <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100/80 p-0.5">
                    <button
                      type="button"
                      onClick={() => setWindState((p) => ({ ...p, xrayWalls: false }))}
                      className={`whitespace-nowrap rounded-md py-1 text-[10px] font-semibold transition ${
                        !windState.xrayWalls
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Solid
                    </button>
                    <button
                      type="button"
                      onClick={() => setWindState((p) => ({ ...p, xrayWalls: true }))}
                      className={`whitespace-nowrap rounded-md py-1 text-[10px] font-semibold transition ${
                        windState.xrayWalls
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      X-Ray
                    </button>
                  </div>

                  {/* Collapsible (i) Info Box */}
                  {showWindInfo && windResult && (
                    <div className="mt-2 space-y-1 rounded-lg border border-cyan-100 bg-cyan-50/70 px-2 py-1.5 text-[10px] leading-snug text-slate-700">
                      <div className="flex flex-wrap gap-x-2 gap-y-0.5 font-semibold">
                        <span className="text-blue-700">● Masuk</span>
                        <span className="text-emerald-700">● Dalam</span>
                        <span className="text-orange-700">● Keluar</span>
                        <span className="text-rose-600">● Lurus Cepat</span>
                      </div>
                      <p>
                        <strong>{windResult.analytics.grade}:</strong> {windResult.analytics.summaryNote}
                      </p>
                      {windResult.analytics.directDraftDetected && windResult.analytics.directDraftMessage && (
                        <p className="text-rose-700">{windResult.analytics.directDraftMessage}</p>
                      )}
                      {windResult.analytics.deadZones.length > 0 && (
                        <p className="text-amber-800">
                          Pengap: {windResult.analytics.deadZones.join(', ')}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Compact KPI Row */}
                  {windResult && (
                    <div className="mt-2 grid grid-cols-3 gap-1 text-center">
                      <div className="rounded-lg border border-slate-200/80 bg-slate-50 py-1">
                        <p className="text-[9px] font-semibold uppercase text-slate-400">Skor</p>
                        <p
                          className={`font-mono text-xs font-extrabold ${
                            windResult.analytics.score >= 75
                              ? 'text-emerald-600'
                              : windResult.analytics.directDraftDetected
                                ? 'text-rose-600'
                                : 'text-amber-600'
                          }`}
                        >
                          {windResult.analytics.score}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200/80 bg-slate-50 py-1">
                        <p className="text-[9px] font-semibold uppercase text-slate-400">ACH</p>
                        <p className="font-mono text-xs font-extrabold text-cyan-700">
                          {windResult.analytics.ach}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200/80 bg-slate-50 py-1">
                        <p className="text-[9px] font-semibold uppercase text-slate-400">In/Out</p>
                        <p className="font-mono text-xs font-extrabold text-slate-800">
                          <span className="text-blue-600">{windResult.analytics.inletCount}</span>
                          <span className="text-slate-300">/</span>
                          <span className="text-orange-600">{windResult.analytics.outletCount}</span>
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Compact 1-Line Tusuk Sate Pill */}
                  {windResult?.analytics.directDraftDetected && (
                    <div className="mt-2 flex items-center justify-between gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px]">
                      <span className="whitespace-nowrap font-bold text-rose-700">
                        ⚠️ Tusuk Sate
                      </span>
                      {backTerraceDoorOpen && (
                        <button
                          type="button"
                          onClick={() => setBackTerraceDoorOpen(false)}
                          className="whitespace-nowrap rounded bg-rose-600 px-1.5 py-0.5 text-[9.5px] font-semibold text-white hover:bg-rose-700"
                        >
                          Tutup Blk
                        </button>
                      )}
                    </div>
                  )}

                  {/* Compact 4x2 Direction Grid + Slider */}
                  <div className="mt-2.5 border-t border-slate-100 pt-2">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
                      <span>Arah</span>
                      <span className="font-mono text-slate-700">{Math.round(windState.angleDeg)}°</span>
                    </div>
                    <div className="mt-1 grid grid-cols-4 gap-1">
                      {WIND_DIR_PRESETS.map((d) => {
                        const active = Math.abs(((windState.angleDeg - d.deg + 540) % 360) - 180) < 12
                        return (
                          <button
                            key={d.deg}
                            type="button"
                            title={`Angin dari ${d.label} (${d.deg}°)`}
                            onClick={() => setWindState((p) => ({ ...p, angleDeg: d.deg, enabled: true }))}
                            className={`whitespace-nowrap rounded-md border px-1 py-1 text-[9.5px] font-semibold transition ${
                              active
                                ? 'border-cyan-600 bg-cyan-600 text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {d.short}
                          </button>
                        )
                      })}
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={windState.angleDeg}
                      onChange={(e) =>
                        setWindState((p) => ({ ...p, angleDeg: Number(e.target.value), enabled: true }))
                      }
                      className="mt-1 w-full accent-cyan-600"
                    />
                  </div>

                  {/* Wind Speed */}
                  <div className="mt-1.5 grid grid-cols-3 gap-1">
                    {WIND_SPEED_PRESETS.map((sp) => (
                      <button
                        key={sp.label}
                        type="button"
                        onClick={() => setWindState((p) => ({ ...p, speedMs: sp.speed }))}
                        className={`whitespace-nowrap rounded-md border px-1 py-0.5 text-[10px] font-semibold transition ${
                          Math.abs(windState.speedMs - sp.speed) < 0.25
                            ? 'border-[#0F1115] bg-[#0F1115] text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>

                  {/* Compact Door Chips (status dot) */}
                  <div className="mt-2.5 space-y-1 border-t border-slate-100 pt-2">
                    <span className="text-[9.5px] font-bold uppercase tracking-wide text-slate-400">
                      Pintu
                    </span>
                    <div className="grid grid-cols-2 gap-1">
                      {[
                        { label: 'Utama', open: mainDoorOpen, toggle: () => setMainDoorOpen((v) => !v) },
                        { label: 'Belakang', open: backTerraceDoorOpen, toggle: () => setBackTerraceDoorOpen((v) => !v) },
                        ...(stories === 2
                          ? [
                              { label: 'Balkon Dpn', open: balconyDoorOpen, toggle: () => setBalconyDoorOpen((v) => !v) },
                              { label: 'Balkon Blk', open: backBalconyDoorOpen, toggle: () => setBackBalconyDoorOpen((v) => !v) },
                            ]
                          : []),
                      ].map((d) => (
                        <button
                          key={d.label}
                          type="button"
                          onClick={d.toggle}
                          className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1 text-[10px] font-medium transition ${
                            d.open
                              ? 'border-sky-300 bg-sky-50 text-sky-900'
                              : 'border-slate-200 bg-slate-50 text-slate-400'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              d.open ? 'bg-sky-500' : 'bg-slate-300'
                            }`}
                          />
                          <span className="truncate">{d.label}</span>
                        </button>
                      ))}
                    </div>

                    <span className="block pt-1 text-[9.5px] font-bold uppercase tracking-wide text-slate-400">
                      Jendela
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          ['front', 'Dpn'],
                          ['back', 'Blk'],
                          ['left', 'Kiri'],
                          ['right', 'Knn'],
                        ] as Array<[WindSide, string]>
                      ).map(([side, label]) => {
                        const open = windState.windowsOpen[side]
                        return (
                          <button
                            key={side}
                            type="button"
                            onClick={() =>
                              setWindState((p) => ({
                                ...p,
                                windowsOpen: { ...p.windowsOpen, [side]: !open },
                              }))
                            }
                            className={`whitespace-nowrap rounded-md border px-1 py-1 text-[10px] font-semibold transition ${
                              open
                                ? 'border-cyan-300 bg-cyan-50 text-cyan-800'
                                : 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                            }`}
                          >
                            {label}
                          </button>
                        )
                      })}
                    </div>

                    {stories === 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setWindState((p) => ({ ...p, stackEffect: !p.stackEffect }))
                        }
                        className={`mt-1 w-full whitespace-nowrap rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                          windState.stackEffect
                            ? 'border-teal-300 bg-teal-50 text-teal-800'
                            : 'border-slate-200 bg-white text-slate-500'
                        }`}
                      >
                        Cerobong Tangga: {windState.stackEffect ? 'ON' : 'OFF'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {rainPanelOpen && (
                <div className="pointer-events-auto max-h-full w-[258px] overflow-y-auto rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-lg backdrop-blur-md">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-1.5">
                      <CloudRain className="h-3.5 w-3.5 text-sky-600" />
                      <span className="text-[11px] font-bold text-slate-900">Hujan</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setRainState((p) => ({ ...p, enabled: !p.enabled }))}
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold transition ${
                          rainState.enabled
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {rainState.enabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowRainInfo((v) => !v)}
                        title="Info & legenda area basah"
                        aria-label="Info dan legenda area basah"
                        className={`rounded p-0.5 transition ${
                          showRainInfo ? 'bg-blue-50 text-[#2563EB]' : 'text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRainPanelOpen(false)}
                        aria-label="Tutup panel hujan"
                        className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {showRainInfo && (
                    <div className="mt-2 space-y-1.5 rounded-xl border border-slate-100 bg-slate-50 p-2 text-[10px] leading-snug text-slate-600">
                      <div className="grid grid-cols-2 gap-1 font-medium">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full bg-blue-700" />
                          Basah Langsung
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full bg-cyan-500" />
                          Tampias
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full bg-red-500" />
                          Rembes Masuk
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          Kering
                        </span>
                      </div>
                      {rainAnalytics && (
                        <>
                          <p className="border-t border-slate-200/70 pt-1 text-slate-600">
                            {rainAnalytics.summaryNote}
                          </p>
                          {rainAnalytics.intrusionRisks.length > 0 && (
                            <ul className="list-disc space-y-0.5 pl-3.5 text-rose-700">
                              {rainAnalytics.intrusionRisks.map((risk) => (
                                <li key={risk}>{risk}</li>
                              ))}
                            </ul>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* Intensity 3-pill selector */}
                  <div className="mt-2.5">
                    <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wide text-slate-400">
                      Intensitas
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {(['normal', 'heavy', 'storm'] as RainIntensity[]).map((id) => {
                        const meta = RAIN_INTENSITY_META[id]
                        const active = rainState.intensity === id
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() =>
                              setRainState((p) => ({ ...p, enabled: true, intensity: id }))
                            }
                            className={`whitespace-nowrap rounded-lg border px-1.5 py-1.5 text-[10px] font-semibold transition ${
                              active
                                ? id === 'storm'
                                  ? 'border-indigo-500 bg-indigo-950 text-indigo-100'
                                  : 'border-sky-600 bg-sky-600 text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {meta.short}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Wet Area Mode 2-pill selector */}
                  <div className="mt-2">
                    <span className="mb-1 block text-[9.5px] font-bold uppercase tracking-wide text-slate-400">
                      Area Basah
                    </span>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          ['realistic', 'Realistis'],
                          ['heatmap', 'Peta Basah'],
                        ] as Array<[WetDisplayMode, string]>
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setRainState((p) => ({ ...p, wetMode: mode }))}
                          className={`whitespace-nowrap rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                            rainState.wetMode === mode
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Compact KPI strip */}
                  {rainAnalytics && (
                    <div className="mt-2.5 grid grid-cols-3 gap-1 text-center">
                      <div className="rounded-lg bg-slate-50 px-1.5 py-1.5">
                        <p className="text-[9px] font-semibold text-slate-400">Curah</p>
                        <p className="font-mono text-[10.5px] font-bold text-slate-900">
                          {rainAnalytics.rainfallMmH}
                          <span className="ml-0.5 text-[8px] font-normal text-slate-400">mm/j</span>
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 px-1.5 py-1.5">
                        <p className="text-[9px] font-semibold text-slate-400">Basah</p>
                        <p className="font-mono text-[10.5px] font-bold text-sky-700">
                          {rainAnalytics.wetAreaPct}%
                        </p>
                      </div>
                      <div
                        className={`rounded-lg px-1 py-1.5 ${
                          rainAnalytics.tampiasStatus === 'Rembes Masuk'
                            ? 'bg-rose-50 text-rose-700'
                            : rainAnalytics.tampiasStatus === 'Waspada'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        <p className="text-[9px] font-semibold opacity-75">Tampias</p>
                        <p className="whitespace-nowrap text-[9.5px] font-bold">
                          {rainAnalytics.tampiasStatus === 'Rembes Masuk'
                            ? 'Rembes'
                            : rainAnalytics.tampiasStatus}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Roof Gutters Toggle */}
                  <div className="mt-2 flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                    <span className="text-[10.5px] font-semibold text-slate-700">Talang Atap</span>
                    <button
                      type="button"
                      onClick={() => setRainState((p) => ({ ...p, hasGutters: !p.hasGutters }))}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                        rainState.hasGutters
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                      }`}
                    >
                      {rainState.hasGutters ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* Wind Direction Row for Heavy / Storm */}
                  {(rainState.intensity === 'storm' || rainState.intensity === 'heavy') && (
                    <div className="mt-2 border-t border-slate-100 pt-2">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[9.5px] font-bold uppercase tracking-wide text-slate-400">
                          Arah Hujan
                        </span>
                        <span className="font-mono text-[9.5px] text-slate-400">
                          {windState.angleDeg}°
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            ['Dpn', 0],
                            ['Knn', 90],
                            ['Blk', 180],
                            ['Kiri', 270],
                          ] as Array<[string, number]>
                        ).map(([label, deg]) => {
                          const active = Math.abs(windState.angleDeg - deg) < 23
                          return (
                            <button
                              key={deg}
                              type="button"
                              onClick={() => setWindState((p) => ({ ...p, angleDeg: deg }))}
                              className={`whitespace-nowrap rounded-md border px-1 py-1 text-[10px] font-semibold transition ${
                                active
                                  ? 'border-sky-600 bg-sky-50 text-sky-800'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {label}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {/* Quick Protection Action when rain enters open doors/windows */}
                  {rainAnalytics && rainAnalytics.intrusionRisks.length > 0 && (
                    <div className="mt-2 rounded-xl border border-rose-200 bg-rose-50 p-2">
                      <p className="text-[10px] font-semibold text-rose-700">
                        {rainAnalytics.intrusionRisks.length} bukaan kemasukan air
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setMainDoorOpen(false)
                          setBackTerraceDoorOpen(false)
                          setBalconyDoorOpen(false)
                          setBackBalconyDoorOpen(false)
                          setWindState((p) => ({
                            ...p,
                            windowsOpen: { front: false, back: false, left: false, right: false },
                          }))
                        }}
                        className="mt-1.5 w-full rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-bold text-white transition hover:bg-rose-700"
                      >
                        Tutup Pintu &amp; Jendela
                      </button>
                    </div>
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
            {!isFps && inspectMode && hoveredElement && !selectedElement && (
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
                    aria-label="Tutup inspektor biaya"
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

                {inspectMode && fpsHud.aimedElement && (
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
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent
}
