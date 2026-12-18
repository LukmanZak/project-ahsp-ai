import { useContext, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { HighlightContext } from './Model3D'
import {
  BASE_Y,
  FLOOR1_Y,
  FLOOR2_Y,
  getHouseLayoutMetrics,
  WALL1_H,
  WALL2_H,
} from './houseLayout'

export type ElectricalKind = 'lighting' | 'socket' | 'heavy'
export type ElectricalFilter = 'all' | ElectricalKind

export interface ElectricalRoute {
  id: string
  kind: ElectricalKind
  radius: number
  points: Array<[number, number, number]>
}

export interface ElectricalSummary {
  lightingMeters: number
  socketMeters: number
  heavyMeters: number
  lampPoints: number
  socketPoints: number
  acPoints: number
}

const ELEC_PALETTE: Record<
  ElectricalKind,
  { core: string; highlight: string; casing: string; arrow: string }
> = {
  lighting: {
    core: '#eab308',
    highlight: '#fef08a',
    casing: '#fde047',
    arrow: '#fef9c3',
  },
  socket: {
    core: '#9333ea',
    highlight: '#e9d5ff',
    casing: '#c084fc',
    arrow: '#f3e8ff',
  },
  heavy: {
    core: '#e11d48',
    highlight: '#fecdd3',
    casing: '#fb7185',
    arrow: '#ffe4e6',
  },
}

/** Computes PUIL-inspired residential electrical conduit routes (Lighting, Sockets, AC/Pump) */
export function computeElectricalRoutes(
  W: number,
  D: number,
  stories: 1 | 2,
): {
  routes: ElectricalRoute[]
  summary: ElectricalSummary
  lampPositions: Array<[number, number, number]>
  socketPositions: Array<[number, number, number]>
  acPositions: Array<{ pos: [number, number, number]; rotY: number }>
} {
  const m = getHouseLayoutMetrics(W, D, stories)
  const isTwo = stories === 2

  const f1CeilY = BASE_Y + WALL1_H - 0.1
  const f2CeilY = FLOOR2_Y + WALL2_H - 0.1

  const kwhPos: [number, number, number] = [m.leftRoomX + 0.18, FLOOR1_Y + 1.55, m.halfD + 0.14]
  const mcb1Pos: [number, number, number] = [m.leftRoomX + 0.34, FLOOR1_Y + 1.58, m.halfD - 0.14]
  const mcb2Pos: [number, number, number] = [m.leftRoomX + 0.34, FLOOR2_Y + 1.58, m.halfD - 0.14]

  const leftCx = (-m.halfW + m.leftRoomX) / 2
  const midCx = (m.leftRoomX + m.rightRoomX) / 2
  const rightCx = (m.rightRoomX + m.halfW) / 2
  const loungeZ = (m.zBathFront + m.halfD) / 2
  const bathZ = (m.zBathFront + m.zBathBack) / 2
  const bed2Z = (-m.halfD + m.zBathBack) / 2
  const bed1Z = (m.zBed1Back + m.halfD) / 2

  const f1SpineX = midCx + 0.12
  const f2SpineX = midCx + 0.18

  /* ---------------- Lampu & Titik Penerangan ---------------- */
  const lampPositions: Array<[number, number, number]> = [
    [m.porch.x, f1CeilY, m.halfD + 0.68], // Teras Depan
    [rightCx - 0.2, f1CeilY, loungeZ], // R. Keluarga
    [leftCx, f1CeilY, bed1Z], // Kamar Tidur 1
    [midCx - 0.3, f1CeilY, (m.zBackTerraceFront + m.zBathBack) / 2], // Dapur & R. Makan
    [rightCx, f1CeilY, bathZ], // Kamar Mandi Lt. 1
    [rightCx, f1CeilY, bed2Z], // Kamar Tidur 2
  ]
  if (isTwo) {
    lampPositions.push(
      [m.porch.x, f2CeilY, m.halfD + 0.68], // Balkon Depan
      [rightCx - 0.2, f2CeilY, loungeZ], // R. Santai Lt. 2
      [leftCx, f2CeilY, bed1Z], // Kamar Utama
      [midCx - 0.25, f2CeilY, (m.zBackTerraceFront + m.stair.topZ) / 2], // Tangga / Study Nook
      [rightCx, f2CeilY, bathZ], // Kamar Mandi Lt. 2
      [rightCx, f2CeilY, bed2Z], // Kamar Tidur 3
    )
  }

  /* ---------------- Stop Kontak / Power Outlets ---------------- */
  const socketPositions: Array<[number, number, number]> = [
    [rightCx - 0.15, FLOOR1_Y + 0.45, m.zBathFront + 0.12], // TV R. Keluarga
    [-m.halfW + 1.85, FLOOR1_Y + 1.05, m.zBackTerraceFront + 0.16], // Dapur & Kulkas
    [-m.halfW + 0.14, FLOOR1_Y + 0.48, m.furniture.bed1.z - 0.78], // Kamar 1
    [m.halfW - 0.14, FLOOR1_Y + 0.48, m.furniture.bed2.z + 0.78], // Kamar 2
  ]
  if (isTwo) {
    socketPositions.push(
      [rightCx - 0.15, FLOOR2_Y + 0.45, m.zBathFront + 0.12], // TV R. Santai Lt. 2
      [-m.halfW + 0.95, FLOOR2_Y + 0.52, m.zBackTerraceFront + 0.14], // Study Nook Desk
      [-m.halfW + 0.14, FLOOR2_Y + 0.48, m.furniture.bed1.z - 0.78], // Kamar Utama
      [m.halfW - 0.14, FLOOR2_Y + 0.48, m.furniture.bed2.z + 0.78], // Kamar 3
    )
  }

  /* ---------------- Daya Besar / AC & Pompa ---------------- */
  const acPositions: Array<{ pos: [number, number, number]; rotY: number }> = [
    { pos: [m.halfW - 0.14, FLOOR1_Y + 2.42, loungeZ], rotY: -Math.PI / 2 }, // AC R. Keluarga
    { pos: [-m.halfW + 0.14, FLOOR1_Y + 2.42, bed1Z], rotY: Math.PI / 2 }, // AC Kamar 1
    { pos: [m.halfW - 0.14, FLOOR1_Y + 2.42, bed2Z], rotY: -Math.PI / 2 }, // AC Kamar 2
  ]
  if (isTwo) {
    acPositions.push(
      { pos: [-m.halfW + 0.14, FLOOR2_Y + 2.35, bed1Z], rotY: Math.PI / 2 }, // AC Kamar Utama
      { pos: [m.halfW - 0.14, FLOOR2_Y + 2.35, bed2Z], rotY: -Math.PI / 2 }, // AC Kamar 3
    )
  }

  const pumpPos: [number, number, number] = [m.halfW - 0.45, 0.28, m.halfD + 3.65]

  const routes: ElectricalRoute[] = [
    /* --- LIGHTING (Yellow-Gold) --- */
    // PLN kWh -> MCB Utama -> Ceiling Spine Floor 1 -> Back Dining
    {
      id: 'elec-l1-feeder',
      kind: 'lighting',
      radius: 0.022,
      points: [
        kwhPos,
        [mcb1Pos[0], mcb1Pos[1], m.halfD + 0.05],
        mcb1Pos,
        [mcb1Pos[0], f1CeilY, mcb1Pos[2]],
        [f1SpineX, f1CeilY, m.halfD - 0.25],
        [f1SpineX, f1CeilY, bed2Z],
      ],
    },
    // Switch drop in foyer beside Bed 1 door
    {
      id: 'elec-l1-switch',
      kind: 'lighting',
      radius: 0.015,
      points: [
        [f1SpineX, f1CeilY, m.zBed1Back + 0.1],
        [m.leftRoomX + 0.08, f1CeilY, m.zBed1Back + 0.1],
        [m.leftRoomX + 0.08, FLOOR1_Y + 1.25, m.zBed1Back + 0.1],
      ],
    },
    // Branches to Floor 1 lamps
    {
      id: 'elec-l1-porch-living',
      kind: 'lighting',
      radius: 0.017,
      points: [
        [m.porch.x, f1CeilY, m.halfD + 0.68],
        [m.porch.x, f1CeilY, m.halfD - 0.25],
        [f1SpineX, f1CeilY, m.halfD - 0.25],
        [rightCx - 0.2, f1CeilY, loungeZ],
      ],
    },
    {
      id: 'elec-l1-bed1',
      kind: 'lighting',
      radius: 0.017,
      points: [
        [f1SpineX, f1CeilY, bed1Z],
        [leftCx, f1CeilY, bed1Z],
      ],
    },
    {
      id: 'elec-l1-kitchen-bath-bed2',
      kind: 'lighting',
      radius: 0.017,
      points: [
        [midCx - 0.3, f1CeilY, (m.zBackTerraceFront + m.zBathBack) / 2],
        [f1SpineX, f1CeilY, bathZ],
        [rightCx, f1CeilY, bathZ],
      ],
    },
    {
      id: 'elec-l1-bed2',
      kind: 'lighting',
      radius: 0.017,
      points: [
        [f1SpineX, f1CeilY, bed2Z],
        [rightCx, f1CeilY, bed2Z],
      ],
    },

    /* --- SOCKET / POWER (Electric Violet) --- */
    {
      id: 'elec-s1-tv-kitchen',
      kind: 'socket',
      radius: 0.02,
      points: [
        mcb1Pos,
        [mcb1Pos[0], f1CeilY - 0.08, mcb1Pos[2]],
        [rightCx - 0.15, f1CeilY - 0.08, m.zBathFront + 0.12],
        socketPositions[0],
      ],
    },
    {
      id: 'elec-s1-kitchen',
      kind: 'socket',
      radius: 0.02,
      points: [
        [mcb1Pos[0], f1CeilY - 0.08, m.zBathFront + 0.12],
        [-m.halfW + 1.85, f1CeilY - 0.08, m.zBackTerraceFront + 0.16],
        socketPositions[1],
      ],
    },
    {
      id: 'elec-s1-bed1',
      kind: 'socket',
      radius: 0.018,
      points: [
        [mcb1Pos[0], f1CeilY - 0.08, m.halfD - 0.2],
        [-m.halfW + 0.14, f1CeilY - 0.08, m.furniture.bed1.z - 0.78],
        socketPositions[2],
      ],
    },
    {
      id: 'elec-s1-bed2',
      kind: 'socket',
      radius: 0.018,
      points: [
        [rightCx - 0.15, f1CeilY - 0.08, m.zBathFront + 0.12],
        [m.halfW - 0.14, f1CeilY - 0.08, m.furniture.bed2.z + 0.78],
        socketPositions[3],
      ],
    },

    /* --- HEAVY / AC & PUMP (Electric Rose) --- */
    {
      id: 'elec-h1-pump',
      kind: 'heavy',
      radius: 0.022,
      points: [
        mcb1Pos,
        [mcb1Pos[0], 0.22, m.halfD + 0.18],
        [m.halfW - 0.45, 0.22, m.halfD + 0.18],
        pumpPos,
      ],
    },
    {
      id: 'elec-h1-ac-living-bed2',
      kind: 'heavy',
      radius: 0.022,
      points: [
        mcb1Pos,
        [mcb1Pos[0], f1CeilY - 0.16, mcb1Pos[2]],
        [m.halfW - 0.14, f1CeilY - 0.16, loungeZ],
        acPositions[0].pos,
      ],
    },
    {
      id: 'elec-h1-ac-bed1',
      kind: 'heavy',
      radius: 0.021,
      points: [
        [mcb1Pos[0], f1CeilY - 0.16, mcb1Pos[2]],
        [-m.halfW + 0.14, f1CeilY - 0.16, bed1Z],
        acPositions[1].pos,
      ],
    },
    {
      id: 'elec-h1-ac-bed2',
      kind: 'heavy',
      radius: 0.021,
      points: [
        [m.halfW - 0.14, f1CeilY - 0.16, loungeZ],
        [m.halfW - 0.14, f1CeilY - 0.16, bed2Z],
        acPositions[2].pos,
      ],
    },
  ]

  if (isTwo) {
    routes.push(
      // Main riser MCB 1 -> Sub-MCB 2 + Floor 2 Ceiling Spine
      {
        id: 'elec-l2-feeder',
        kind: 'lighting',
        radius: 0.022,
        points: [
          mcb1Pos,
          mcb2Pos,
          [mcb2Pos[0], f2CeilY, mcb2Pos[2]],
          [f2SpineX, f2CeilY, m.halfD - 0.25],
          [f2SpineX, f2CeilY, bed2Z],
        ],
      },
      {
        id: 'elec-l2-balcony-lounge',
        kind: 'lighting',
        radius: 0.017,
        points: [
          [m.porch.x, f2CeilY, m.halfD + 0.68],
          [m.porch.x, f2CeilY, m.halfD - 0.25],
          [f2SpineX, f2CeilY, m.halfD - 0.25],
          [rightCx - 0.2, f2CeilY, loungeZ],
        ],
      },
      {
        id: 'elec-l2-master',
        kind: 'lighting',
        radius: 0.017,
        points: [
          [f2SpineX, f2CeilY, bed1Z],
          [leftCx, f2CeilY, bed1Z],
        ],
      },
      {
        id: 'elec-l2-study-bath',
        kind: 'lighting',
        radius: 0.017,
        points: [
          [midCx - 0.25, f2CeilY, (m.zBackTerraceFront + m.stair.topZ) / 2],
          [f2SpineX, f2CeilY, bathZ],
          [rightCx, f2CeilY, bathZ],
        ],
      },
      {
        id: 'elec-l2-bed3',
        kind: 'lighting',
        radius: 0.017,
        points: [
          [f2SpineX, f2CeilY, bed2Z],
          [rightCx, f2CeilY, bed2Z],
        ],
      },

      // Floor 2 Sockets
      {
        id: 'elec-s2-lounge',
        kind: 'socket',
        radius: 0.02,
        points: [
          mcb2Pos,
          [mcb2Pos[0], f2CeilY - 0.08, mcb2Pos[2]],
          [rightCx - 0.15, f2CeilY - 0.08, m.zBathFront + 0.12],
          socketPositions[4],
        ],
      },
      {
        id: 'elec-s2-study',
        kind: 'socket',
        radius: 0.019,
        points: [
          [mcb2Pos[0], f2CeilY - 0.08, m.zBathFront + 0.12],
          [-m.halfW + 0.95, f2CeilY - 0.08, m.zBackTerraceFront + 0.14],
          socketPositions[5],
        ],
      },
      {
        id: 'elec-s2-master',
        kind: 'socket',
        radius: 0.018,
        points: [
          [mcb2Pos[0], f2CeilY - 0.08, m.halfD - 0.2],
          [-m.halfW + 0.14, f2CeilY - 0.08, m.furniture.bed1.z - 0.78],
          socketPositions[6],
        ],
      },
      {
        id: 'elec-s2-bed3',
        kind: 'socket',
        radius: 0.018,
        points: [
          [rightCx - 0.15, f2CeilY - 0.08, m.zBathFront + 0.12],
          [m.halfW - 0.14, f2CeilY - 0.08, m.furniture.bed2.z + 0.78],
          socketPositions[7],
        ],
      },

      // Floor 2 Heavy / AC
      {
        id: 'elec-h2-ac-master',
        kind: 'heavy',
        radius: 0.021,
        points: [
          mcb2Pos,
          [mcb2Pos[0], f2CeilY - 0.16, mcb2Pos[2]],
          [-m.halfW + 0.14, f2CeilY - 0.16, bed1Z],
          acPositions[3].pos,
        ],
      },
      {
        id: 'elec-h2-ac-bed3',
        kind: 'heavy',
        radius: 0.021,
        points: [
          [mcb2Pos[0], f2CeilY - 0.16, mcb2Pos[2]],
          [m.halfW - 0.14, f2CeilY - 0.16, bed2Z],
          acPositions[4].pos,
        ],
      },
    )
  }

  const summary: ElectricalSummary = {
    lightingMeters: 0,
    socketMeters: 0,
    heavyMeters: 0,
    lampPoints: lampPositions.length,
    socketPoints: socketPositions.length,
    acPoints: acPositions.length,
  }
  for (const r of routes) {
    let len = 0
    for (let i = 1; i < r.points.length; i++) {
      const [x1, y1, z1] = r.points[i - 1]
      const [x2, y2, z2] = r.points[i]
      len += Math.hypot(x2 - x1, y2 - y1, z2 - z1)
    }
    if (r.kind === 'lighting') summary.lightingMeters += len
    else if (r.kind === 'socket') summary.socketMeters += len
    else summary.heavyMeters += len
  }

  return { routes, summary, lampPositions, socketPositions, acPositions }
}

/* ---------------- procedural seamless electric pulse texture ---------------- */

function createElectricPulseTexture(
  coreHex: string,
  highlightHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 256
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.fillStyle = coreHex
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // Crisp luminous segmented energy bands along V
    for (let k = 0; k < 4; k++) {
      const yStart = (k / 4) * canvas.height
      const segH = canvas.height / 4
      const grad = ctx.createLinearGradient(0, yStart, 0, yStart + segH)
      grad.addColorStop(0, coreHex)
      grad.addColorStop(0.35, highlightHex)
      grad.addColorStop(0.5, '#ffffff')
      grad.addColorStop(0.65, highlightHex)
      grad.addColorStop(1, coreHex)
      ctx.fillStyle = grad
      ctx.fillRect(0, yStart + 6, canvas.width, segH - 14)
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/* ---------------- animated conduit & fixture nodes ---------------- */

function ElectricConduitSegment({
  a,
  b,
  radius,
  kind,
  baseTexture,
  showArrows,
}: {
  a: [number, number, number]
  b: [number, number, number]
  radius: number
  kind: ElectricalKind
  baseTexture: THREE.CanvasTexture
  showArrows: boolean
}) {
  const highlight = useContext(HighlightContext)
  const isSelected = highlight === 'selected'
  const isHovered = highlight === 'hover'
  const isHighlighted = isSelected || isHovered
  const colors = ELEC_PALETTE[kind]
  const arrowRef = useRef<THREE.Group>(null)
  const sparkRef = useRef<THREE.Group>(null)

  const { mid, quat, len, tex } = useMemo(() => {
    const va = new THREE.Vector3(...a)
    const vb = new THREE.Vector3(...b)
    const dir = new THREE.Vector3().subVectors(vb, va)
    const length = Math.max(dir.length(), 0.001)
    dir.normalize()

    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
    const midpoint = new THREE.Vector3().addVectors(va, vb).multiplyScalar(0.5)

    const cloned = baseTexture.clone()
    cloned.wrapS = THREE.RepeatWrapping
    cloned.wrapT = THREE.RepeatWrapping
    cloned.repeat.set(1, Math.max(0.75, length * 1.4))
    cloned.needsUpdate = true

    return { mid: midpoint, quat: q, len: length, tex: cloned }
  }, [a, b, baseTexture])

  useEffect(() => {
    return () => {
      tex.dispose()
    }
  }, [tex])

  const markerCount = Math.max(1, Math.floor(len / 0.95))

  useFrame((state, dt) => {
    const rate = 1.65 / Math.max(0.5, tex.repeat.y)
    tex.offset.y = (tex.offset.y - rate * dt) % 1

    const t = state.clock.elapsedTime
    const speed = 1.45
    if (showArrows && arrowRef.current) {
      const children = arrowRef.current.children
      for (let i = 0; i < children.length; i++) {
        const phase = ((t * speed) / len + i / markerCount) % 1
        children[i].position.y = (phase - 0.5) * len
      }
    }
    if (sparkRef.current) {
      const children = sparkRef.current.children
      for (let i = 0; i < children.length; i++) {
        const phase = ((t * speed * 1.2) / len + (i + 0.5) / markerCount) % 1
        children[i].position.y = (phase - 0.5) * len
      }
    }
  })

  return (
    <group position={mid} quaternion={quat}>
      {/* Glowing energy core */}
      <mesh>
        <cylinderGeometry args={[radius * 0.72, radius * 0.72, len, 10, 1, false]} />
        <meshStandardMaterial
          map={tex}
          color={colors.highlight}
          emissive={colors.core}
          emissiveMap={tex}
          emissiveIntensity={isSelected ? 2.45 : isHovered ? 2.0 : 1.35}
          roughness={0.2}
        />
      </mesh>

      {/* Outer translucent PVC conduit jacket + interactive highlight halo */}
      <mesh scale={isSelected ? [1.52, 1, 1.52] : isHovered ? [1.38, 1, 1.38] : [1, 1, 1]}>
        <cylinderGeometry args={[radius, radius, len, 12, 1, true]} />
        <meshStandardMaterial
          color={isHighlighted ? '#ffffff' : colors.casing}
          emissive={isHighlighted ? colors.highlight : '#000000'}
          emissiveIntensity={isSelected ? 1.55 : isHovered ? 1.0 : 0}
          transparent
          opacity={isSelected ? 0.72 : isHovered ? 0.56 : 0.26}
          roughness={0.12}
          depthWrite={false}
        />
      </mesh>

      {/* Fast glowing energy spark beads */}
      <group ref={sparkRef}>
        {Array.from({ length: markerCount }, (_, idx) => (
          <mesh key={`sp-${idx}`} scale={[1, 2.5, 1]}>
            <sphereGeometry args={[radius * 0.7, 8, 8]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.8} />
          </mesh>
        ))}
      </group>

      {/* Optional directional energy chevrons */}
      {showArrows && len >= 0.35 && (
        <group ref={arrowRef}>
          {Array.from({ length: markerCount }, (_, idx) => (
            <mesh key={`ea-${idx}`}>
              <coneGeometry args={[radius * 1.7, radius * 3.6, 10]} />
              <meshStandardMaterial
                color={colors.arrow}
                emissive={colors.core}
                emissiveIntensity={1.45}
                roughness={0.2}
                transparent
                opacity={0.94}
              />
            </mesh>
          ))}
        </group>
      )}
    </group>
  )
}

function PanelBox({
  pos,
  accent,
  size = [0.24, 0.32, 0.1],
}: {
  pos: [number, number, number]
  accent: string
  size?: [number, number, number]
}) {
  return (
    <group position={pos}>
      <mesh>
        <boxGeometry args={size} />
        <meshStandardMaterial color="#1e293b" roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.03, size[2] / 2 + 0.008]}>
        <boxGeometry args={[size[0] * 0.65, size[1] * 0.25, 0.012]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.2} />
      </mesh>
    </group>
  )
}

function IndoorAcUnit({ pos, rotY }: { pos: [number, number, number]; rotY: number }) {
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <mesh position={[0, 0, 0.09]}>
        <boxGeometry args={[0.76, 0.22, 0.16]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.3} />
      </mesh>
      <mesh position={[0, -0.07, 0.16]}>
        <boxGeometry args={[0.66, 0.03, 0.03]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.4} />
      </mesh>
      <mesh position={[0.28, 0.03, 0.172]}>
        <boxGeometry args={[0.05, 0.025, 0.01]} />
        <meshStandardMaterial color="#fb7185" emissive="#e11d48" emissiveIntensity={1.4} />
      </mesh>
    </group>
  )
}

/* ---------------- main component ---------------- */

export function ElectricalSystem3D({
  W,
  D,
  stories,
  filter = 'all',
  showArrows = true,
}: {
  W: number
  D: number
  stories: 1 | 2
  filter?: ElectricalFilter
  showArrows?: boolean
}) {
  const highlight = useContext(HighlightContext)
  const m = useMemo(() => getHouseLayoutMetrics(W, D, stories), [W, D, stories])
  const { routes, lampPositions, socketPositions, acPositions } = useMemo(
    () => computeElectricalRoutes(W, D, stories),
    [W, D, stories],
  )

  const textures = useMemo(() => {
    return {
      lighting: createElectricPulseTexture(
        ELEC_PALETTE.lighting.core,
        ELEC_PALETTE.lighting.highlight,
      ),
      socket: createElectricPulseTexture(
        ELEC_PALETTE.socket.core,
        ELEC_PALETTE.socket.highlight,
      ),
      heavy: createElectricPulseTexture(
        ELEC_PALETTE.heavy.core,
        ELEC_PALETTE.heavy.highlight,
      ),
    }
  }, [])

  useEffect(() => {
    return () => {
      textures.lighting.dispose()
      textures.socket.dispose()
      textures.heavy.dispose()
    }
  }, [textures])

  const visibleRoutes = useMemo(
    () => (filter === 'all' ? routes : routes.filter((r) => r.kind === filter)),
    [routes, filter],
  )

  const kwhPos: [number, number, number] = [m.leftRoomX + 0.18, FLOOR1_Y + 1.55, m.halfD + 0.14]
  const mcb1Pos: [number, number, number] = [m.leftRoomX + 0.34, FLOOR1_Y + 1.58, m.halfD - 0.14]
  const mcb2Pos: [number, number, number] = [m.leftRoomX + 0.34, FLOOR2_Y + 1.58, m.halfD - 0.14]

  const showLamps = filter === 'all' || filter === 'lighting'
  const showSockets = filter === 'all' || filter === 'socket'
  const showHeavy = filter === 'all' || filter === 'heavy'

  return (
    <group>
      {/* Flowing electric conduits + junction nodes */}
      {visibleRoutes.map((route) => {
        const tex = textures[route.kind]
        const jointCol = ELEC_PALETTE[route.kind].highlight
        const coreCol = ELEC_PALETTE[route.kind].core
        return (
          <group key={route.id}>
            {route.points.slice(0, -1).map((pt, idx) => (
              <ElectricConduitSegment
                key={`${route.id}-seg-${idx}`}
                a={pt}
                b={route.points[idx + 1]}
                radius={route.radius}
                kind={route.kind}
                baseTexture={tex}
                showArrows={showArrows}
              />
            ))}
            {route.points.map((pt, idx) => (
              <mesh key={`${route.id}-j-${idx}`} position={pt}>
                <sphereGeometry args={[route.radius * 1.15, 8, 8]} />
                <meshStandardMaterial
                  color={jointCol}
                  emissive={highlight !== 'none' ? jointCol : coreCol}
                  emissiveIntensity={highlight === 'selected' ? 2.0 : highlight === 'hover' ? 1.5 : 1.0}
                  roughness={0.2}
                />
              </mesh>
            ))}
          </group>
        )
      })}

      {/* kWh Meter PLN & MCB Distribution Panels */}
      <PanelBox pos={kwhPos} accent="#facc15" size={[0.22, 0.3, 0.1]} />
      <PanelBox pos={mcb1Pos} accent="#38bdf8" size={[0.26, 0.34, 0.1]} />
      {stories === 2 && <PanelBox pos={mcb2Pos} accent="#38bdf8" size={[0.24, 0.3, 0.09]} />}

      {/* Glowing Ceiling Downlight Nodes */}
      {showLamps &&
        lampPositions.map((pos, idx) => (
          <mesh key={`lamp-${idx}`} position={pos}>
            <cylinderGeometry args={[0.13, 0.13, 0.03, 16]} />
            <meshStandardMaterial
              color="#fef9c3"
              emissive="#eab308"
              emissiveIntensity={1.6}
            />
          </mesh>
        ))}

      {/* Wall Power Outlet Plates */}
      {showSockets &&
        socketPositions.map((pos, idx) => (
          <mesh key={`sock-${idx}`} position={pos}>
            <boxGeometry args={[0.09, 0.09, 0.09]} />
            <meshStandardMaterial
              color="#f3e8ff"
              emissive="#9333ea"
              emissiveIntensity={1.3}
            />
          </mesh>
        ))}

      {/* Indoor Split AC Units */}
      {showHeavy &&
        acPositions.map((ac, idx) => (
          <IndoorAcUnit key={`ac-${idx}`} pos={ac.pos} rotY={ac.rotY} />
        ))}
    </group>
  )
}
