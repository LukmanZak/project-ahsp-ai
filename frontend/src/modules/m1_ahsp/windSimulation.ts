import {
  FLOOR1_Y,
  FLOOR2_Y,
  getHouseLayoutMetrics,
  WALL1_H,
  WALL2_H,
} from './houseLayout'

export type WindSide = 'front' | 'back' | 'left' | 'right'
export type WindowOpenState = Record<WindSide, boolean>

export interface WindControlState {
  enabled: boolean
  angleDeg: number
  speedMs: number
  windowsOpen: WindowOpenState
  stackEffect: boolean
  xrayWalls: boolean
}

export interface DoorOpenMap {
  main: boolean
  backTerrace: boolean
  balcony: boolean
  backBalcony: boolean
}

export type VentRole = 'inlet' | 'outlet' | 'venturi' | 'blocked'

export interface VentOpening {
  id: string
  label: string
  floor: 1 | 2
  side: WindSide
  isDoor: boolean
  isOpen: boolean
  pos: [number, number, number]
  outwardNormal: [number, number, number]
  areaM2: number
  roomName: string
  role: VentRole
  pressureScore: number
}

export interface AirflowStream {
  id: string
  kind: 'cross' | 'direct_draft' | 'stack' | 'exterior'
  floor: 0 | 1 | 2
  points: Array<[number, number, number]>
  speedFactor: number
  intensity: number
  label: string
}

export interface WindAnalytics {
  score: number
  grade: 'Optimal' | 'Aliran Cepat (Tusuk Sate)' | 'Cukup' | 'Pengap'
  ach: number
  inletCount: number
  outletCount: number
  blockedCount: number
  inletLabels: string[]
  outletLabels: string[]
  directDraftDetected: boolean
  directDraftMessage: string | null
  deadZones: string[]
  summaryNote: string
}

export interface WindSimulationResult {
  flowDirVec: [number, number, number]
  windFromVec: [number, number, number]
  openings: VentOpening[]
  streams: AirflowStream[]
  analytics: WindAnalytics
}

export const WIND_DIR_PRESETS: Array<{ label: string; short: string; deg: number }> = [
  { label: 'Depan', short: 'Dpn', deg: 0 },
  { label: 'Dpn-Kanan', short: 'DK', deg: 45 },
  { label: 'Kanan', short: 'Knn', deg: 90 },
  { label: 'Blk-Kanan', short: 'BK', deg: 135 },
  { label: 'Belakang', short: 'Blk', deg: 180 },
  { label: 'Blk-Kiri', short: 'BL', deg: 225 },
  { label: 'Kiri', short: 'Kiri', deg: 270 },
  { label: 'Dpn-Kiri', short: 'DL', deg: 315 },
]

export const WIND_SPEED_PRESETS: Array<{ label: string; speed: number }> = [
  { label: 'Sepoi', speed: 1.5 },
  { label: 'Normal', speed: 3.0 },
  { label: 'Kencang', speed: 6.0 },
]

export function createDefaultWindState(): WindControlState {
  return {
    enabled: false,
    angleDeg: 0, // From Front (+Z) -> straight through to Back (-Z) so "tusuk sate" is immediately visible when doors open
    speedMs: 3.0,
    windowsOpen: { front: true, back: true, left: true, right: true },
    stackEffect: true,
    xrayWalls: true,
  }
}

function dot3(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function dist3(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

function offsetStreamPoints(
  pts: Array<[number, number, number]>,
  dx: number,
  dy: number,
  dz: number,
): Array<[number, number, number]> {
  return pts.map(([x, y, z], i) => {
    // Keep slight spread even at endpoints for parallel ribbon feel
    const endFade = i === 0 || i === pts.length - 1 ? 0.55 : 1.0
    return [x + dx * endFade, y + dy * endFade, z + dz * endFade]
  })
}

export function computeWindSimulation(
  W: number,
  D: number,
  stories: 1 | 2,
  windState: WindControlState,
  doors: DoorOpenMap,
): WindSimulationResult {
  const m = getHouseLayoutMetrics(W, D, stories)
  const rad = (windState.angleDeg * Math.PI) / 180
  // 0° = Wind blowing FROM Front (+Z) toward Back (-Z)
  const windFromVec: [number, number, number] = [Math.sin(rad), 0, Math.cos(rad)]
  const flowDirVec: [number, number, number] = [-Math.sin(rad), 0, -Math.cos(rad)]

  const openings: VentOpening[] = []
  const { backRightWallCx, leftMainWallCz } = m.wallSpans

  const pushOpening = (
    id: string,
    label: string,
    floor: 1 | 2,
    side: WindSide,
    isDoor: boolean,
    isOpen: boolean,
    pos: [number, number, number],
    outwardNormal: [number, number, number],
    areaM2: number,
    roomName: string,
  ) => {
    const pressureScore = dot3(outwardNormal, windFromVec)
    let role: VentRole
    if (!isOpen) {
      role = 'blocked'
    } else if (pressureScore > 0.2) {
      role = 'inlet'
    } else if (pressureScore < -0.2) {
      role = 'outlet'
    } else {
      role = 'venturi'
    }
    openings.push({
      id,
      label,
      floor,
      side,
      isDoor,
      isOpen,
      pos,
      outwardNormal,
      areaM2,
      roomName,
      role,
      pressureScore,
    })
  }

  // ---- FLOOR 1 OPENINGS ----
  pushOpening(
    'd-main',
    'Pintu Utama',
    1,
    'front',
    true,
    doors.main,
    [m.mainDoor.cx - 0.14, FLOOR1_Y + 1.12, m.halfD],
    [0, 0, 1],
    m.mainDoor.width * m.mainDoor.height * 0.7,
    'R. Keluarga Lt.1',
  )
  pushOpening(
    'd-back',
    'Pintu Teras Belakang',
    1,
    'back',
    true,
    doors.backTerrace,
    [m.backTerraceDoor.cx + 0.35, FLOOR1_Y + 1.12, m.zBackTerraceFront],
    [0, 0, -1],
    m.backTerraceDoor.width * m.backTerraceDoor.height * 0.5,
    'Dapur & Makan Lt.1',
  )

  m.openings.groundFront
    .filter((o) => o.bottomY > 0)
    .forEach((win, i) => {
      const room = win.cx < m.leftRoomX ? 'Kamar 1 Lt.1' : 'R. Keluarga Lt.1'
      pushOpening(
        `w-f1-front-${i}`,
        `J. Depan ${room}`,
        1,
        'front',
        false,
        windState.windowsOpen.front,
        [win.cx, FLOOR1_Y + win.bottomY + win.height * 0.5, m.halfD],
        [0, 0, 1],
        win.width * win.height * 0.55,
        room,
      )
    })

  m.openings.groundBackRight.forEach((win, i) => {
    pushOpening(
      `w-f1-back-${i}`,
      'J. Belakang Kamar 2',
      1,
      'back',
      false,
      windState.windowsOpen.back,
      [backRightWallCx + win.cx, FLOOR1_Y + win.bottomY + win.height * 0.5, -m.halfD],
      [0, 0, -1],
      win.width * win.height * 0.55,
      'Kamar 2 Lt.1',
    )
  })

  m.openings.groundRight.forEach((win, i) => {
    const zWorld = -win.cx
    const room =
      zWorld > m.zBathFront
        ? 'R. Keluarga Lt.1'
        : zWorld >= m.zBathBack
          ? 'K. Mandi Lt.1'
          : 'Kamar 2 Lt.1'
    pushOpening(
      `w-f1-right-${i}`,
      `J. Kanan ${room}`,
      1,
      'right',
      false,
      windState.windowsOpen.right,
      [m.halfW, FLOOR1_Y + win.bottomY + win.height * 0.5, zWorld],
      [1, 0, 0],
      win.width * win.height * 0.55,
      room,
    )
  })

  m.openings.groundLeft.forEach((win, i) => {
    const zWorld = leftMainWallCz - win.cx
    const room = zWorld >= m.zBed1Back ? 'Kamar 1 Lt.1' : 'Dapur & Makan Lt.1'
    pushOpening(
      `w-f1-left-${i}`,
      `J. Kiri ${room}`,
      1,
      'left',
      false,
      windState.windowsOpen.left,
      [-m.halfW, FLOOR1_Y + win.bottomY + win.height * 0.5, zWorld],
      [-1, 0, 0],
      win.width * win.height * 0.55,
      room,
    )
  })

  // ---- FLOOR 2 OPENINGS ----
  if (stories === 2) {
    pushOpening(
      'd-balc-f',
      'Pintu Balkon Depan',
      2,
      'front',
      true,
      doors.balcony,
      [m.balconyDoor.cx + 0.32, FLOOR2_Y + 1.1, m.halfD],
      [0, 0, 1],
      m.balconyDoor.width * m.balconyDoor.height * 0.5,
      'R. Santai Lt.2',
    )
    pushOpening(
      'd-balc-b',
      'Pintu Balkon Belakang',
      2,
      'back',
      true,
      doors.backBalcony,
      [m.backBalconyDoor.cx + 0.32, FLOOR2_Y + 1.1, m.zBackTerraceFront],
      [0, 0, -1],
      m.backBalconyDoor.width * m.backBalconyDoor.height * 0.5,
      'R. Santai Lt.2',
    )
    m.openings.upperFront
      .filter((o) => o.bottomY > 0)
      .forEach((win, i) => {
        const room = win.cx < m.leftRoomX ? 'Kamar Utama Lt.2' : 'R. Santai Lt.2'
        pushOpening(
          `w-f2-front-${i}`,
          `J. Depan ${room}`,
          2,
          'front',
          false,
          windState.windowsOpen.front,
          [win.cx, FLOOR2_Y + win.bottomY + win.height * 0.5, m.halfD],
          [0, 0, 1],
          win.width * win.height * 0.55,
          room,
        )
      })
    m.openings.upperBackRight.forEach((win, i) => {
      pushOpening(
        `w-f2-back-${i}`,
        'J. Belakang Kamar 3',
        2,
        'back',
        false,
        windState.windowsOpen.back,
        [backRightWallCx + win.cx, FLOOR2_Y + win.bottomY + win.height * 0.5, -m.halfD],
        [0, 0, -1],
        win.width * win.height * 0.55,
        'Kamar 3 Lt.2',
      )
    })
    m.openings.upperRight.forEach((win, i) => {
      const zWorld = -win.cx
      const room =
        zWorld > m.zBathFront
          ? 'R. Santai Lt.2'
          : zWorld >= m.zBathBack
            ? 'K. Mandi Lt.2'
            : 'Kamar 3 Lt.2'
      pushOpening(
        `w-f2-right-${i}`,
        `J. Kanan ${room}`,
        2,
        'right',
        false,
        windState.windowsOpen.right,
        [m.halfW, FLOOR2_Y + win.bottomY + win.height * 0.5, zWorld],
        [1, 0, 0],
        win.width * win.height * 0.55,
        room,
      )
    })
    m.openings.upperLeft.forEach((win, i) => {
      const zWorld = leftMainWallCz - win.cx
      const room = zWorld >= m.zBed1Back ? 'Kamar Utama Lt.2' : 'Tangga & Baca Lt.2'
      pushOpening(
        `w-f2-left-${i}`,
        `J. Kiri ${room}`,
        2,
        'left',
        false,
        windState.windowsOpen.left,
        [-m.halfW, FLOOR2_Y + win.bottomY + win.height * 0.5, zWorld],
        [-1, 0, 0],
        win.width * win.height * 0.55,
        room,
      )
    })
  }

  const streams: AirflowStream[] = []
  const midCx = (m.leftRoomX + m.rightRoomX) / 2
  const roomHitSet = new Set<string>()
  let directDraftDetected = false
  let directDraftMessage: string | null = null

  const pullOutside = (op: VentOpening, dist = 1.9): [number, number, number] => [
    op.pos[0] + op.outwardNormal[0] * dist,
    Math.max(0.55, op.pos[1] - 0.05),
    op.pos[2] + op.outwardNormal[2] * dist,
  ]
  const pushInside = (op: VentOpening, dist = 0.8): [number, number, number] => [
    op.pos[0] - op.outwardNormal[0] * dist,
    op.pos[1],
    op.pos[2] - op.outwardNormal[2] * dist,
  ]

  // ---- 1) DIRECT STRAIGHT-THROUGH DRAFT ("TUSUK SATE" / LORONG LURUS) ----
  const isFrontBackAligned = Math.abs(flowDirVec[2]) > 0.72
  const f1Main = openings.find((o) => o.id === 'd-main')
  const f1Back = openings.find((o) => o.id === 'd-back')
  if (isFrontBackAligned && f1Main?.isOpen && f1Back?.isOpen) {
    directDraftDetected = true
    const inletDoor = f1Main.role === 'inlet' ? f1Main : f1Back
    const outletDoor = inletDoor === f1Main ? f1Back : f1Main
    const corePts: Array<[number, number, number]> = [
      pullOutside(inletDoor, 2.8),
      inletDoor.pos,
      [midCx + 0.05, FLOOR1_Y + 1.25, inletDoor.pos[2] * 0.45 + outletDoor.pos[2] * 0.55],
      [midCx + 0.05, FLOOR1_Y + 1.28, (inletDoor.pos[2] + outletDoor.pos[2]) * 0.2],
      outletDoor.pos,
      pullOutside(outletDoor, 2.9),
    ]
    streams.push(
      {
        id: 'draft-f1-center',
        kind: 'direct_draft',
        floor: 1,
        points: corePts,
        speedFactor: 1.75,
        intensity: 1.0,
        label: `${inletDoor.label} → ${outletDoor.label} (Lurus Cepat)`,
      },
      {
        id: 'draft-f1-low',
        kind: 'direct_draft',
        floor: 1,
        points: offsetStreamPoints(corePts, -0.22, -0.28, 0),
        speedFactor: 1.55,
        intensity: 0.85,
        label: 'Lorong Tengah Bawah',
      },
      {
        id: 'draft-f1-high',
        kind: 'direct_draft',
        floor: 1,
        points: offsetStreamPoints(corePts, 0.22, 0.28, 0),
        speedFactor: 1.65,
        intensity: 0.85,
        label: 'Lorong Tengah Atas',
      },
    )
    roomHitSet.add(inletDoor.roomName)
    roomHitSet.add(outletDoor.roomName)
    directDraftMessage =
      `Pola "Tusuk Sate" / lorong lurus terdeteksi di Lantai 1: angin langsung menembus ` +
      `${inletDoor.label} → ${outletDoor.label} berkecepatan tinggi tanpa menyebar merata ke kamar samping.`
  }

  if (stories === 2) {
    const f2Front = openings.find((o) => o.id === 'd-balc-f')
    const f2Back = openings.find((o) => o.id === 'd-balc-b')
    if (isFrontBackAligned && f2Front?.isOpen && f2Back?.isOpen) {
      directDraftDetected = true
      const inletDoor = f2Front.role === 'inlet' ? f2Front : f2Back
      const outletDoor = inletDoor === f2Front ? f2Back : f2Front
      const corePts2: Array<[number, number, number]> = [
        pullOutside(inletDoor, 2.5),
        inletDoor.pos,
        [midCx + 0.1, FLOOR2_Y + 1.25, 0.1],
        outletDoor.pos,
        pullOutside(outletDoor, 2.7),
      ]
      streams.push(
        {
          id: 'draft-f2-center',
          kind: 'direct_draft',
          floor: 2,
          points: corePts2,
          speedFactor: 1.65,
          intensity: 0.95,
          label: `${inletDoor.label} → ${outletDoor.label} (Lurus Cepat)`,
        },
        {
          id: 'draft-f2-side',
          kind: 'direct_draft',
          floor: 2,
          points: offsetStreamPoints(corePts2, 0.2, 0.22, 0),
          speedFactor: 1.5,
          intensity: 0.78,
          label: 'Balkon Lurus Atas',
        },
      )
      roomHitSet.add('R. Santai Lt.2')
      if (!directDraftMessage) {
        directDraftMessage =
          `Pola lorong lurus terdeteksi di Lantai 2: angin langsung keluar dari ${inletDoor.label} → ${outletDoor.label}.`
      }
    }
  }

  // ---- 2) CROSS-VENTILATION PER FLOOR ----
  const routeFloorCross = (floor: 1 | 2) => {
    const fY = floor === 1 ? FLOOR1_Y : FLOOR2_Y
    const inlets = openings.filter((o) => o.floor === floor && o.role === 'inlet')
    const outlets = openings.filter(
      (o) => o.floor === floor && (o.role === 'outlet' || o.role === 'venturi'),
    )
    if (inlets.length === 0 || outlets.length === 0) return

    const usedOut = new Map<string, number>()
    inlets.forEach((inp) => {
      // Skip duplicating the exact main->back direct draft pair
      const candidates = outlets
        .filter((out) => out.side !== inp.side)
        .filter((out) => {
          if (
            directDraftDetected &&
            ((inp.id === 'd-main' && out.id === 'd-back') ||
              (inp.id === 'd-back' && out.id === 'd-main') ||
              (inp.id === 'd-balc-f' && out.id === 'd-balc-b') ||
              (inp.id === 'd-balc-b' && out.id === 'd-balc-f'))
          ) {
            return false
          }
          return true
        })
        .sort((a, b) => {
          const scoreA = dist3(inp.pos, a.pos) + (usedOut.get(a.id) ?? 0) * 2.5
          const scoreB = dist3(inp.pos, b.pos) + (usedOut.get(b.id) ?? 0) * 2.5
          return scoreA - scoreB
        })

      const target = candidates[0] ?? outlets.filter((o) => o.side !== inp.side)[0]
      if (!target) return
      usedOut.set(target.id, (usedOut.get(target.id) ?? 0) + 1)

      const inInside = pushInside(inp, 0.95)
      const outInside = pushInside(target, 0.95)
      // Gently bend through central corridor spine so streamlines sweep rooms naturally
      const centerX =
        Math.sign(inp.pos[0]) === Math.sign(target.pos[0])
          ? (inInside[0] + outInside[0]) * 0.5
          : midCx * 0.55 + (inInside[0] + outInside[0]) * 0.225
      const centerZ = (inInside[2] + outInside[2]) * 0.5
      const pts: Array<[number, number, number]> = [
        pullOutside(inp, 2.0),
        inp.pos,
        inInside,
        [centerX, fY + 1.32, centerZ],
        outInside,
        target.pos,
        pullOutside(target, 2.2),
      ]
      streams.push({
        id: `cross-${inp.id}-${target.id}`,
        kind: 'cross',
        floor,
        points: pts,
        speedFactor: 0.92 + Math.min(0.45, Math.abs(inp.pressureScore - target.pressureScore) * 0.25),
        intensity: 0.85,
        label: `${inp.label} → ${target.label}`,
      })
      // Secondary slightly offset ribbon for volumetric clarity
      streams.push({
        id: `cross-sub-${inp.id}-${target.id}`,
        kind: 'cross',
        floor,
        points: offsetStreamPoints(pts, 0.14, 0.2, 0.12),
        speedFactor: 0.84,
        intensity: 0.65,
        label: `${inp.label} → ${target.label}`,
      })

      roomHitSet.add(inp.roomName)
      roomHitSet.add(target.roomName)
    })
  }

  routeFloorCross(1)
  if (stories === 2) routeFloorCross(2)

  // ---- 3) THERMAL STACK EFFECT (Floor 1 -> Stairwell -> Floor 2) ----
  if (stories === 2 && windState.stackEffect) {
    const f1Inlets = openings.filter((o) => o.floor === 1 && o.role === 'inlet')
    const f2Outlets = openings.filter(
      (o) => o.floor === 2 && (o.role === 'outlet' || o.role === 'venturi'),
    )
    if (f1Inlets.length > 0 && f2Outlets.length > 0) {
      const inp = f1Inlets[0]
      const out = f2Outlets[0]
      const sx = (m.stairwellHole.minX + m.stairwellHole.maxX) / 2
      const sz = (m.stairwellHole.minZ + m.stairwellHole.maxZ) / 2
      const stackPts: Array<[number, number, number]> = [
        pullOutside(inp, 1.8),
        inp.pos,
        [sx + 0.1, FLOOR1_Y + 1.5, sz + 0.35],
        [sx, FLOOR1_Y + WALL1_H + 0.25, sz],
        [sx + 0.35, FLOOR2_Y + 1.55, sz - 0.15],
        pushInside(out, 0.75),
        out.pos,
        pullOutside(out, 2.2),
      ]
      streams.push({
        id: 'stack-stairwell-1',
        kind: 'stack',
        floor: 0,
        points: stackPts,
        speedFactor: 0.78,
        intensity: 0.88,
        label: `Efek Cerobong: ${inp.label} → Tangga → ${out.label}`,
      })
      streams.push({
        id: 'stack-stairwell-2',
        kind: 'stack',
        floor: 0,
        points: offsetStreamPoints(stackPts, -0.14, 0.1, 0.14),
        speedFactor: 0.7,
        intensity: 0.65,
        label: 'Efek Cerobong Sekunder',
      })
      roomHitSet.add('Tangga & Baca Lt.2')
    }
  }

  // ---- 4) EXTERIOR DEFLECTION STREAMLINES (Always shown!) ----
  const perpX = -flowDirVec[2]
  const perpZ = flowDirVec[0]
  const spanR = Math.max(m.halfW, m.halfD) + 4.4
  const roofPeakY =
    stories === 2 ? FLOOR2_Y + WALL2_H + 2.4 : FLOOR1_Y + WALL1_H + 2.1

  const sideOffsets = [
    { lat: m.halfW + 1.8, y: 1.55 },
    { lat: -(m.halfW + 1.8), y: 1.55 },
    { lat: -0.9, y: roofPeakY + 0.65 },
    { lat: 1.1, y: roofPeakY + 0.45 },
  ]
  sideOffsets.forEach((so, i) => {
    const startX = -flowDirVec[0] * spanR + perpX * so.lat
    const startZ = -flowDirVec[2] * spanR + perpZ * so.lat
    const midX = perpX * so.lat * 1.15
    const midZ = perpZ * so.lat * 1.15
    const endX = flowDirVec[0] * spanR + perpX * so.lat
    const endZ = flowDirVec[2] * spanR + perpZ * so.lat
    const rise = i >= 2 ? 0.9 : 0.15
    streams.push({
      id: `ext-${i}`,
      kind: 'exterior',
      floor: 0,
      points: [
        [startX, Math.max(0.9, so.y - 0.35), startZ],
        [startX * 0.4 + midX * 0.6, so.y + rise * 0.6, startZ * 0.4 + midZ * 0.6],
        [midX, so.y + rise, midZ],
        [endX * 0.4 + midX * 0.6, so.y + rise * 0.5, endZ * 0.4 + midZ * 0.6],
        [endX, Math.max(0.9, so.y - 0.35), endZ],
      ],
      speedFactor: 1.15,
      intensity: 0.38,
      label: 'Aliran Luar',
    })
  })

  // ---- 5) DETERMINISTIC ANALYTICS ----
  const inlets = openings.filter((o) => o.role === 'inlet')
  const outlets = openings.filter((o) => o.role === 'outlet' || o.role === 'venturi')
  const blocked = openings.filter((o) => o.role === 'blocked')

  const inletArea = inlets.reduce((s, o) => s + o.areaM2, 0)
  const outletArea = outlets.reduce((s, o) => s + o.areaM2, 0)
  const effArea = Math.min(inletArea, outletArea)
  const floorHeight = stories === 2 ? WALL1_H + WALL2_H : WALL1_H
  const volumeM3 = Math.max(60, W * D * floorHeight)
  // Simplified ASHRAE natural cross-ventilation estimate: Q = Cv * A * v (Cv ~ 0.35–0.55)
  const achRaw = (3600 * 0.42 * effArea * windState.speedMs) / volumeM3
  const ach = Number(Math.min(35, Math.max(0, achRaw)).toFixed(1))

  const allRooms =
    stories === 2
      ? [
          'R. Keluarga Lt.1',
          'Dapur & Makan Lt.1',
          'Kamar 1 Lt.1',
          'Kamar 2 Lt.1',
          'R. Santai Lt.2',
          'Kamar Utama Lt.2',
          'Kamar 3 Lt.2',
        ]
      : ['R. Keluarga Lt.1', 'Dapur & Makan Lt.1', 'Kamar 1 Lt.1', 'Kamar 2 Lt.1']

  const deadZones = allRooms.filter((r) => !roomHitSet.has(r))
  const interiorStreams = streams.filter((s) => s.kind !== 'exterior')

  let score = 15
  if (inlets.length > 0 && outlets.length > 0) {
    const balanceRatio = Math.min(inletArea, outletArea) / Math.max(0.01, Math.max(inletArea, outletArea))
    const coverageRatio = (allRooms.length - deadZones.length) / Math.max(1, allRooms.length)
    score = Math.round(35 + balanceRatio * 25 + coverageRatio * 30 + Math.min(10, ach))
    if (directDraftDetected) {
      // Straight-through draft wastes airflow down the corridor without comforting side rooms
      score = Math.max(42, score - 18)
    }
  } else if (inlets.length > 0 || outlets.length > 0) {
    score = 28
  } else {
    score = 10
  }
  score = Math.max(0, Math.min(100, score))

  let grade: WindAnalytics['grade']
  if (inlets.length === 0 || outlets.length === 0 || interiorStreams.length === 0) {
    grade = 'Pengap'
  } else if (directDraftDetected) {
    grade = 'Aliran Cepat (Tusuk Sate)'
  } else if (score >= 76 && deadZones.length <= 1) {
    grade = 'Optimal'
  } else {
    grade = 'Cukup'
  }

  let summaryNote: string
  if (inlets.length === 0 || outlets.length === 0) {
    summaryNote = 'Sirkulasi terhenti! Buka minimal 1 bukaan di sisi angin masuk dan 1 di sisi berlawanan.'
  } else if (directDraftDetected) {
    summaryNote = 'Udara terlalu cepat keluar lewat lorong lurus. Coba tutup pintu belakang atau buka jendela samping.'
  } else if (deadZones.length === 0) {
    summaryNote = 'Ventilasi silang ideal — seluruh ruangan utama mendapatkan sirkulasi udara segar.'
  } else {
    summaryNote = `${deadZones.length} ruang belum mendapat aliran silang langsung dari arah angin ini.`
  }

  return {
    flowDirVec,
    windFromVec,
    openings,
    streams,
    analytics: {
      score,
      grade,
      ach,
      inletCount: inlets.length,
      outletCount: outlets.length,
      blockedCount: blocked.length,
      inletLabels: inlets.slice(0, 4).map((o) => o.label),
      outletLabels: outlets.slice(0, 4).map((o) => o.label),
      directDraftDetected,
      directDraftMessage,
      deadZones,
      summaryNote,
    },
  }
}
