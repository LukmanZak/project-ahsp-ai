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

export type PlumbingKind = 'clean' | 'grey' | 'black'
export type PlumbingFilter = 'all' | PlumbingKind

export interface PipeRoute {
  id: string
  kind: PlumbingKind
  radius: number
  points: Array<[number, number, number]>
}

export interface PlumbingSummary {
  cleanMeters: number
  greyMeters: number
  blackMeters: number
}

const PALETTE: Record<
  PlumbingKind,
  { core: string; highlight: string; casing: string; arrow: string }
> = {
  clean: {
    core: '#0284c7',
    highlight: '#bae6fd',
    casing: '#7dd3fc',
    arrow: '#e0f2fe',
  },
  grey: {
    core: '#059669',
    highlight: '#a7f3d0',
    casing: '#6ee7b7',
    arrow: '#d1fae5',
  },
  black: {
    core: '#ea580c',
    highlight: '#fed7aa',
    casing: '#fdba74',
    arrow: '#ffedd5',
  },
}

/** Computes realistic SNI separate plumbing pipe coordinates & total estimated meters */
export function computePlumbingRoutes(
  W: number,
  D: number,
  stories: 1 | 2,
): { routes: PipeRoute[]; summary: PlumbingSummary } {
  const m = getHouseLayoutMetrics(W, D, stories)
  const isTwo = stories === 2
  const activeTopY = isTwo ? FLOOR2_Y + WALL2_H : BASE_Y + WALL1_H
  const torenBaseY = activeTopY + 0.25

  const shaftX = m.halfW - 0.14
  const shaftCleanZ = m.zBathBack + 0.24
  const shaftGreyZ = m.zBathFront - 0.24
  const shaftBlackZ = m.zBathBack + 0.44

  const torenX = m.halfW - 0.58
  const torenZ = m.zBathBack + 0.46

  const pdamPos: [number, number, number] = [m.halfW - 0.45, 0.2, m.halfD + 3.65]
  const bakKontrolPos: [number, number, number] = [m.halfW - 0.52, -0.02, m.halfD + 2.35]
  const drainOutPos: [number, number, number] = [m.halfW - 0.52, -0.1, m.halfD + 4.12]
  const septicPos: [number, number, number] = [m.porch.x + 0.45, -0.18, m.halfD + 2.55]
  const resapanPos: [number, number, number] = [m.porch.x - 0.55, -0.18, m.halfD + 3.25]

  // Kitchen faucet & sink center (KitchenSet at [-halfW + 1.02, FLOOR1_Y, zBackTerraceFront + 0.34], sink at x - 0.41)
  const kitchenSinkX = -m.halfW + 0.61
  const kitchenSinkZ = m.zBackTerraceFront + 0.34
  const greaseTrapPos: [number, number, number] = [kitchenSinkX, 0.04, m.zBackTerraceFront - 0.36]

  // Bathroom fixture coordinates
  const showerZ = m.zBathFront - 0.46
  const showerPipeX = m.halfW - 0.14
  const toiletX = m.halfW - 0.26
  const toiletZ = m.zBathBack + 0.42
  const sinkX = m.halfW - 0.92
  const sinkZ = m.zBathBack + 0.24

  const routes: PipeRoute[] = [
    /* ---------------- 1) AIR BERSIH (Clean Water Supply) ---------------- */
    // PDAM Meter -> Underground supply -> Vertical riser up to Roof Tank (Toren)
    {
      id: 'clean-pdam-to-toren',
      kind: 'clean',
      radius: 0.036,
      points: [
        pdamPos,
        [pdamPos[0], 0.12, pdamPos[2]],
        [shaftX, 0.12, pdamPos[2] - 0.2],
        [shaftX, 0.12, shaftCleanZ - 0.12],
        [shaftX, torenBaseY + 0.72, shaftCleanZ - 0.12],
        [torenX, torenBaseY + 0.72, torenZ],
      ],
    },
    // PDAM Branch -> Carport Faucet
    {
      id: 'clean-carport-tap',
      kind: 'clean',
      radius: 0.026,
      points: [
        [shaftX, 0.12, m.halfD + 0.45],
        [m.leftRoomX - 0.24, 0.12, m.halfD + 0.45],
        [m.leftRoomX - 0.24, 0.7, m.halfD + 0.18],
      ],
    },
    // Toren -> Gravity Down-Feed Stack to Floor 1 Bathroom
    {
      id: 'clean-toren-downfeed',
      kind: 'clean',
      radius: 0.034,
      points: [
        [torenX, torenBaseY + 0.06, torenZ],
        [shaftX, torenBaseY + 0.06, shaftCleanZ],
        [shaftX, FLOOR1_Y + 0.42, shaftCleanZ],
      ],
    },
    // Floor 1 Bathroom Shower & Toilet & Vanity
    {
      id: 'clean-f1-bath-shower',
      kind: 'clean',
      radius: 0.026,
      points: [
        [shaftX, FLOOR1_Y + 1.15, shaftCleanZ],
        [showerPipeX, FLOOR1_Y + 1.15, showerZ],
        [showerPipeX - 0.14, FLOOR1_Y + 1.78, showerZ],
      ],
    },
    {
      id: 'clean-f1-bath-toilet-sink',
      kind: 'clean',
      radius: 0.026,
      points: [
        [shaftX, FLOOR1_Y + 0.42, shaftCleanZ],
        [shaftX, FLOOR1_Y + 0.42, m.zBathBack + 0.12],
        [sinkX, FLOOR1_Y + 0.42, m.zBathBack + 0.12],
        [sinkX, FLOOR1_Y + 0.82, sinkZ],
      ],
    },
    // Floor 1 Kitchen Sink Supply along interior back-bathroom/terrace header
    {
      id: 'clean-f1-kitchen',
      kind: 'clean',
      radius: 0.028,
      points: [
        [shaftX, FLOOR1_Y + 0.36, shaftCleanZ],
        [m.rightRoomX + 0.08, FLOOR1_Y + 0.36, m.zBathBack + 0.12],
        [m.rightRoomX + 0.08, FLOOR1_Y + 0.24, m.zBackTerraceFront + 0.16],
        [kitchenSinkX, FLOOR1_Y + 0.24, m.zBackTerraceFront + 0.16],
        [kitchenSinkX, FLOOR1_Y + 0.98, kitchenSinkZ - 0.12],
      ],
    },
  ]

  if (isTwo) {
    routes.push(
      {
        id: 'clean-f2-bath-shower',
        kind: 'clean',
        radius: 0.026,
        points: [
          [shaftX, FLOOR2_Y + 1.15, shaftCleanZ],
          [showerPipeX, FLOOR2_Y + 1.15, showerZ],
          [showerPipeX - 0.14, FLOOR2_Y + 1.78, showerZ],
        ],
      },
      {
        id: 'clean-f2-bath-sink',
        kind: 'clean',
        radius: 0.026,
        points: [
          [shaftX, FLOOR2_Y + 0.42, shaftCleanZ],
          [shaftX, FLOOR2_Y + 0.42, m.zBathBack + 0.12],
          [sinkX, FLOOR2_Y + 0.42, m.zBathBack + 0.12],
          [sinkX, FLOOR2_Y + 0.82, sinkZ],
        ],
      },
    )
  }

  /* ---------------- 2) AIR BEKAS / GREYWATER ---------------- */
  if (isTwo) {
    routes.push(
      {
        id: 'grey-f2-shower-drain',
        kind: 'grey',
        radius: 0.036,
        points: [
          [showerPipeX - 0.25, FLOOR2_Y + 0.02, showerZ],
          [showerPipeX - 0.25, FLOOR2_Y - 0.1, showerZ],
          [shaftX - 0.06, FLOOR2_Y - 0.1, shaftGreyZ],
          [shaftX - 0.06, FLOOR1_Y + 0.08, shaftGreyZ],
        ],
      },
      {
        id: 'grey-f2-sink-drain',
        kind: 'grey',
        radius: 0.032,
        points: [
          [sinkX, FLOOR2_Y + 0.72, sinkZ],
          [sinkX, FLOOR2_Y - 0.1, sinkZ],
          [shaftX - 0.06, FLOOR2_Y - 0.1, shaftGreyZ],
        ],
      },
    )
  }

  routes.push(
    // Bathroom 1 Shower & Vanity -> Under-slab sloped run -> Bak Kontrol -> Jalan
    {
      id: 'grey-f1-bath-to-street',
      kind: 'grey',
      radius: 0.044,
      points: [
        [sinkX, FLOOR1_Y + 0.72, sinkZ],
        [sinkX, 0.22, sinkZ],
        [showerPipeX - 0.22, 0.22, showerZ],
        [shaftX - 0.06, 0.18, shaftGreyZ],
        [bakKontrolPos[0], 0.08, m.halfD + 0.2],
        [bakKontrolPos[0], -0.02, bakKontrolPos[2]],
        drainOutPos,
      ],
    },
    // Kitchen Sink -> Grease Trap -> Under-yard -> Bak Kontrol
    {
      id: 'grey-kitchen-greasetrap',
      kind: 'grey',
      radius: 0.04,
      points: [
        [kitchenSinkX, FLOOR1_Y + 0.74, kitchenSinkZ],
        [kitchenSinkX, 0.22, kitchenSinkZ],
        [kitchenSinkX, 0.16, greaseTrapPos[2]],
        [greaseTrapPos[0], 0.05, greaseTrapPos[2]],
        [m.rightRoomX - 0.15, 0.03, m.halfD + 0.6],
        [bakKontrolPos[0], -0.02, bakKontrolPos[2]],
      ],
    },
  )

  /* ---------------- 3) AIR KOTOR / BLACKWATER ---------------- */
  if (isTwo) {
    routes.push(
      {
        id: 'black-f2-toilet-stack',
        kind: 'black',
        radius: 0.052,
        points: [
          [toiletX, FLOOR2_Y + 0.08, toiletZ],
          [shaftX - 0.08, FLOOR2_Y - 0.08, shaftBlackZ],
          [shaftX - 0.08, 0.14, shaftBlackZ],
        ],
      },
      // Vent pipe from vertical stack up through roof
      {
        id: 'black-vent-riser',
        kind: 'black',
        radius: 0.024,
        points: [
          [shaftX - 0.08, FLOOR2_Y - 0.08, shaftBlackZ],
          [shaftX - 0.08, activeTopY + 0.55, shaftBlackZ],
        ],
      },
    )
  }

  routes.push(
    // Toilet Lt. 1 -> Sloped 4" Underground -> Bio Septic Tank -> Sumur Resapan
    {
      id: 'black-f1-to-septic',
      kind: 'black',
      radius: 0.055,
      points: [
        [toiletX, FLOOR1_Y + 0.08, toiletZ],
        [shaftX - 0.08, 0.14, shaftBlackZ],
        [shaftX - 0.08, 0.06, m.halfD + 0.3],
        [septicPos[0], -0.06, m.halfD + 1.35],
        septicPos,
        resapanPos,
      ],
    },
  )

  const summary: PlumbingSummary = { cleanMeters: 0, greyMeters: 0, blackMeters: 0 }
  for (const r of routes) {
    let len = 0
    for (let i = 1; i < r.points.length; i++) {
      const [x1, y1, z1] = r.points[i - 1]
      const [x2, y2, z2] = r.points[i]
      len += Math.hypot(x2 - x1, y2 - y1, z2 - z1)
    }
    if (r.kind === 'clean') summary.cleanMeters += len
    else if (r.kind === 'grey') summary.greyMeters += len
    else summary.blackMeters += len
  }

  return { routes, summary }
}

/* ---------------- procedural seamless liquid-water texture ---------------- */

function createLiquidWaterTexture(
  coreHex: string,
  highlightHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 256
  const ctx = canvas.getContext('2d')

  if (ctx) {
    // Rich translucent aquatic gradient base
    const grad = ctx.createLinearGradient(0, 0, canvas.width, 0)
    grad.addColorStop(0, coreHex)
    grad.addColorStop(0.45, highlightHex)
    grad.addColorStop(0.55, '#ffffff')
    grad.addColorStop(0.75, highlightHex)
    grad.addColorStop(1, coreHex)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // Seamlessly repeating liquid current ribbons & caustic ripples along V (0..256)
    for (let i = 0; i < 6; i++) {
      const xOffset = (i / 6) * canvas.width
      const freq = i % 2 === 0 ? 2 : 3
      ctx.beginPath()
      for (let y = 0; y <= canvas.height; y += 4) {
        const angle = (y / canvas.height) * Math.PI * 2 * freq + i * 1.1
        const x = (xOffset + Math.sin(angle) * 14 + canvas.width) % canvas.width
        if (y === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)'
      ctx.lineWidth = i % 2 === 0 ? 3.5 : 2
      ctx.stroke()
    }

    // Soft glowing water droplets / pulse bands along V
    for (let k = 0; k < 8; k++) {
      const cy = ((k + 0.5) / 8) * canvas.height
      const cx = ((k * 37) % 100) * 1.1 + 8
      const rGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, 14)
      rGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)')
      rGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.32)')
      rGrad.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = rGrad
      ctx.fillRect(0, cy - 16, canvas.width, 32)
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/* ---------------- animated segment & flow components ---------------- */

interface SegmentProps {
  a: [number, number, number]
  b: [number, number, number]
  radius: number
  kind: PlumbingKind
  baseTexture: THREE.CanvasTexture
  showArrows: boolean
}

function LiquidPipeSegment({ a, b, radius, kind, baseTexture, showArrows }: SegmentProps) {
  const highlight = useContext(HighlightContext)
  const isSelected = highlight === 'selected'
  const isHovered = highlight === 'hover'
  const isHighlighted = isSelected || isHovered
  const colors = PALETTE[kind]
  const arrowGroupRef = useRef<THREE.Group>(null)
  const dropGroupRef = useRef<THREE.Group>(null)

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
    cloned.repeat.set(1, Math.max(0.65, length * 1.1))
    cloned.needsUpdate = true

    return { mid: midpoint, quat: q, len: length, tex: cloned }
  }, [a, b, baseTexture])

  useEffect(() => {
    return () => {
      tex.dispose()
    }
  }, [tex])

  // Number of chevron cones / water pulse beads spaced cleanly by length
  const markerCount = Math.max(1, Math.floor(len / 0.85))

  useFrame((state, dt) => {
    // Scroll liquid texture smoothly in flow direction (a -> b = +Y)
    const flowRate = 1.05 / Math.max(0.5, tex.repeat.y)
    tex.offset.y = (tex.offset.y - flowRate * dt) % 1

    const t = state.clock.elapsedTime
    const speed = 0.85 // m/s physical travel speed along pipe
    if (showArrows && arrowGroupRef.current) {
      const children = arrowGroupRef.current.children
      for (let i = 0; i < children.length; i++) {
        const phase = ((t * speed) / len + i / markerCount) % 1
        children[i].position.y = (phase - 0.5) * len
      }
    }
    if (dropGroupRef.current) {
      const children = dropGroupRef.current.children
      for (let i = 0; i < children.length; i++) {
        const phase = ((t * speed * 1.15) / len + (i + 0.5) / markerCount) % 1
        children[i].position.y = (phase - 0.5) * len
      }
    }
  })

  return (
    <group position={mid} quaternion={quat}>
      {/* Animated liquid water core */}
      <mesh>
        <cylinderGeometry args={[radius * 0.72, radius * 0.72, len, 12, 1, false]} />
        <meshStandardMaterial
          map={tex}
          color={colors.highlight}
          emissive={colors.core}
          emissiveMap={tex}
          emissiveIntensity={isSelected ? 2.2 : isHovered ? 1.75 : 1.1}
          roughness={0.18}
          metalness={0.05}
        />
      </mesh>

      {/* Outer translucent crystal glass pipe shell + interactive highlight halo */}
      <mesh scale={isSelected ? [1.45, 1, 1.45] : isHovered ? [1.32, 1, 1.32] : [1, 1, 1]}>
        <cylinderGeometry args={[radius, radius, len, 14, 1, true]} />
        <meshStandardMaterial
          color={isHighlighted ? '#ffffff' : colors.casing}
          emissive={isHighlighted ? colors.highlight : '#000000'}
          emissiveIntensity={isSelected ? 1.45 : isHovered ? 0.95 : 0}
          transparent
          opacity={isSelected ? 0.68 : isHovered ? 0.54 : 0.28}
          roughness={0.08}
          metalness={0.15}
          depthWrite={false}
        />
      </mesh>

      {/* Subtle bright water pulse droplets gliding inside stream */}
      <group ref={dropGroupRef}>
        {Array.from({ length: markerCount }, (_, idx) => (
          <mesh key={`dp-${idx}`} scale={[1, 2.2, 1]}>
            <sphereGeometry args={[radius * 0.62, 10, 10]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.62} />
          </mesh>
        ))}
      </group>

      {/* Optional sleek directional flow chevron cones */}
      {showArrows && len >= 0.35 && (
        <group ref={arrowGroupRef}>
          {Array.from({ length: markerCount }, (_, idx) => (
            <mesh key={`ar-${idx}`}>
              <coneGeometry args={[radius * 1.65, radius * 3.6, 12]} />
              <meshStandardMaterial
                color={colors.arrow}
                emissive={colors.core}
                emissiveIntensity={1.35}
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

function LiquidWaterTank({
  pos,
  showWater,
}: {
  pos: [number, number, number]
  showWater: boolean
}) {
  const highlight = useContext(HighlightContext)
  const isHighlighted = highlight !== 'none'
  const waveRef = useRef<THREE.Mesh>(null)
  useFrame((state) => {
    if (waveRef.current) {
      waveRef.current.position.y = 0.56 + Math.sin(state.clock.elapsedTime * 2.2) * 0.025
    }
  })

  if (!showWater) return null

  return (
    <group position={pos}>
      {/* Steel base frame */}
      <mesh position={[0, 0.08, 0]}>
        <cylinderGeometry args={[0.42, 0.44, 0.16, 16]} />
        <meshStandardMaterial color="#334155" roughness={0.5} />
      </mesh>
      {/* Animated glowing water fill inside tank */}
      <mesh ref={waveRef} position={[0, 0.56, 0]}>
        <cylinderGeometry args={[0.37, 0.37, 0.72, 20]} />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#0284c7"
          emissiveIntensity={0.85}
          transparent
          opacity={0.78}
          roughness={0.12}
        />
      </mesh>
      {/* Translucent 1000L outer tank shell */}
      <mesh position={[0, 0.68, 0]}>
        <cylinderGeometry args={[0.42, 0.42, 1.0, 20]} />
        <meshStandardMaterial
          color={isHighlighted ? '#e0f2fe' : '#bae6fd'}
          emissive={isHighlighted ? '#38bdf8' : '#000000'}
          emissiveIntensity={highlight === 'selected' ? 1.15 : highlight === 'hover' ? 0.75 : 0}
          transparent
          opacity={highlight === 'selected' ? 0.56 : highlight === 'hover' ? 0.44 : 0.28}
          roughness={0.1}
          metalness={0.15}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[0, 1.2, 0]}>
        <cylinderGeometry args={[0.24, 0.42, 0.1, 20]} />
        <meshStandardMaterial color="#0369a1" roughness={0.45} />
      </mesh>
    </group>
  )
}

function ChamberNode({
  pos,
  size,
  kind,
  cylindrical = false,
}: {
  pos: [number, number, number]
  size: [number, number, number]
  kind: PlumbingKind
  cylindrical?: boolean
}) {
  const highlight = useContext(HighlightContext)
  const isHighlighted = highlight !== 'none'
  const colors = PALETTE[kind]
  return (
    <group position={pos}>
      {cylindrical ? (
        <>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[size[1] * 0.42, size[1] * 0.42, size[0] * 0.9, 16]} />
            <meshStandardMaterial
              color={colors.highlight}
              emissive={colors.core}
              emissiveIntensity={0.75}
              transparent
              opacity={0.76}
              roughness={0.18}
            />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[size[1] * 0.5, size[1] * 0.5, size[0], 18]} />
            <meshStandardMaterial
              color={colors.casing}
              emissive={isHighlighted ? colors.highlight : '#000000'}
              emissiveIntensity={highlight === 'selected' ? 1.1 : highlight === 'hover' ? 0.7 : 0}
              transparent
              opacity={highlight === 'selected' ? 0.56 : highlight === 'hover' ? 0.42 : 0.26}
              roughness={0.1}
              depthWrite={false}
            />
          </mesh>
        </>
      ) : (
        <>
          <mesh position={[0, -size[1] * 0.1, 0]}>
            <boxGeometry args={[size[0] * 0.84, size[1] * 0.62, size[2] * 0.84]} />
            <meshStandardMaterial
              color={colors.highlight}
              emissive={colors.core}
              emissiveIntensity={0.7}
              transparent
              opacity={0.74}
              roughness={0.18}
            />
          </mesh>
          <mesh>
            <boxGeometry args={size} />
            <meshStandardMaterial
              color={colors.casing}
              emissive={isHighlighted ? colors.highlight : '#000000'}
              emissiveIntensity={highlight === 'selected' ? 1.1 : highlight === 'hover' ? 0.7 : 0}
              transparent
              opacity={highlight === 'selected' ? 0.56 : highlight === 'hover' ? 0.42 : 0.26}
              roughness={0.1}
              depthWrite={false}
            />
          </mesh>
        </>
      )}
    </group>
  )
}

/* ---------------- main component ---------------- */

export function PlumbingSystem3D({
  W,
  D,
  stories,
  filter = 'all',
  showArrows = true,
}: {
  W: number
  D: number
  stories: 1 | 2
  filter?: PlumbingFilter
  showArrows?: boolean
}) {
  const highlight = useContext(HighlightContext)
  const m = useMemo(() => getHouseLayoutMetrics(W, D, stories), [W, D, stories])
  const { routes } = useMemo(() => computePlumbingRoutes(W, D, stories), [W, D, stories])

  const textures = useMemo(() => {
    return {
      clean: createLiquidWaterTexture(PALETTE.clean.core, PALETTE.clean.highlight),
      grey: createLiquidWaterTexture(PALETTE.grey.core, PALETTE.grey.highlight),
      black: createLiquidWaterTexture(PALETTE.black.core, PALETTE.black.highlight),
    }
  }, [])

  useEffect(() => {
    return () => {
      textures.clean.dispose()
      textures.grey.dispose()
      textures.black.dispose()
    }
  }, [textures])

  const visibleRoutes = useMemo(
    () => (filter === 'all' ? routes : routes.filter((r) => r.kind === filter)),
    [routes, filter],
  )

  const activeTopY = stories === 2 ? FLOOR2_Y + WALL2_H : BASE_Y + WALL1_H
  const torenPos: [number, number, number] = [m.halfW - 0.58, activeTopY + 0.25, m.zBathBack + 0.46]
  const pdamPos: [number, number, number] = [m.halfW - 0.45, 0.2, m.halfD + 3.65]
  const greaseTrapPos: [number, number, number] = [-m.halfW + 0.61, 0.04, m.zBackTerraceFront - 0.36]
  const bakKontrolPos: [number, number, number] = [m.halfW - 0.52, -0.02, m.halfD + 2.35]
  const septicPos: [number, number, number] = [m.porch.x + 0.45, -0.18, m.halfD + 2.55]
  const resapanPos: [number, number, number] = [m.porch.x - 0.55, -0.18, m.halfD + 3.25]

  const showClean = filter === 'all' || filter === 'clean'
  const showGrey = filter === 'all' || filter === 'grey'
  const showBlack = filter === 'all' || filter === 'black'

  return (
    <group>
      {/* Flowing liquid pipe runs & elbow joints */}
      {visibleRoutes.map((route) => {
        const tex = textures[route.kind]
        const jointCol = PALETTE[route.kind].highlight
        const coreCol = PALETTE[route.kind].core
        return (
          <group key={route.id}>
            {route.points.slice(0, -1).map((pt, idx) => (
              <LiquidPipeSegment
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
                <sphereGeometry args={[route.radius * 1.12, 10, 10]} />
                <meshStandardMaterial
                  color={jointCol}
                  emissive={highlight !== 'none' ? jointCol : coreCol}
                  emissiveIntensity={highlight === 'selected' ? 1.8 : highlight === 'hover' ? 1.35 : 0.85}
                  roughness={0.2}
                />
              </mesh>
            ))}
          </group>
        )
      })}

      {/* Clean Water Utility Nodes: Toren Atap + Meteran PDAM */}
      <LiquidWaterTank pos={torenPos} showWater={showClean} />
      {showClean && <ChamberNode pos={pdamPos} size={[0.32, 0.28, 0.24]} kind="clean" />}

      {/* Greywater Utility Nodes: Grease Trap + Bak Kontrol */}
      {showGrey && (
        <>
          <ChamberNode pos={greaseTrapPos} size={[0.4, 0.28, 0.34]} kind="grey" />
          <ChamberNode pos={bakKontrolPos} size={[0.46, 0.32, 0.46]} kind="grey" />
        </>
      )}

      {/* Blackwater Utility Nodes: Bio Septic Tank + Sumur Resapan */}
      {showBlack && (
        <>
          <ChamberNode pos={septicPos} size={[1.15, 0.56, 0.56]} kind="black" cylindrical />
          <ChamberNode pos={resapanPos} size={[0.52, 0.52, 0.52]} kind="black" />
        </>
      )}
    </group>
  )
}
