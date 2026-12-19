import {
  BASE_Y,
  FLOOR1_Y,
  FLOOR2_Y,
  getHouseLayoutMetrics,
  SLAB2_H,
  SLAB2_Y,
  WALL1_H,
  WALL2_H,
} from './houseLayout'
import type { DoorOpenMap, WindowOpenState, WindSide } from './windSimulation'

export type RainIntensity = 'normal' | 'heavy' | 'storm'
export type WetDisplayMode = 'realistic' | 'heatmap'

export interface RainControlState {
  enabled: boolean
  intensity: RainIntensity
  wetMode: WetDisplayMode
  hasGutters: boolean
}

export interface RainIntensityMeta {
  id: RainIntensity
  label: string
  short: string
  rainfallMmH: number
  dropCount: number
  fallSpeed: number
  dropLength: number
  dropRadius: number
  slantDeg: number
  cloudFactor: number
  eaveCount: number
  splashCount: number
  rippleCount: number
  tampiasDepthM: number
  hasLightning: boolean
}

export const RAIN_INTENSITY_META: Record<RainIntensity, RainIntensityMeta> = {
  normal: {
    id: 'normal',
    label: 'Biasa',
    short: 'Biasa',
    rainfallMmH: 15,
    dropCount: 900,
    fallSpeed: 11.5,
    dropLength: 0.42,
    dropRadius: 0.009,
    slantDeg: 4,
    cloudFactor: 0.45,
    eaveCount: 160,
    splashCount: 160,
    rippleCount: 90,
    tampiasDepthM: 0.22,
    hasLightning: false,
  },
  heavy: {
    id: 'heavy',
    label: 'Lebat',
    short: 'Lebat',
    rainfallMmH: 45,
    dropCount: 1850,
    fallSpeed: 16.5,
    dropLength: 0.62,
    dropRadius: 0.011,
    slantDeg: 10,
    cloudFactor: 0.78,
    eaveCount: 340,
    splashCount: 300,
    rippleCount: 160,
    tampiasDepthM: 0.58,
    hasLightning: false,
  },
  storm: {
    id: 'storm',
    label: 'Hujan Angin',
    short: 'Badai',
    rainfallMmH: 82,
    dropCount: 2550,
    fallSpeed: 21.0,
    dropLength: 0.84,
    dropRadius: 0.013,
    slantDeg: 29,
    cloudFactor: 1.0,
    eaveCount: 440,
    splashCount: 420,
    rippleCount: 220,
    tampiasDepthM: 1.35,
    hasLightning: true,
  },
}

export function createDefaultRainState(): RainControlState {
  return {
    enabled: false,
    intensity: 'heavy',
    wetMode: 'realistic',
    hasGutters: false,
  }
}

export interface RoofGeometryParams {
  ang: number
  S: number
  len: number
  half: number
  rise: number
  baseY: number
  topY: number
}

/** Matches Roof() in HouseScene3D.tsx verbatim */
export function getRoofGeometryParams(
  W: number,
  D: number,
  stories: 1 | 2,
  showUpperFloor: boolean,
): RoofGeometryParams {
  const isTwoStory = stories === 2
  const topY = isTwoStory && showUpperFloor ? FLOOR2_Y + WALL2_H : BASE_Y + WALL1_H
  const ang = (27 * Math.PI) / 180
  const S = D + 1.65
  const len = W + 1.55
  const half = S / 2
  const rise = half * Math.tan(ang)
  const baseY = topY + 0.14
  return { ang, S, len, half, rise, baseY, topY }
}

export interface SurfaceCollisionBox {
  showRoof: boolean
  roofHalfW: number
  roofHalfD: number
  roofBaseY: number
  roofRise: number
  hasPorch: boolean
  porchMinX: number
  porchMaxX: number
  porchMinZ: number
  porchMaxZ: number
  porchHitY: number
  halfW: number
  halfD: number
  floorHitY: number
  btMinX: number
  btMaxX: number
  btMinZ: number
  btMaxZ: number
}

/** Precompute flat collision bounds once outside useFrame so per-drop collision allocates zero objects. */
export function createSurfaceCollisionBox(
  W: number,
  D: number,
  stories: 1 | 2,
  showUpperFloor: boolean,
  showRoof: boolean,
  hasPorch: boolean,
): SurfaceCollisionBox {
  const isTwoStory = stories === 2
  const m = getHouseLayoutMetrics(W, D, stories)
  const roof = getRoofGeometryParams(W, D, stories, showUpperFloor)
  const porchHalfW = (m.porch.w + 0.18) / 2
  const canopyY = isTwoStory ? SLAB2_Y + SLAB2_H / 2 : BASE_Y + WALL1_H - 0.14
  const porchHitY = !isTwoStory || showUpperFloor ? canopyY + 0.1 : BASE_Y + 0.02
  const btHalfW = m.backTerrace.w / 2
  const btZ0 = m.zBackTerraceFront - m.backTerrace.d
  const btZ1 = m.zBackTerraceFront

  return {
    showRoof,
    roofHalfW: roof.len / 2,
    roofHalfD: roof.half,
    roofBaseY: roof.baseY,
    roofRise: roof.rise,
    hasPorch,
    porchMinX: m.porch.x - porchHalfW,
    porchMaxX: m.porch.x + porchHalfW,
    porchMinZ: m.halfD,
    porchMaxZ: m.halfD + m.porch.d + 0.18,
    porchHitY,
    halfW: W / 2,
    halfD: D / 2,
    floorHitY: showUpperFloor ? FLOOR2_Y + 0.02 : BASE_Y + 0.02,
    btMinX: m.backTerrace.x - btHalfW,
    btMaxX: m.backTerrace.x + btHalfW,
    btMinZ: Math.min(-m.halfD, btZ0, btZ1),
    btMaxZ: Math.max(-m.halfD, btZ0, btZ1),
  }
}

/** Zero-allocation fast path for useFrame raindrop collision. */
export function getSurfaceImpactYFast(x: number, z: number, box: SurfaceCollisionBox): number {
  if (box.showRoof && Math.abs(x) <= box.roofHalfW && Math.abs(z) <= box.roofHalfD) {
    return box.roofBaseY + box.roofRise * (1 - Math.abs(z) / box.roofHalfD) + 0.05
  }
  if (
    box.hasPorch &&
    x >= box.porchMinX &&
    x <= box.porchMaxX &&
    z >= box.porchMinZ &&
    z <= box.porchMaxZ
  ) {
    return box.porchHitY
  }
  if (!box.showRoof) {
    if (Math.abs(x) <= box.halfW && Math.abs(z) <= box.halfD) {
      return box.floorHitY
    }
    if (x >= box.btMinX && x <= box.btMaxX && z >= box.btMinZ && z <= box.btMaxZ) {
      return box.floorHitY
    }
  }
  return 0.02
}

/** Exact analytical collision surface height so rain never passes through roof/canopy into rooms */
export function getSurfaceImpactY(
  x: number,
  z: number,
  W: number,
  D: number,
  stories: 1 | 2,
  showUpperFloor: boolean,
  showRoof: boolean,
  hasPorch: boolean,
): number {
  return getSurfaceImpactYFast(
    x,
    z,
    createSurfaceCollisionBox(W, D, stories, showUpperFloor, showRoof, hasPorch),
  )
}

export type WetZoneKind = 'direct' | 'tampias' | 'intrusion' | 'dry'

export interface WetZonePatch {
  id: string
  kind: WetZoneKind
  label: string
  pos: [number, number, number]
  size: [number, number]
  orientation: 'horizontal' | 'wall-z' | 'wall-x'
  wetness: number
}

export interface RainAnalyticsResult {
  rainfallMmH: number
  wetAreaPct: number
  tampiasDepthM: number
  tampiasStatus: 'Aman' | 'Waspada' | 'Rembes Masuk'
  intrusionRisks: string[]
  summaryNote: string
  patches: WetZonePatch[]
  windFromVec: [number, number, number]
  flowDirVec: [number, number, number]
  exposure: Record<WindSide, number>
}

export function computeRainAnalytics(
  W: number,
  D: number,
  stories: 1 | 2,
  rainState: RainControlState,
  windAngleDeg: number,
  doors: DoorOpenMap,
  windowsOpen: WindowOpenState,
): RainAnalyticsResult {
  const m = getHouseLayoutMetrics(W, D, stories)
  const meta = RAIN_INTENSITY_META[rainState.intensity]
  const roof = getRoofGeometryParams(W, D, stories, stories === 2)

  // Wind convention matches windSimulation.ts: 0° = blowing FROM Front (+Z) toward Back (-Z)
  const rad = (windAngleDeg * Math.PI) / 180
  const windFromVec: [number, number, number] = [Math.sin(rad), 0, Math.cos(rad)]
  const flowDirVec: [number, number, number] = [-Math.sin(rad), 0, -Math.cos(rad)]

  const exposure: Record<WindSide, number> = {
    front: Math.max(0, windFromVec[2]),
    back: Math.max(0, -windFromVec[2]),
    right: Math.max(0, windFromVec[0]),
    left: Math.max(0, -windFromVec[0]),
  }

  const patches: WetZonePatch[] = []
  const wetMult =
    rainState.intensity === 'storm' ? 1.0 : rainState.intensity === 'heavy' ? 0.8 : 0.55

  // ── 1. Direct rain zones ──
  // Open carport (fully exposed sky)
  patches.push({
    id: 'carport-direct',
    kind: 'direct',
    label: 'Carport (Basah Langsung)',
    pos: [m.carport.x, 0.032, m.halfD + m.carport.d / 2],
    size: [m.carport.w + 0.14, m.carport.d + 0.22],
    orientation: 'horizontal',
    wetness: wetMult,
  })

  // Eave drip & perimeter ground bands (dramatically wider without gutters)
  const dripBandD = rainState.hasGutters ? 0.55 : rainState.intensity === 'storm' ? 1.45 : 1.15
  patches.push({
    id: 'eave-front-drip',
    kind: 'direct',
    label: 'Tetesan Tritisan Depan',
    pos: [m.porch.x, 0.03, Math.max(roof.half, m.halfD + m.porch.d + 0.18) + dripBandD / 2],
    size: [m.porch.w + 1.0, dripBandD],
    orientation: 'horizontal',
    wetness: rainState.hasGutters ? wetMult * 0.45 : wetMult,
  })
  patches.push({
    id: 'eave-back-drip',
    kind: 'direct',
    label: 'Tetesan Tritisan Belakang',
    pos: [0, 0.03, -roof.half - dripBandD / 2 + 0.1],
    size: [roof.len + 0.5, dripBandD + 0.2],
    orientation: 'horizontal',
    wetness: rainState.hasGutters ? wetMult * 0.45 : wetMult,
  })

  // Side yard rain strips
  const sideBandW = rainState.hasGutters ? 0.9 : 1.35
  patches.push({
    id: 'yard-left-direct',
    kind: 'direct',
    label: 'Sisi Kiri Rumah',
    pos: [-(W / 2 + sideBandW / 2 + 0.35), 0.028, 0],
    size: [sideBandW, roof.S + 0.8],
    orientation: 'horizontal',
    wetness: wetMult * 0.85,
  })
  patches.push({
    id: 'yard-right-direct',
    kind: 'direct',
    label: 'Sisi Kanan Rumah',
    pos: [W / 2 + sideBandW / 2 + 0.35, 0.028, 0],
    size: [sideBandW, roof.S + 0.8],
    orientation: 'horizontal',
    wetness: wetMult * 0.85,
  })

  // Floor 2 Front Balcony exposed edge (outside gable roof overhang)
  const frontBalconyOuterZ = m.halfD + m.porch.d
  if (stories === 2) {
    const exposedD = Math.max(0.55, frontBalconyOuterZ - roof.half + 0.45)
    patches.push({
      id: 'balcony-f2-direct',
      kind: 'direct',
      label: 'Balkon Depan Lt.2 (Terbuka)',
      pos: [m.porch.x, FLOOR2_Y + 0.025, frontBalconyOuterZ - exposedD / 2],
      size: [m.porch.w, Math.min(exposedD, m.porch.d)],
      orientation: 'horizontal',
      wetness: wetMult,
    })
  }

  // ── 2. Tampias zones (wind-driven splash on porches, terraces & windward walls) ──
  const frontTampiasD = Math.min(
    m.porch.d,
    Math.max(0.2, meta.tampiasDepthM * (0.42 + 0.72 * exposure.front)),
  )
  patches.push({
    id: 'porch-tampias',
    kind: 'tampias',
    label: 'Tampias Teras Depan',
    pos: [m.porch.x, BASE_Y + 0.022, m.halfD + m.porch.d - frontTampiasD / 2],
    size: [m.porch.w - 0.04, frontTampiasD],
    orientation: 'horizontal',
    wetness: Math.min(1, wetMult * (0.5 + 0.5 * exposure.front)),
  })

  // Dry / protected inner porch strip (visible in heatmap mode)
  const porchDryD = m.porch.d - frontTampiasD
  if (porchDryD > 0.25) {
    patches.push({
      id: 'porch-dry',
      kind: 'dry',
      label: 'Teras Depan Terlindung',
      pos: [m.porch.x, BASE_Y + 0.02, m.halfD + porchDryD / 2],
      size: [m.porch.w - 0.08, porchDryD],
      orientation: 'horizontal',
      wetness: 0,
    })
  }

  // Back terrace tampias
  const backTampiasD = Math.min(
    Math.max(0.5, m.backTerrace.d),
    Math.max(0.2, meta.tampiasDepthM * (0.35 + 0.75 * exposure.back)),
  )
  patches.push({
    id: 'back-terrace-tampias',
    kind: 'tampias',
    label: 'Tampias Teras Belakang',
    pos: [m.backTerrace.x, BASE_Y + 0.022, -m.halfD - backTampiasD / 2 + 0.05],
    size: [m.backTerrace.w, backTampiasD],
    orientation: 'horizontal',
    wetness: Math.min(1, wetMult * (0.45 + 0.55 * exposure.back)),
  })

  // Floor 2 Back Balcony tampias
  if (stories === 2) {
    patches.push({
      id: 'back-balcony-tampias',
      kind: 'tampias',
      label: 'Tampias Balkon Belakang Lt.2',
      pos: [m.backTerrace.x, FLOOR2_Y + 0.022, -m.halfD - backTampiasD / 2 + 0.05],
      size: [m.backTerrace.w, backTampiasD],
      orientation: 'horizontal',
      wetness: Math.min(1, wetMult * (0.45 + 0.55 * exposure.back)),
    })
  }

  // Protected interior reference slab (heatmap mode only)
  patches.push({
    id: 'interior-f1-dry',
    kind: 'dry',
    label: 'Interior Lt.1 Terlindung',
    pos: [0, FLOOR1_Y + 0.022, 0],
    size: [W - 0.45, D - 0.45],
    orientation: 'horizontal',
    wetness: 0,
  })
  if (stories === 2) {
    patches.push({
      id: 'interior-f2-dry',
      kind: 'dry',
      label: 'Interior Lt.2 Terlindung',
      pos: [0, FLOOR2_Y + 0.022, 0],
      size: [W - 0.45, D - 0.45],
      orientation: 'horizontal',
      wetness: 0,
    })
  }

  // Windward exterior wall damp strips during heavy/storm rain
  const wallH = stories === 2 ? FLOOR2_Y + WALL2_H - BASE_Y : WALL1_H
  const wallCenterY = BASE_Y + wallH * 0.48
  const allowWallDamp = rainState.intensity === 'storm' || rainState.intensity === 'heavy'
  if (allowWallDamp) {
    if (exposure.front > 0.35) {
      patches.push({
        id: 'wall-front-damp',
        kind: 'tampias',
        label: 'Dinding Depan Lembap (Tampias)',
        pos: [0, wallCenterY, m.halfD + 0.095],
        size: [W - 0.2, wallH * 0.85],
        orientation: 'wall-z',
        wetness: Math.min(1, wetMult * exposure.front * 0.72),
      })
    }
    if (exposure.back > 0.35) {
      patches.push({
        id: 'wall-back-damp',
        kind: 'tampias',
        label: 'Dinding Belakang Lembap (Tampias)',
        pos: [0, wallCenterY, -m.halfD - 0.095],
        size: [W - 0.2, wallH * 0.85],
        orientation: 'wall-z',
        wetness: Math.min(1, wetMult * exposure.back * 0.72),
      })
    }
    if (exposure.right > 0.35) {
      patches.push({
        id: 'wall-right-damp',
        kind: 'tampias',
        label: 'Dinding Kanan Lembap (Tampias)',
        pos: [m.halfW + 0.095, wallCenterY, 0],
        size: [D - 0.2, wallH * 0.85],
        orientation: 'wall-x',
        wetness: Math.min(1, wetMult * exposure.right * 0.72),
      })
    }
    if (exposure.left > 0.35) {
      patches.push({
        id: 'wall-left-damp',
        kind: 'tampias',
        label: 'Dinding Kiri Lembap (Tampias)',
        pos: [-m.halfW - 0.095, wallCenterY, 0],
        size: [D - 0.2, wallH * 0.85],
        orientation: 'wall-x',
        wetness: Math.min(1, wetMult * exposure.left * 0.72),
      })
    }
  }

  // ── 3. Intrusion risks (rain splashing inside open windward doors/windows) ──
  const intrusionRisks: string[] = []
  const canIntrude = (side: WindSide) =>
    (rainState.intensity === 'storm' && exposure[side] > 0.35) ||
    (rainState.intensity === 'heavy' && exposure[side] > 0.65)

  if (doors.main && canIntrude('front')) {
    intrusionRisks.push('Pintu Utama terbuka (tampias depan)')
    patches.push({
      id: 'intrusion-main-door',
      kind: 'intrusion',
      label: 'Cipratan Masuk Pintu Utama',
      pos: [m.mainDoor.cx, FLOOR1_Y + 0.036, m.halfD - 0.68],
      size: [1.35, 1.15],
      orientation: 'horizontal',
      wetness: 1,
    })
  }
  if (doors.backTerrace && canIntrude('back')) {
    intrusionRisks.push('Pintu Belakang terbuka (tampias belakang)')
    patches.push({
      id: 'intrusion-back-door',
      kind: 'intrusion',
      label: 'Cipratan Masuk Pintu Belakang',
      pos: [m.backTerraceDoor.cx, FLOOR1_Y + 0.036, -m.halfD + 0.68],
      size: [1.35, 1.15],
      orientation: 'horizontal',
      wetness: 1,
    })
  }
  if (stories === 2 && doors.balcony && canIntrude('front')) {
    intrusionRisks.push('Pintu Balkon Depan terbuka (hujan miring)')
    patches.push({
      id: 'intrusion-balcony-door',
      kind: 'intrusion',
      label: 'Cipratan Masuk Balkon Depan',
      pos: [m.balconyDoor.cx, FLOOR2_Y + 0.036, m.halfD - 0.68],
      size: [1.35, 1.15],
      orientation: 'horizontal',
      wetness: 1,
    })
  }
  if (stories === 2 && doors.backBalcony && canIntrude('back')) {
    intrusionRisks.push('Pintu Balkon Belakang terbuka (hujan miring)')
    patches.push({
      id: 'intrusion-back-balcony-door',
      kind: 'intrusion',
      label: 'Cipratan Masuk Balkon Belakang',
      pos: [m.backBalconyDoor.cx, FLOOR2_Y + 0.036, -m.halfD + 0.68],
      size: [1.35, 1.15],
      orientation: 'horizontal',
      wetness: 1,
    })
  }

  // Exposed open windows
  if (windowsOpen.front && canIntrude('front')) {
    intrusionRisks.push('Jendela Depan terbuka (tampias depan)')
    patches.push({
      id: 'intrusion-win-front',
      kind: 'intrusion',
      label: 'Rembes Jendela Depan',
      pos: [m.leftRoomX, FLOOR1_Y + 0.034, m.halfD - 0.55],
      size: [1.4, 0.85],
      orientation: 'horizontal',
      wetness: 0.9,
    })
  }
  if (windowsOpen.back && canIntrude('back')) {
    intrusionRisks.push('Jendela Belakang terbuka (tampias belakang)')
    patches.push({
      id: 'intrusion-win-back',
      kind: 'intrusion',
      label: 'Rembes Jendela Belakang',
      pos: [m.leftRoomX, FLOOR1_Y + 0.034, -m.halfD + 0.55],
      size: [1.4, 0.85],
      orientation: 'horizontal',
      wetness: 0.9,
    })
  }
  if (windowsOpen.right && canIntrude('right')) {
    intrusionRisks.push('Jendela Kanan terbuka (hujan miring)')
    patches.push({
      id: 'intrusion-win-right',
      kind: 'intrusion',
      label: 'Rembes Jendela Kanan',
      pos: [m.halfW - 0.55, FLOOR1_Y + 0.034, 0.6],
      size: [0.85, 1.5],
      orientation: 'horizontal',
      wetness: 0.9,
    })
  }
  if (windowsOpen.left && canIntrude('left')) {
    intrusionRisks.push('Jendela Kiri terbuka (hujan miring)')
    patches.push({
      id: 'intrusion-win-left',
      kind: 'intrusion',
      label: 'Rembes Jendela Kiri',
      pos: [-m.halfW + 0.55, FLOOR1_Y + 0.034, 0.6],
      size: [0.85, 1.5],
      orientation: 'horizontal',
      wetness: 0.9,
    })
  }

  // ── 4. KPI Summary ──
  const maxExp = Math.max(exposure.front, exposure.back, exposure.left, exposure.right)
  const effectiveTampias = Number((meta.tampiasDepthM * (0.55 + 0.45 * maxExp)).toFixed(2))
  const baseWetPct = rainState.intensity === 'storm' ? 84 : rainState.intensity === 'heavy' ? 66 : 44
  const gutterReduction = rainState.hasGutters ? 9 : 0
  const intrusionPenalty = Math.min(10, intrusionRisks.length * 3)
  const wetAreaPct = Math.min(96, Math.max(25, baseWetPct - gutterReduction + intrusionPenalty))

  const tampiasStatus: RainAnalyticsResult['tampiasStatus'] =
    intrusionRisks.length > 0
      ? 'Rembes Masuk'
      : rainState.intensity === 'storm' || (rainState.intensity === 'heavy' && !rainState.hasGutters)
        ? 'Waspada'
        : 'Aman'

  const summaryNote =
    intrusionRisks.length > 0
      ? `${intrusionRisks.length} bukaan terpapar hujan miring — tutup pintu/jendela arah angin agar air tidak masuk.`
      : rainState.hasGutters
        ? `Talang atap aktif mengurangi cipratan tritisan dan memperkecil genangan di sekeliling pondasi.`
        : `Tanpa talang atap, limpasan air jatuh deras dari tepi atap (tritisan) dan membasahi area lebih lebar.`

  return {
    rainfallMmH: meta.rainfallMmH,
    wetAreaPct,
    tampiasDepthM: effectiveTampias,
    tampiasStatus,
    intrusionRisks,
    summaryNote,
    patches,
    windFromVec,
    flowDirVec,
    exposure,
  }
}
