export const WALL_T = 0.15
export const INTERIOR_WALL_T = 0.1
export const INTERIOR_DOOR_W = 0.86
export const INTERIOR_DOOR_H = 2.08

export const BASE_Y = 0.44
export const FLOOR1_Y = BASE_Y + 0.06 // 0.50 m
export const WALL1_H = 3.15
export const SLAB2_Y = BASE_Y + WALL1_H // 3.59 m
export const SLAB2_H = 0.18
export const FLOOR2_Y = SLAB2_Y + SLAB2_H // 3.77 m
export const WALL2_H = 3.0

export const EYE_HEIGHT_STAND = 1.62
export const EYE_HEIGHT_CROUCH = 1.15
export const PLAYER_RADIUS = 0.24
export const FPS_FOV = 76
export const ORBIT_FOV = 38

export interface WallOpening {
  cx: number
  width: number
  bottomY: number
  height: number
}

export interface Collider2D {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  tag?: 'stair-rail' | 'door-main' | 'door-backTerrace' | 'door-balcony' | 'door-backBalcony'
}

export interface RoomPreset {
  id: string
  label: string
  floor: 1 | 2
  x: number
  z: number
  yaw: number
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export function getFootprint(floorArea: number, stories: 1 | 2): { W: number; D: number } {
  const perFloor = stories === 2 && floorArea > 0 ? floorArea / 2 : floorArea
  if (perFloor <= 0) {
    return { W: 8.0, D: 10.0 }
  }
  const W = clamp(Math.sqrt(perFloor * 1.25), 7.6, 10.6)
  const D = clamp(W * 1.25, 9.6, 12.6)
  return { W, D }
}

export interface HouseLayoutMetrics {
  W: number
  D: number
  halfW: number
  halfD: number
  stories: 1 | 2
  leftRoomX: number
  rightRoomX: number
  frontColumnX: number
  zBed1Back: number
  zBathFront: number
  zBathBack: number
  zBackTerraceFront: number
  bed1DoorZ: number
  bathDoorZ: number
  bed2DoorZ: number
  mainDoor: {
    cx: number
    width: number
    height: number
    passMinX: number
    passMaxX: number
  }
  backTerraceDoor: {
    cx: number
    width: number
    height: number
    passMinX: number
    passMaxX: number
  }
  balconyDoor: {
    cx: number
    width: number
    height: number
    passMinX: number
    passMaxX: number
  }
  backBalconyDoor: {
    cx: number
    width: number
    height: number
    passMinX: number
    passMaxX: number
  }
  porch: {
    x: number
    w: number
    d: number
    frontZ: number
    stepX: number
    stepW: number
    colX: number
    colZ: number
  }
  carport: {
    x: number
    w: number
    d: number
    frontZ: number
  }
  backTerrace: {
    x: number
    w: number
    zCenter: number
    d: number
  }
  backGarden: {
    d: number
    zCenter: number
  }
  wallSpans: {
    backRightWallCx: number
    backRightWallLen: number
    leftMainWallCz: number
    leftMainWallLen: number
    backTerraceWallCx: number
    backTerraceWallLen: number
  }
  stair: {
    x: number
    z: number
    width: number
    runD: number
    bottomZ: number
    topZ: number
  }
  stairwellHole: {
    minX: number
    maxX: number
    minZ: number
    maxZ: number
  }
  furniture: {
    bed1: { x: number; z: number; w: number; d: number }
    wardrobe1: { x: number; z: number; w: number; d: number }
    bed2: { x: number; z: number; w: number; d: number }
    wardrobe2: { x: number; z: number; w: number; d: number }
  }
  openings: {
    groundFront: WallOpening[]
    groundBackRight: WallOpening[]
    groundBackTerrace: WallOpening[]
    groundRight: WallOpening[]
    groundLeft: WallOpening[]
    upperFront: WallOpening[]
    upperBackRight: WallOpening[]
    upperBackBalcony: WallOpening[]
    upperRight: WallOpening[]
    upperLeft: WallOpening[]
  }
  siteBounds: {
    minX: number
    maxX: number
    minZ: number
    maxZ: number
  }
}

export function getHouseLayoutMetrics(
  W: number,
  D: number,
  stories: 1 | 2,
): HouseLayoutMetrics {
  const halfW = W / 2
  const halfD = D / 2

  // Grid partition axes: wide open central vista (~2.0-2.7m) with roomy bedrooms on both flanks
  const leftRoomX = -W * 0.11
  const rightRoomX = W * 0.15
  const frontColumnX = leftRoomX

  const zBed1Back = D * 0.18
  const zBathFront = D * 0.07
  const zBathBack = -D * 0.12
  const zBackTerraceFront = -D * 0.34

  // Interior doorway centers
  const bed1DoorZ = zBed1Back + 0.58
  const bathDoorZ = (zBathFront + zBathBack) / 2
  const bed2DoorZ = zBathBack - 0.62

  // Exterior doors
  const rightBayCx = (leftRoomX + halfW) / 2
  const mainDoorCx = clamp(rightBayCx - 0.25, leftRoomX + 0.9, halfW - 1.1)
  const mainDoorWidth = 1.38
  const mainDoorHeight = 2.2

  const balconyDoorCx = clamp(rightBayCx + 0.05, leftRoomX + 1.15, halfW - 1.15)
  const balconyDoorWidth = 1.95
  const balconyDoorHeight = 2.15

  const backTerraceWallLeft = -halfW + WALL_T / 2
  const backTerraceWallRight = rightRoomX + WALL_T / 2
  const backTerraceWallCx = (backTerraceWallLeft + backTerraceWallRight) / 2
  const backTerraceWallLen = backTerraceWallRight - backTerraceWallLeft

  // Back sliding door aligned with open central vista (completely clear of far-left kitchen!)
  const backDoorWidth = Math.min(1.95, rightRoomX - leftRoomX - 0.18)
  const backDoorCx = clamp((leftRoomX + rightRoomX) / 2, leftRoomX + 0.1, rightRoomX - 1.05)
  const backDoorHeight = 2.16

  // Porch & Carport & Back Terrace & Back Garden
  const porchW = halfW - leftRoomX
  const porchD = 1.4
  const porchX = (leftRoomX + halfW) / 2

  const carportW = leftRoomX - -halfW
  const carportD = 4.1
  const carportX = (-halfW + leftRoomX) / 2

  const backTerraceD = zBackTerraceFront - -halfD
  const backTerraceW = rightRoomX - -halfW
  const backTerraceX = (-halfW + rightRoomX) / 2
  const backTerraceZCenter = (-halfD + zBackTerraceFront) / 2

  const backGardenD = 1.65
  const backGardenZCenter = -halfD - backGardenD / 2

  // Wall segment spans
  const backRightLeft = rightRoomX - WALL_T / 2
  const backRightRight = halfW + WALL_T / 2
  const backRightWallCx = (backRightLeft + backRightRight) / 2
  const backRightWallLen = backRightRight - backRightLeft

  const leftMainStart = zBackTerraceFront - WALL_T / 2
  const leftMainEnd = halfD - WALL_T / 2
  const leftMainWallCz = (leftMainStart + leftMainEnd) / 2
  const leftMainWallLen = leftMainEnd - leftMainStart

  // Staircase (straight flight against mid-left wall, rising bottomZ -> topZ toward -Z)
  const stairWidth = 0.86
  const stairX = -halfW + 0.12 + stairWidth / 2
  const stairRunD = Math.min(2.45, D * 0.25)
  const stairBottomZ = zBed1Back - 0.85
  const stairTopZ = stairBottomZ - stairRunD
  const stairZ = (stairBottomZ + stairTopZ) / 2

  const stairwellHole = {
    minX: -halfW + 0.08,
    maxX: stairX + stairWidth / 2 + 0.06,
    minZ: stairTopZ,
    maxZ: Math.min(zBed1Back - 0.1, stairBottomZ + 0.1),
  }

  // Exact furniture boxes shared between 3D interior & collision engine
  const furniture = {
    bed1: { x: -halfW + 0.96, z: halfD - 0.94, w: 1.66, d: 1.38 },
    wardrobe1: { x: -halfW + 0.72, z: zBed1Back + 0.28, w: 1.0, d: 0.44 },
    bed2: { x: halfW - 0.96, z: -halfD + 1.02, w: 1.66, d: 1.38 },
    wardrobe2: { x: halfW - 0.68, z: zBathBack - 0.28, w: 1.0, d: 0.44 },
  }

  // Note: for Right/Left walls rotated by +Math.PI/2 around Y, local +X = -worldZ
  const toSideLocal = (worldZ: number, wallCz: number) => wallCz - worldZ

  const winBed1FrontCx = (-halfW + leftRoomX) / 2
  const winBed2BackCx = backRightWallCx
  const winLivingRightWorldZ = (zBathFront + halfD) / 2
  const winBathRightWorldZ = (zBathFront + zBathBack) / 2
  const winBed2RightWorldZ = (-halfD + zBathBack) / 2
  const winBed1LeftWorldZ = (zBed1Back + halfD) / 2
  const winMidLeftWorldZ = (zBackTerraceFront + zBed1Back) / 2

  return {
    W,
    D,
    halfW,
    halfD,
    stories,
    leftRoomX,
    rightRoomX,
    frontColumnX,
    zBed1Back,
    zBathFront,
    zBathBack,
    zBackTerraceFront,
    bed1DoorZ,
    bathDoorZ,
    bed2DoorZ,
    mainDoor: {
      cx: mainDoorCx,
      width: mainDoorWidth,
      height: mainDoorHeight,
      passMinX: mainDoorCx - 0.62,
      passMaxX: mainDoorCx + 0.26,
    },
    backTerraceDoor: {
      cx: backDoorCx,
      width: backDoorWidth,
      height: backDoorHeight,
      passMinX: backDoorCx + 0.02,
      passMaxX: backDoorCx + backDoorWidth / 2 - 0.08,
    },
    balconyDoor: {
      cx: balconyDoorCx,
      width: balconyDoorWidth,
      height: balconyDoorHeight,
      passMinX: balconyDoorCx + 0.02,
      passMaxX: balconyDoorCx + 0.9,
    },
    backBalconyDoor: {
      cx: backDoorCx,
      width: backDoorWidth,
      height: backDoorHeight,
      passMinX: backDoorCx + 0.02,
      passMaxX: backDoorCx + backDoorWidth / 2 - 0.08,
    },
    porch: {
      x: porchX,
      w: porchW,
      d: porchD,
      frontZ: halfD,
      stepX: mainDoorCx,
      stepW: 1.6,
      colX: leftRoomX + 0.16,
      colZ: halfD + porchD - 0.16,
    },
    carport: {
      x: carportX,
      w: carportW,
      d: carportD,
      frontZ: halfD,
    },
    backTerrace: {
      x: backTerraceX,
      w: backTerraceW,
      zCenter: backTerraceZCenter,
      d: backTerraceD,
    },
    backGarden: {
      d: backGardenD,
      zCenter: backGardenZCenter,
    },
    wallSpans: {
      backRightWallCx,
      backRightWallLen,
      leftMainWallCz,
      leftMainWallLen,
      backTerraceWallCx,
      backTerraceWallLen,
    },
    stair: {
      x: stairX,
      z: stairZ,
      width: stairWidth,
      runD: stairRunD,
      bottomZ: stairBottomZ,
      topZ: stairTopZ,
    },
    stairwellHole,
    furniture,
    openings: {
      groundFront: [
        { cx: winBed1FrontCx, width: Math.min(1.35, carportW - 0.8), bottomY: 0.85, height: 1.35 },
        { cx: mainDoorCx, width: mainDoorWidth, bottomY: 0, height: mainDoorHeight },
      ],
      groundBackRight: [
        {
          cx: winBed2BackCx - backRightWallCx,
          width: Math.min(1.35, backRightWallLen - 0.7),
          bottomY: 0.9,
          height: 1.25,
        },
      ],
      groundBackTerrace: [
        {
          cx: backDoorCx - backTerraceWallCx,
          width: backDoorWidth,
          bottomY: 0,
          height: backDoorHeight,
        },
      ],
      groundRight: [
        { cx: toSideLocal(winLivingRightWorldZ, 0), width: 1.4, bottomY: 0.85, height: 1.35 },
        { cx: toSideLocal(winBathRightWorldZ, 0), width: 0.7, bottomY: 1.78, height: 0.52 },
        { cx: toSideLocal(winBed2RightWorldZ, 0), width: 1.2, bottomY: 0.92, height: 1.2 },
      ],
      groundLeft: [
        {
          cx: toSideLocal(winBed1LeftWorldZ, leftMainWallCz),
          width: 1.15,
          bottomY: 0.92,
          height: 1.25,
        },
        {
          cx: toSideLocal(winMidLeftWorldZ, leftMainWallCz),
          width: 1.35,
          bottomY: 0.92,
          height: 1.25,
        },
      ],
      upperFront: [
        { cx: winBed1FrontCx, width: Math.min(1.45, carportW - 0.75), bottomY: 0.82, height: 1.25 },
        { cx: balconyDoorCx, width: balconyDoorWidth, bottomY: 0, height: balconyDoorHeight },
      ],
      upperBackRight: [
        {
          cx: winBed2BackCx - backRightWallCx,
          width: Math.min(1.35, backRightWallLen - 0.7),
          bottomY: 0.85,
          height: 1.25,
        },
      ],
      upperBackBalcony: [
        {
          cx: backDoorCx - backTerraceWallCx,
          width: backDoorWidth,
          bottomY: 0,
          height: backDoorHeight,
        },
      ],
      upperRight: [
        { cx: toSideLocal(winLivingRightWorldZ, 0), width: 1.4, bottomY: 0.82, height: 1.3 },
        { cx: toSideLocal(winBathRightWorldZ, 0), width: 0.7, bottomY: 1.72, height: 0.52 },
        { cx: toSideLocal(winBed2RightWorldZ, 0), width: 1.2, bottomY: 0.85, height: 1.2 },
      ],
      upperLeft: [
        {
          cx: toSideLocal(winBed1LeftWorldZ, leftMainWallCz),
          width: 1.15,
          bottomY: 0.85,
          height: 1.2,
        },
        {
          cx: toSideLocal(winMidLeftWorldZ, leftMainWallCz),
          width: 1.25,
          bottomY: 0.65,
          height: 1.55,
        },
      ],
    },
    siteBounds: {
      minX: -halfW - 1.55,
      maxX: halfW + 1.55,
      minZ: -halfD - backGardenD - 0.15,
      maxZ: halfD + carportD + 0.15,
    },
  }
}

export function getRoomPresets(W: number, D: number, stories: 1 | 2): RoomPreset[] {
  const m = getHouseLayoutMetrics(W, D, stories)
  const presets: RoomPreset[] = [
    {
      id: 'porch',
      label: 'Teras Depan',
      floor: 1,
      x: m.mainDoor.cx - 0.17,
      z: m.halfD + 0.92,
      yaw: 0,
    },
    {
      id: 'living',
      label: 'R. Keluarga',
      floor: 1,
      x: m.rightRoomX - 0.18,
      z: (m.zBathFront + m.halfD) / 2 + 0.25,
      yaw: -Math.PI * 0.45,
    },
    {
      id: 'kitchen',
      label: 'Dapur & Makan',
      floor: 1,
      x: (m.leftRoomX + m.rightRoomX) / 2,
      z: (m.zBackTerraceFront + m.zBathBack) / 2,
      yaw: Math.PI * 0.35,
    },
    {
      id: 'bedroom1',
      label: 'Kamar 1',
      floor: 1,
      x: m.leftRoomX - 0.55,
      z: m.bed1DoorZ,
      yaw: Math.PI * 0.3,
    },
    {
      id: 'bedroom2',
      label: 'Kamar 2',
      floor: 1,
      x: m.rightRoomX + 0.58,
      z: m.bed2DoorZ,
      yaw: -Math.PI * 0.2,
    },
    {
      id: 'bath1',
      label: 'KM Lt. 1',
      floor: 1,
      x: m.rightRoomX + 0.52,
      z: m.bathDoorZ,
      yaw: -Math.PI * 0.5,
    },
    {
      id: 'backterrace',
      label: 'Teras Blkg',
      floor: 1,
      x: m.backTerrace.x + 0.15,
      z: m.backTerrace.zCenter,
      yaw: Math.PI * 0.95,
    },
  ]

  if (stories === 2) {
    presets.push(
      {
        id: 'lounge2',
        label: 'R. Santai Lt. 2',
        floor: 2,
        x: m.rightRoomX - 0.15,
        z: (m.zBathFront + m.halfD) / 2 + 0.15,
        yaw: -Math.PI * 0.45,
      },
      {
        id: 'master',
        label: 'Kamar Utama',
        floor: 2,
        x: m.leftRoomX - 0.55,
        z: m.bed1DoorZ,
        yaw: Math.PI * 0.3,
      },
      {
        id: 'bedroom3',
        label: 'Kamar 3',
        floor: 2,
        x: m.rightRoomX + 0.58,
        z: m.bed2DoorZ,
        yaw: -Math.PI * 0.2,
      },
      {
        id: 'bath2',
        label: 'KM Lt. 2',
        floor: 2,
        x: m.rightRoomX + 0.52,
        z: m.bathDoorZ,
        yaw: -Math.PI * 0.5,
      },
      {
        id: 'balcony',
        label: 'Balkon Depan',
        floor: 2,
        x: m.balconyDoor.cx + 0.44,
        z: m.halfD + 0.46,
        yaw: Math.PI * 0.92,
      },
      {
        id: 'backbalcony',
        label: 'Balkon Blkg',
        floor: 2,
        x: m.backTerrace.x + 0.15,
        z: m.backTerrace.zCenter,
        yaw: Math.PI * 0.95,
      },
    )
  }

  return presets
}

export function getZoneName(
  x: number,
  z: number,
  floor: 1 | 2,
  W: number,
  D: number,
  stories: 1 | 2,
): string {
  const m = getHouseLayoutMetrics(W, D, stories)
  if (
    stories === 2 &&
    x >= m.stairwellHole.minX - 0.12 &&
    x <= m.stairwellHole.maxX + 0.12 &&
    z >= m.stair.topZ - 0.18 &&
    z <= m.stair.bottomZ + 0.18
  ) {
    return 'Tangga'
  }

  if (floor === 2) {
    if (z > m.halfD + 0.05) return 'Lantai 2 · Balkon Depan'
    if (x < m.rightRoomX && z < m.zBackTerraceFront) return 'Lantai 2 · Balkon Belakang'
    if (x < m.leftRoomX && z >= m.zBed1Back) return 'Lantai 2 · Kamar Utama'
    if (x >= m.rightRoomX && z <= m.zBathFront && z >= m.zBathBack) return 'Lantai 2 · Kamar Mandi'
    if (x >= m.rightRoomX && z < m.zBathBack) return 'Lantai 2 · Kamar Tidur 3'
    if (z < m.stair.topZ && x < m.rightRoomX) return 'Lantai 2 · Area Baca & Tangga'
    return 'Lantai 2 · Ruang Santai'
  }

  if (z > m.halfD + 0.05) {
    if (x < m.leftRoomX && Math.abs(x) <= m.halfW + 0.2 && z <= m.halfD + m.carport.d) {
      return 'Carport'
    }
    if (x >= m.leftRoomX && x <= m.halfW + 0.1 && z <= m.halfD + m.porch.d + 0.05) {
      return 'Teras Depan'
    }
    return 'Taman Depan'
  }
  if (z < -m.halfD - 0.05 || Math.abs(x) > m.halfW + 0.05) {
    return z < -m.halfD ? 'Taman Belakang' : 'Halaman'
  }
  if (x < m.rightRoomX && z < m.zBackTerraceFront) return 'Lantai 1 · Teras Belakang'
  if (x < m.leftRoomX && z >= m.zBed1Back) return 'Lantai 1 · Kamar Tidur 1'
  if (x >= m.rightRoomX && z <= m.zBathFront && z >= m.zBathBack) return 'Lantai 1 · Kamar Mandi'
  if (x >= m.rightRoomX && z < m.zBathBack) return 'Lantai 1 · Kamar Tidur 2'
  if (x < m.rightRoomX && z < m.zBathFront) return 'Lantai 1 · Dapur & Makan'
  return 'Lantai 1 · Ruang Keluarga'
}

function pushDoorwayWallZ(
  colliders: Collider2D[],
  wallX: number,
  minZ: number,
  maxZ: number,
  doorCenterZ: number,
  doorW: number,
  halfT: number,
) {
  const gapMin = doorCenterZ - doorW / 2 + 0.04
  const gapMax = doorCenterZ + doorW / 2 - 0.04
  if (gapMin > minZ + 0.03) {
    colliders.push({ minX: wallX - halfT, maxX: wallX + halfT, minZ, maxZ: gapMin })
  }
  if (gapMax < maxZ - 0.03) {
    colliders.push({ minX: wallX - halfT, maxX: wallX + halfT, minZ: gapMax, maxZ })
  }
}

export function buildFloorColliders(
  W: number,
  D: number,
  stories: 1 | 2,
  floor: 1 | 2,
  opts: {
    mainDoorOpen: boolean
    backTerraceDoorOpen: boolean
    balconyDoorOpen: boolean
    backBalconyDoorOpen: boolean
    hasWalls: boolean
    tiled: boolean
  },
): Collider2D[] {
  const m = getHouseLayoutMetrics(W, D, stories)
  const colliders: Collider2D[] = []
  // Keep exact inner wall plane at halfWT, extend outer side slightly thicker to prevent edge tunneling
  const innerT = WALL_T / 2 + 0.015
  const outerT = WALL_T * 1.45
  const halfIT = INTERIOR_WALL_T / 2 + 0.015

  if (opts.hasWalls) {
    // Back-Right wall (behind Bedroom 2 / Bedroom 3)
    colliders.push({
      minX: m.rightRoomX - innerT,
      maxX: m.halfW + outerT,
      minZ: -m.halfD - outerT,
      maxZ: -m.halfD + innerT,
    })

    // Full Right exterior wall
    colliders.push({
      minX: m.halfW - innerT,
      maxX: m.halfW + outerT,
      minZ: -m.halfD - outerT,
      maxZ: m.halfD + outerT,
    })

    // Left exterior wall (front -> zBackTerraceFront; recessed behind that)
    colliders.push({
      minX: -m.halfW - outerT,
      maxX: -m.halfW + innerT,
      minZ: m.zBackTerraceFront - innerT,
      maxZ: m.halfD + outerT,
    })

    // Back-Left recessed partition wall with sliding door
    const backDoorOpen = floor === 1 ? opts.backTerraceDoorOpen : opts.backBalconyDoorOpen
    const backDoor = floor === 1 ? m.backTerraceDoor : m.backBalconyDoor
    if (backDoorOpen) {
      colliders.push(
        {
          minX: -m.halfW - outerT,
          maxX: backDoor.passMinX,
          minZ: m.zBackTerraceFront - innerT,
          maxZ: m.zBackTerraceFront + innerT,
        },
        {
          minX: backDoor.passMaxX,
          maxX: m.rightRoomX + innerT,
          minZ: m.zBackTerraceFront - innerT,
          maxZ: m.zBackTerraceFront + innerT,
        },
      )
    } else {
      colliders.push({
        minX: -m.halfW - outerT,
        maxX: m.rightRoomX + innerT,
        minZ: m.zBackTerraceFront - innerT,
        maxZ: m.zBackTerraceFront + innerT,
        tag: floor === 1 ? 'door-backTerrace' : 'door-backBalcony',
      })
    }

    // Front wall with MainDoor (Floor 1) or BalconyDoor (Floor 2)
    if (floor === 1) {
      if (opts.mainDoorOpen) {
        colliders.push(
          {
            minX: -m.halfW - outerT,
            maxX: m.mainDoor.passMinX,
            minZ: m.halfD - innerT,
            maxZ: m.halfD + outerT,
          },
          {
            minX: m.mainDoor.passMaxX,
            maxX: m.halfW + outerT,
            minZ: m.halfD - innerT,
            maxZ: m.halfD + outerT,
          },
        )
      } else {
        colliders.push({
          minX: -m.halfW - outerT,
          maxX: m.halfW + outerT,
          minZ: m.halfD - innerT,
          maxZ: m.halfD + outerT,
          tag: 'door-main',
        })
      }
    } else {
      if (opts.balconyDoorOpen) {
        colliders.push(
          {
            minX: -m.halfW - outerT,
            maxX: m.balconyDoor.passMinX,
            minZ: m.halfD - innerT,
            maxZ: m.halfD + outerT,
          },
          {
            minX: m.balconyDoor.passMaxX,
            maxX: m.halfW + outerT,
            minZ: m.halfD - innerT,
            maxZ: m.halfD + outerT,
          },
        )
      } else {
        colliders.push({
          minX: -m.halfW - outerT,
          maxX: m.halfW + outerT,
          minZ: m.halfD - innerT,
          maxZ: m.halfD + outerT,
          tag: 'door-balcony',
        })
      }
    }
  }

  // Floor 1 exterior objects: Porch column, Parked Car in Carport, Back Garden perimeter walls
  if (floor === 1 && opts.hasWalls) {
    colliders.push({
      minX: m.porch.colX - 0.18,
      maxX: m.porch.colX + 0.18,
      minZ: m.porch.colZ - 0.18,
      maxZ: m.porch.colZ + 0.18,
    })

    // Parked Car collision box inside carport
    colliders.push({
      minX: m.carport.x - 0.84,
      maxX: m.carport.x + 0.84,
      minZ: m.halfD + 0.42,
      maxZ: m.halfD + 3.65,
    })

    // Back garden wall perimeter
    const gardenBackZ = -m.halfD - m.backGarden.d
    colliders.push(
      { minX: -m.halfW - 0.1, maxX: m.halfW + 0.1, minZ: gardenBackZ - 0.1, maxZ: gardenBackZ + 0.1 },
      { minX: -m.halfW - 0.1, maxX: -m.halfW + 0.1, minZ: gardenBackZ, maxZ: -m.halfD },
      { minX: m.halfW - 0.1, maxX: m.halfW + 0.1, minZ: gardenBackZ, maxZ: -m.halfD },
    )
  }

  // Floor 2 perimeter guardrails: Front Balcony + Back Balcony + Stairwell Hole
  if (floor === 2) {
    const railT = 0.08
    // Front Balcony (over porch)
    const fbMinX = m.leftRoomX - 0.06
    const fbMaxX = m.halfW + 0.08
    const fbMaxZ = m.halfD + m.porch.d + 0.08
    colliders.push(
      { minX: fbMinX, maxX: fbMaxX, minZ: fbMaxZ - railT, maxZ: fbMaxZ + railT },
      { minX: fbMinX - railT, maxX: fbMinX + railT, minZ: m.halfD, maxZ: fbMaxZ + railT },
      { minX: fbMaxX - railT, maxX: fbMaxX + railT, minZ: m.halfD, maxZ: fbMaxZ + railT },
    )

    // Back Balcony (over Teras Belakang)
    const bbMinX = -m.halfW - 0.04
    const bbMaxX = m.rightRoomX + 0.04
    const bbMinZ = -m.halfD - 0.04
    colliders.push(
      { minX: bbMinX, maxX: bbMaxX, minZ: bbMinZ - railT, maxZ: bbMinZ + railT },
      { minX: bbMinX - railT, maxX: bbMinX + railT, minZ: bbMinZ, maxZ: m.zBackTerraceFront },
    )

    // Stairwell safety railings (Right side & Front side; Left is exterior wall, Back minZ stays open)
    const h = m.stairwellHole
    colliders.push(
      { minX: h.maxX - 0.05, maxX: h.maxX + 0.05, minZ: h.minZ, maxZ: h.maxZ, tag: 'stair-rail' },
      { minX: h.minX, maxX: h.maxX + 0.05, minZ: h.maxZ - 0.05, maxZ: h.maxZ + 0.05, tag: 'stair-rail' },
    )
  }

  // Interior partition walls & room furniture (both Floor 1 and Floor 2 share structural walls)
  if (opts.tiled && opts.hasWalls) {
    // 1) Front-Left Bedroom (R. TDR 1 / Kamar Utama)
    colliders.push({
      minX: -m.halfW + 0.04,
      maxX: m.leftRoomX,
      minZ: m.zBed1Back - halfIT,
      maxZ: m.zBed1Back + halfIT,
    })
    pushDoorwayWallZ(
      colliders,
      m.leftRoomX,
      m.zBed1Back,
      m.halfD,
      m.bed1DoorZ,
      INTERIOR_DOOR_W,
      halfIT,
    )

    // 2) Mid-Right Bathroom (KM Lt. 1 / KM Lt. 2)
    colliders.push(
      {
        minX: m.rightRoomX,
        maxX: m.halfW - 0.04,
        minZ: m.zBathFront - halfIT,
        maxZ: m.zBathFront + halfIT,
      },
      {
        minX: m.rightRoomX,
        maxX: m.halfW - 0.04,
        minZ: m.zBathBack - halfIT,
        maxZ: m.zBathBack + halfIT,
      },
    )
    pushDoorwayWallZ(
      colliders,
      m.rightRoomX,
      m.zBathBack,
      m.zBathFront,
      m.bathDoorZ,
      INTERIOR_DOOR_W,
      halfIT,
    )

    // 3) Back-Right Bedroom (R. TDR 2 / Kamar 3)
    pushDoorwayWallZ(
      colliders,
      m.rightRoomX,
      -m.halfD,
      m.zBathBack,
      m.bed2DoorZ,
      INTERIOR_DOOR_W,
      halfIT,
    )

    // --- Furniture Colliders (synced 1:1 with m.furniture so doorways & floors are wide open) ---
    const { bed1, wardrobe1, bed2, wardrobe2 } = m.furniture
    // Bed 1 / Master Bed + Wardrobe 1
    colliders.push(
      {
        minX: bed1.x - bed1.w / 2,
        maxX: bed1.x + bed1.w / 2,
        minZ: bed1.z - bed1.d / 2,
        maxZ: bed1.z + bed1.d / 2,
      },
      {
        minX: wardrobe1.x - wardrobe1.w / 2,
        maxX: wardrobe1.x + wardrobe1.w / 2,
        minZ: wardrobe1.z - wardrobe1.d / 2,
        maxZ: wardrobe1.z + wardrobe1.d / 2,
      },
    )

    // Bed 2 / Bed 3 + Wardrobe 2
    colliders.push(
      {
        minX: bed2.x - bed2.w / 2,
        maxX: bed2.x + bed2.w / 2,
        minZ: bed2.z - bed2.d / 2,
        maxZ: bed2.z + bed2.d / 2,
      },
      {
        minX: wardrobe2.x - wardrobe2.w / 2,
        maxX: wardrobe2.x + wardrobe2.w / 2,
        minZ: wardrobe2.z - wardrobe2.d / 2,
        maxZ: wardrobe2.z + wardrobe2.d / 2,
      },
    )

    // Bathroom Toilet & Shower on Right Wall (leaves entry left half wide open)
    colliders.push({
      minX: m.halfW - 0.72,
      maxX: m.halfW - 0.05,
      minZ: m.zBathBack + 0.12,
      maxZ: m.zBathFront - 0.12,
    })

    // Front-Right Lounge (Sofa against Right wall, TV Credenza against BathFront wall)
    const livingZ = (m.zBathFront + m.halfD) / 2 + 0.25
    colliders.push(
      {
        minX: m.halfW - 0.9,
        maxX: m.halfW - 0.12,
        minZ: livingZ - 0.85,
        maxZ: livingZ + 0.85,
      },
      {
        minX: m.rightRoomX + 0.35,
        maxX: m.halfW - 0.55,
        minZ: m.zBathFront + 0.12,
        maxZ: m.zBathFront + 0.52,
      },
    )

    if (floor === 1) {
      // Back-Left Kitchen along solid left back wall (clear of back sliding door)
      colliders.push({
        minX: -m.halfW + 0.12,
        maxX: -m.halfW + 2.48,
        minZ: m.zBackTerraceFront + 0.12,
        maxZ: m.zBackTerraceFront + 0.72,
      })
      // Dining Table (R. MKN) with wide central vista on right side
      const diningX = (m.leftRoomX + m.rightRoomX) / 2 - 0.58
      const diningZ = (m.zBackTerraceFront + m.zBathBack) / 2 + 0.35
      colliders.push({
        minX: diningX - 0.4,
        maxX: diningX + 0.4,
        minZ: diningZ - 0.66,
        maxZ: diningZ + 0.66,
      })
    } else {
      // Floor 2 Study Nook tucked on far-left behind stairwell
      colliders.push({
        minX: -m.halfW + 0.38,
        maxX: -m.halfW + 1.52,
        minZ: m.zBackTerraceFront + 0.12,
        maxZ: m.zBackTerraceFront + 0.68,
      })
      // Floor 2 Front Balcony Lounge Chairs
      colliders.push({
        minX: m.porch.x - 0.75,
        maxX: m.porch.x + 0.75,
        minZ: m.halfD + 0.72,
        maxZ: m.halfD + 1.24,
      })
    }
  }

  return colliders
}
