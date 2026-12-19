import { useContext, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { PreviewRow } from './Preview3DModal'
import { Box, HighlightContext, InspectableGroup, InspectorContext, InstancedGrid, XRayContext } from './Model3D'
import type { InspectableElementId } from './costInspector'
import { GroundFloorInterior, UpperFloorInterior } from './HouseInterior'
import { PlumbingSystem3D, type PlumbingFilter } from './PlumbingSystem3D'
import { ElectricalSystem3D, type ElectricalFilter } from './ElectricalSystem3D'
import {
  createFallbackHouseLighting,
  type HouseLightingConfig,
  type LightZoneId,
} from './lightingSimulation'
import { WindFlow3D } from './WindFlow3D'
import type { WindSimulationResult } from './windSimulation'
import { RainSimulation3D } from './RainSimulation3D'
import type { RainAnalyticsResult, RainControlState } from './rainSimulation'

/* ---------------- photorealistic additive light shaders ---------------- */

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`

const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uInvert;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    float v = uInvert > 0.5 ? (1.0 - vUv.y) : vUv.y;
    float verticalFade = pow(clamp(v, 0.0, 1.0), 1.85);
    float edgeSoft = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.15);
    float alpha = verticalFade * edgeSoft * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`

const POOL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const POOL_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float d = length((vUv - 0.5) * 2.0);
    float falloff = pow(clamp(1.0 - d, 0.0, 1.0), 2.1);
    gl_FragColor = vec4(uColor, falloff * uOpacity);
  }
`

function SoftLightBeam({
  color,
  opacity,
  topR,
  bottomR,
  height,
  pos = [0, 0, 0],
  invert = false,
}: {
  color: string
  opacity: number
  topR: number
  bottomR: number
  height: number
  pos?: [number, number, number]
  invert?: boolean
}) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uOpacity: { value: opacity },
          uInvert: { value: invert ? 1.0 : 0.0 },
        },
        vertexShader: BEAM_VERT,
        fragmentShader: BEAM_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  useEffect(() => {
    mat.uniforms.uColor.value.set(color)
    mat.uniforms.uOpacity.value = opacity
    mat.uniforms.uInvert.value = invert ? 1.0 : 0.0
  }, [mat, color, opacity, invert])
  useEffect(() => () => mat.dispose(), [mat])

  return (
    <mesh position={pos} material={mat}>
      <cylinderGeometry args={[topR, bottomR, height, 20, 1, true]} />
    </mesh>
  )
}

function SoftLightPool({
  color,
  opacity,
  radius,
  pos,
}: {
  color: string
  opacity: number
  radius: number
  pos: [number, number, number]
}) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uOpacity: { value: opacity },
        },
        vertexShader: POOL_VERT,
        fragmentShader: POOL_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  useEffect(() => {
    mat.uniforms.uColor.value.set(color)
    mat.uniforms.uOpacity.value = opacity
  }, [mat, color, opacity])
  useEffect(() => () => mat.dispose(), [mat])

  return (
    <mesh position={pos} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
      <circleGeometry args={[radius, 28]} />
    </mesh>
  )
}
import {
  BASE_Y,
  FLOOR1_Y,
  FLOOR2_Y,
  getFootprint,
  getHouseLayoutMetrics,
  type HouseLayoutMetrics,
  SLAB2_H,
  SLAB2_Y,
  WALL1_H,
  WALL2_H,
  WALL_T,
  type WallOpening,
} from './houseLayout'

export { getFootprint }

/* ---------------- stage detection from RAB ---------------- */

export type StageId =
  | 'persiapan'
  | 'tanah'
  | 'pondasi'
  | 'struktur'
  | 'dinding'
  | 'finishing'
  | 'lantai'
  | 'plafon'
  | 'atap'

export type ViewLayer = 'full' | 'floor2' | 'floor1'

export const STAGES: Array<{ id: StageId; label: string; hint: string }> = [
  { id: 'persiapan', label: 'Persiapan', hint: 'Bouwplank / pagar proyek' },
  { id: 'tanah', label: 'Pekerjaan tanah', hint: 'Galian, urugan, pemadatan' },
  { id: 'pondasi', label: 'Pondasi', hint: 'Batu kali, lantai kerja' },
  { id: 'struktur', label: 'Struktur beton', hint: 'Kolom, balok, sloof, pelat' },
  { id: 'dinding', label: 'Dinding', hint: 'Bata merah, hebel, batako' },
  { id: 'finishing', label: 'Plester & cat', hint: 'Plesteran, acian, fasad' },
  { id: 'lantai', label: 'Lantai', hint: 'Keramik, granit, screed' },
  { id: 'plafon', label: 'Plafon', hint: 'Gypsum + rangka hollow' },
  { id: 'atap', label: 'Atap', hint: 'Rangka & penutup atap' },
]

export function classify(nameRaw: string): StageId | null {
  const n = nameRaw.toLowerCase()
  const has = (...k: string[]) => k.some((x) => n.includes(x))
  if (has('pengecatan')) return has('plafon') ? 'plafon' : 'finishing'
  if (has('plesteran', 'acian', 'waterproofing', 'kusen', 'pintu', 'kaca', 'kunci')) return 'finishing'
  if (has('plafon')) return 'plafon'
  if (has('keramik', 'granit', 'homogenous', 'screed', 'plint', 'paving')) return 'lantai'
  if (has('atap', 'genteng', 'bubungan')) return 'atap'
  if (has('pondasi', 'batu kosong', 'aanstamping', 'lantai kerja', 'k-100')) return 'pondasi'
  if (has('bekisting', 'pembesian', 'kolom', 'ring balok', 'sloof', 'beton')) return 'struktur'
  if (has('dinding', 'bata', 'batako', 'roster')) return 'dinding'
  if (has('urug', 'galian', 'pemadatan', 'pembersihan', 'pembuangan', 'drainase')) return 'tanah'
  if (has('pagar', 'bouwplank', 'direksi', 'kantor sementara')) return 'persiapan'
  return null
}

export interface HouseConfig {
  defaultStories: 1 | 2
  floorArea: number
  wallColor: string
  exteriorColor: string | null
  interiorColor: string | null
  concreteColor: string
  roofColor: string
  roofFrameOnly: boolean
  floorColor: string
  floorTile: [number, number] | null
  stageCounts: Record<StageId, number>
}

export function buildConfig(rows: PreviewRow[]): HouseConfig {
  const counts = Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Record<StageId, number>
  let floorArea = 0
  let concreteVol = 0
  let hasSlabFormwork = false
  let wallColor = '#c2603d'
  let exteriorColor: string | null = null
  let interiorColor: string | null = null
  let concreteColor = '#b9bec7'
  let plaster = false
  let floorColor = '#eae5dc'
  let floorTile: [number, number] | null = null
  const roofColor = '#3f4752'
  let hasCover = false
  let hasRoof = false

  for (const r of rows) {
    const n = r.item.name.toLowerCase()
    const st = classify(r.item.name)
    if (!st) continue
    counts[st] += 1

    if ((st === 'lantai' || st === 'plafon') && r.item.unit.toLowerCase() === 'm2' && !n.includes('plint') && !n.includes('paving')) {
      floorArea = Math.max(floorArea, r.volume)
    }
    if (n.includes('bekisting') && (n.includes('balok') || n.includes('pelat'))) {
      hasSlabFormwork = true
    }
    if (n.includes('beton') && r.item.unit.toLowerCase() === 'm3') {
      concreteVol += r.volume
      if (n.includes('k-300')) concreteColor = '#94a3b8'
      else if (n.includes('k-225')) concreteColor = '#b5bac2'
      else if (n.includes('k-175')) concreteColor = '#c7cbd1'
      else if (n.includes('k-250')) concreteColor = '#aeb5bf'
    }
    if (st === 'dinding') {
      if (n.includes('ringan') || n.includes('hebel')) wallColor = '#d4d8dc'
      else if (n.includes('batako')) wallColor = '#9ca3af'
    }
    if (st === 'finishing') {
      if (n.includes('pengecatan')) {
        if (n.includes('eksterior')) exteriorColor = '#f4f0e8'
        else interiorColor = '#e6eef4'
      } else plaster = true
    }
    if (st === 'lantai') {
      if (n.includes('granit') || n.includes('homogenous')) {
        floorColor = '#d6d3cd'
        floorTile = [0.6, 0.6]
      } else if (n.includes('keramik')) {
        floorTile = floorTile ?? [0.4, 0.4]
      }
    }
    if (st === 'atap') {
      hasRoof = true
      if (n.includes('genteng') || n.includes('penutup')) hasCover = true
    }
  }

  if (!exteriorColor && plaster) exteriorColor = '#ebe5da'

  const defaultStories: 1 | 2 =
    hasSlabFormwork || (floorArea >= 75 && concreteVol >= 15) ? 2 : 1

  return {
    defaultStories,
    floorArea,
    wallColor,
    exteriorColor,
    interiorColor,
    concreteColor,
    roofColor,
    roofFrameOnly: hasRoof && !hasCover,
    floorColor,
    floorTile,
    stageCounts: counts,
  }
}

/* ---------------- architectural constants ---------------- */
// Shared metric dimensions imported from ./houseLayout (1 unit = 1 meter)

/* ---------------- architectural sub-components ---------------- */

function ArchTree({ pos, scale = 1 }: { pos: [number, number, number]; scale?: number }) {
  return (
    <group position={pos} scale={scale}>
      <mesh position={[0, 0.65, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.11, 1.3, 8]} />
        <meshStandardMaterial color="#7c5638" roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.65, 0]} castShadow receiveShadow>
        <icosahedronGeometry args={[0.72, 1]} />
        <meshStandardMaterial color="#5c8a47" roughness={0.85} flatShading />
      </mesh>
      <mesh position={[0.38, 1.35, 0.25]} castShadow receiveShadow>
        <icosahedronGeometry args={[0.48, 1]} />
        <meshStandardMaterial color="#6e9e54" roughness={0.85} flatShading />
      </mesh>
      <mesh position={[-0.36, 1.4, -0.22]} castShadow receiveShadow>
        <icosahedronGeometry args={[0.45, 1]} />
        <meshStandardMaterial color="#4e7a3b" roughness={0.85} flatShading />
      </mesh>
    </group>
  )
}

function Shrub({ pos, scale = 1 }: { pos: [number, number, number]; scale?: number }) {
  return (
    <group position={pos} scale={scale}>
      <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
        <icosahedronGeometry args={[0.28, 1]} />
        <meshStandardMaterial color="#527d41" roughness={0.9} flatShading />
      </mesh>
      <mesh position={[0.22, 0.17, 0.08]} castShadow receiveShadow>
        <icosahedronGeometry args={[0.21, 1]} />
        <meshStandardMaterial color="#6a9955" roughness={0.9} flatShading />
      </mesh>
    </group>
  )
}

function resolveGlassMaterial(roomLit: boolean, lighting: HouseLightingConfig) {
  const { nightFactor, lampEmissive, lampColor, lampBrightness } = lighting
  if (nightFactor > 0.14) {
    if (roomLit) {
      const k = Math.min(1, nightFactor)
      return {
        color: lampColor,
        emissive: lampEmissive,
        emissiveIntensity: (0.14 + k * 0.95) * lampBrightness,
        opacity: 0.28 + k * 0.24,
      }
    }
    return {
      color: '#1e293b',
      emissive: '#0f172a',
      emissiveIntensity: 0.02,
      opacity: 0.34 + nightFactor * 0.22,
    }
  }
  return {
    color: '#bae6fd',
    emissive: '#1e3a5f',
    emissiveIntensity: 0.04,
    opacity: 0.24,
  }
}

function ModernWindow({
  pos,
  rotY = 0,
  width = 1.45,
  height = 1.25,
  roomLit = false,
  lighting,
}: {
  pos: [number, number, number]
  rotY?: number
  width?: number
  height?: number
  roomLit?: boolean
  lighting: HouseLightingConfig
}) {
  const frame = '#27272a'
  const fT = 0.06
  const depth = WALL_T + 0.07
  const glass = resolveGlassMaterial(roomLit, lighting)
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <Box size={[width, fT, depth]} pos={[0, height / 2 - fT / 2, 0]} color={frame} rough={0.4} />
      <Box size={[width, fT, depth]} pos={[0, -height / 2 + fT / 2, 0]} color={frame} rough={0.4} />
      <Box size={[fT, height, depth]} pos={[-width / 2 + fT / 2, 0, 0]} color={frame} rough={0.4} />
      <Box size={[fT, height, depth]} pos={[width / 2 - fT / 2, 0, 0]} color={frame} rough={0.4} />
      <Box size={[0.045, height - fT * 2, depth * 0.78]} pos={[0, 0, 0]} color={frame} rough={0.4} />
      <Box size={[width + 0.14, 0.05, depth + 0.08]} pos={[0, -height / 2 - 0.02, 0.02]} color="#d6d3d1" rough={0.7} />
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[width - fT * 1.6, height - fT * 1.6, 0.025]} />
        <meshStandardMaterial
          color={glass.color}
          emissive={glass.emissive}
          emissiveIntensity={glass.emissiveIntensity}
          transparent
          opacity={glass.opacity}
          metalness={0.25}
          roughness={0.08}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}

function SlidingBalconyDoor({
  pos,
  width = 1.95,
  height = 2.15,
  isOpen = false,
  roomLit = false,
  lighting,
}: {
  pos: [number, number, number]
  width?: number
  height?: number
  isOpen?: boolean
  roomLit?: boolean
  lighting: HouseLightingConfig
}) {
  const frame = '#27272a'
  const w = width
  const h = height
  const depth = WALL_T + 0.06
  const slideRef = useRef<THREE.Group>(null)
  const panelW = (w - 0.16) / 2
  const slideDist = -(panelW - 0.04)
  const glass = resolveGlassMaterial(roomLit, lighting)

  useFrame((_, dt) => {
    const g = slideRef.current
    if (!g) return
    const targetX = isOpen ? slideDist : 0
    g.position.x = THREE.MathUtils.lerp(g.position.x, targetX, Math.min(1, dt * 8))
  })

  return (
    <group position={pos}>
      <Box size={[w, 0.07, depth]} pos={[0, h - 0.035, 0]} color={frame} rough={0.4} />
      <Box size={[w, 0.045, depth]} pos={[0, 0.022, 0]} color={frame} rough={0.4} />
      <Box size={[0.07, h, depth]} pos={[-w / 2 + 0.035, h / 2, 0]} color={frame} rough={0.4} />
      <Box size={[0.07, h, depth]} pos={[w / 2 - 0.035, h / 2, 0]} color={frame} rough={0.4} />

      {/* Left fixed glazed panel */}
      <group position={[-panelW / 2 - 0.01, 0, -0.015]}>
        <Box size={[0.04, h - 0.1, 0.045]} pos={[panelW / 2 - 0.02, h / 2, 0]} color={frame} rough={0.4} />
        <mesh position={[0, h / 2, 0]}>
          <boxGeometry args={[panelW - 0.04, h - 0.14, 0.02]} />
          <meshStandardMaterial
            color={glass.color}
            emissive={glass.emissive}
            emissiveIntensity={glass.emissiveIntensity}
            transparent
            opacity={glass.opacity}
            metalness={0.25}
            roughness={0.08}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Right sliding glazed panel */}
      <group ref={slideRef} position={[0, 0, 0.02]}>
        <group position={[panelW / 2 + 0.01, 0, 0]}>
          <Box size={[0.04, h - 0.1, 0.045]} pos={[-panelW / 2 + 0.02, h / 2, 0]} color={frame} rough={0.4} />
          <Box size={[0.025, 0.26, 0.06]} pos={[-panelW / 2 + 0.06, 1.05, 0]} color="#e2e8f0" rough={0.25} />
          <mesh position={[0, h / 2, 0]}>
            <boxGeometry args={[panelW - 0.04, h - 0.14, 0.02]} />
            <meshStandardMaterial
              color={glass.color}
              emissive={glass.emissive}
              emissiveIntensity={glass.emissiveIntensity}
              transparent
              opacity={glass.opacity}
              metalness={0.25}
              roughness={0.08}
              depthWrite={false}
            />
          </mesh>
        </group>
      </group>
    </group>
  )
}

function MainDoor({
  pos,
  isOpen = false,
  lighting,
}: {
  pos: [number, number, number]
  isOpen?: boolean
  lighting: HouseLightingConfig
}) {
  const frame = '#27272a'
  const h = 2.2
  const w = 1.38
  const depth = WALL_T + 0.08
  const leafRef = useRef<THREE.Group>(null)
  const glass = resolveGlassMaterial(lighting.activeZones.f1_living, lighting)
  const extLit = lighting.activeZones.exterior
  const sconceEmissiveInt = extLit ? (2.2 + lighting.nightFactor * 1.8) * lighting.lampBrightness : 0

  useFrame((_, dt) => {
    const g = leafRef.current
    if (!g) return
    const targetRot = isOpen ? 1.5 : 0
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, targetRot, Math.min(1, dt * 8))
  })

  return (
    <group position={pos}>
      <Box size={[w, 0.07, depth]} pos={[0, h - 0.035, 0]} color={frame} rough={0.4} />
      <Box size={[0.07, h, depth]} pos={[-w / 2 + 0.035, h / 2, 0]} color={frame} rough={0.4} />
      <Box size={[0.07, h, depth]} pos={[w / 2 - 0.035, h / 2, 0]} color={frame} rough={0.4} />
      <Box size={[0.05, h - 0.07, depth * 0.8]} pos={[0.3, h / 2, 0]} color={frame} rough={0.4} />

      {/* Hinged door leaf (swings inward on left hinge) */}
      <group ref={leafRef} position={[-0.61, 0, 0]}>
        <Box
          size={[0.88, h - 0.08, depth * 0.52]}
          pos={[0.44, (h - 0.08) / 2 + 0.01, 0]}
          color="#2563eb"
          rough={0.48}
        />
        {[0.55, 1.05, 1.55].map((gy) => (
          <Box key={gy} size={[0.78, 0.018, depth * 0.58]} pos={[0.44, gy, 0.004]} color="#1d4ed8" rough={0.55} />
        ))}
        <mesh position={[0.77, 1.08, depth * 0.34]} castShadow>
          <boxGeometry args={[0.028, 0.42, 0.04]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.8} roughness={0.22} />
        </mesh>
        <mesh position={[0.77, 1.08, -depth * 0.34]} castShadow>
          <boxGeometry args={[0.028, 0.42, 0.04]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.8} roughness={0.22} />
        </mesh>
      </group>

      {/* Transparent sidelight window */}
      <mesh position={[0.48, h / 2, 0]}>
        <boxGeometry args={[0.3, h - 0.14, 0.025]} />
        <meshStandardMaterial
          color={glass.color}
          emissive={glass.emissive}
          emissiveIntensity={glass.emissiveIntensity}
          transparent
          opacity={glass.opacity}
          metalness={0.25}
          roughness={0.08}
          depthWrite={false}
        />
      </mesh>
      <group position={[-w / 2 - 0.22, 1.82, depth * 0.52]}>
        <Box size={[0.09, 0.24, 0.09]} pos={[0, 0, 0]} color="#27272a" rough={0.35} />
        <mesh position={[0, 0.125, 0]}>
          <boxGeometry args={[0.07, 0.02, 0.07]} />
          <meshStandardMaterial
            color={extLit ? lighting.lampColor : '#52525b'}
            emissive={lighting.lampEmissive}
            emissiveIntensity={sconceEmissiveInt}
          />
        </mesh>
        <mesh position={[0, -0.125, 0]}>
          <boxGeometry args={[0.07, 0.02, 0.07]} />
          <meshStandardMaterial
            color={extLit ? lighting.lampColor : '#52525b'}
            emissive={lighting.lampEmissive}
            emissiveIntensity={sconceEmissiveInt}
          />
        </mesh>
        {extLit && (
          <>
            {/* Upward & downward architectural wall-wash cones */}
            <SoftLightBeam
              color={lighting.lampColor}
              opacity={(0.12 + lighting.nightFactor * 0.24) * lighting.lampBrightness}
              topR={0.34}
              bottomR={0.045}
              height={0.78}
              pos={[0, 0.51, -0.01]}
              invert={true}
            />
            <SoftLightBeam
              color={lighting.lampColor}
              opacity={(0.14 + lighting.nightFactor * 0.28) * lighting.lampBrightness}
              topR={0.045}
              bottomR={0.42}
              height={0.96}
              pos={[0, -0.6, -0.01]}
            />
          </>
        )}
      </group>
    </group>
  )
}

function ParkedCar({ pos }: { pos: [number, number, number] }) {
  return (
    <group position={pos}>
      {/* Lower body */}
      <Box size={[1.56, 0.56, 3.65]} pos={[0, 0.44, 0]} color="#f8fafc" rough={0.28} />
      {/* Front bumper & grille */}
      <Box size={[1.52, 0.24, 0.12]} pos={[0, 0.34, 1.84]} color="#e2e8f0" rough={0.35} />
      <Box size={[0.88, 0.14, 0.05]} pos={[0, 0.36, 1.89]} color="#1e293b" rough={0.4} />
      {/* Cabin & tinted glasshouse */}
      <Box size={[1.38, 0.48, 1.95]} pos={[0, 0.94, -0.15]} color="#f1f5f9" rough={0.25} />
      <Box size={[1.41, 0.36, 1.65]} pos={[0, 0.93, -0.15]} color="#0f172a" rough={0.12} />
      {/* Windshield & rear glass */}
      <Box size={[1.28, 0.38, 0.08]} pos={[0, 0.89, 0.84]} rot={[-0.45, 0, 0]} color="#1e293b" rough={0.1} />
      <Box size={[1.26, 0.34, 0.08]} pos={[0, 0.9, -1.12]} rot={[0.4, 0, 0]} color="#1e293b" rough={0.1} />
      {/* Headlights & taillights */}
      {[-0.56, 0.56].map((hx) => (
        <group key={hx}>
          <Box size={[0.24, 0.11, 0.04]} pos={[hx, 0.52, 1.83]} color="#fef9c3" rough={0.15} />
          <Box size={[0.26, 0.11, 0.04]} pos={[hx, 0.54, -1.83]} color="#dc2626" rough={0.2} />
        </group>
      ))}
      {/* 4 Wheels */}
      {[
        [-0.78, 1.12],
        [0.78, 1.12],
        [-0.78, -1.12],
        [0.78, -1.12],
      ].map(([wx, wz], i) => (
        <group key={i} position={[wx, 0.28, wz]} rotation={[0, 0, Math.PI / 2]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.28, 0.28, 0.18, 16]} />
            <meshStandardMaterial color="#18181b" roughness={0.85} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.16, 0.16, 0.2, 12]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.7} roughness={0.25} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function TropicalPorch({
  m,
  finished,
  lighting,
  isTwoStory,
  showUpperFloor,
}: {
  m: HouseLayoutMetrics
  finished: boolean
  lighting: HouseLightingConfig
  isTwoStory: boolean
  showUpperFloor: boolean
}) {
  const porchW = m.porch.w
  const porchD = m.porch.d
  const porchX = m.porch.x
  const frontZ = m.halfD
  const canopyY = isTwoStory ? SLAB2_Y + SLAB2_H / 2 : BASE_Y + WALL1_H - 0.14
  const extLit = lighting.activeZones.exterior

  return (
    <group>
      {/* Teras Depan slab (Right bay flush beside Carport) */}
      <Box
        size={[porchW, BASE_Y - 0.04, porchD]}
        pos={[porchX, (BASE_Y - 0.04) / 2, frontZ + porchD / 2]}
        color={finished ? '#d9b991' : '#b8b4ac'}
        rough={0.72}
      />
      {/* Entrance step */}
      <Box
        size={[m.porch.stepW, BASE_Y * 0.48, 0.36]}
        pos={[m.porch.stepX, BASE_Y * 0.24, frontZ + porchD + 0.17]}
        color="#d9b991"
        rough={0.75}
      />

      {finished && (
        <>
          {(!isTwoStory || showUpperFloor) && (
            <>
              <Box
                size={[porchW + 0.18, 0.18, porchD + 0.24]}
                pos={[porchX, canopyY, frontZ + porchD / 2 + 0.06]}
                color="#27272a"
                rough={0.55}
              />
              <group position={[porchX, canopyY - 0.095, frontZ + porchD / 2]}>
                <mesh>
                  <cylinderGeometry args={[0.13, 0.13, 0.018, 16]} />
                  <meshStandardMaterial color="#27272a" roughness={0.45} />
                </mesh>
                <mesh position={[0, -0.008, 0]}>
                  <cylinderGeometry args={[0.1, 0.1, 0.016, 16]} />
                  <meshStandardMaterial
                    color={extLit ? lighting.lampColor : '#d4d4d8'}
                    emissive={lighting.lampEmissive}
                    emissiveIntensity={extLit ? (1.8 + lighting.nightFactor * 1.4) * lighting.lampBrightness : 0}
                  />
                </mesh>
                {extLit && (
                  <>
                    <SoftLightBeam
                      color={lighting.lampColor}
                      opacity={(0.08 + lighting.nightFactor * 0.22) * lighting.lampBrightness}
                      topR={0.11}
                      bottomR={1.05}
                      height={1.45}
                      pos={[0, -0.74, 0]}
                    />
                  </>
                )}
              </group>
            </>
          )}

          {/* Stone column between Carport and Teras Depan */}
          <Box
            size={[0.34, WALL1_H - 0.16, 0.34]}
            pos={[m.porch.colX, BASE_Y + (WALL1_H - 0.16) / 2, m.porch.colZ]}
            color="#57534e"
            rough={0.92}
          />
          {[0.8, 1.35, 1.9, 2.45].map((yOff) => (
            <Box
              key={yOff}
              size={[0.36, 0.025, 0.36]}
              pos={[m.porch.colX, BASE_Y + yOff, m.porch.colZ]}
              color="#3f3b37"
              rough={0.9}
            />
          ))}

          {/* Timber accent slats on right edge of porch */}
          {Array.from({ length: 5 }, (_, i) => (
            <Box
              key={i}
              size={[0.045, WALL1_H - 0.18, 0.085]}
              pos={[
                porchX + porchW / 2 - 0.12 - i * 0.11,
                BASE_Y + (WALL1_H - 0.18) / 2,
                frontZ + porchD - 0.14,
              ]}
              color="#b47441"
              rough={0.55}
            />
          ))}

          {/* Floor 2 Front Balcony glass railing directly over Teras Depan */}
          {isTwoStory && showUpperFloor && (
            <group position={[porchX, FLOOR2_Y, frontZ + porchD / 2 + 0.04]}>
              <Box size={[porchW + 0.16, 0.045, 0.05]} pos={[0, 0.96, (porchD + 0.08) / 2]} color="#1e293b" rough={0.35} />
              <mesh position={[0, 0.48, (porchD + 0.08) / 2]}>
                <boxGeometry args={[porchW + 0.12, 0.9, 0.025]} />
                <meshStandardMaterial color="#bae6fd" transparent opacity={0.4} roughness={0.1} metalness={0.2} depthWrite={false} />
              </mesh>
              {[-1, 1].map((side) => (
                <group key={side}>
                  <Box
                    size={[0.05, 0.045, porchD + 0.08]}
                    pos={[side * (porchW / 2 + 0.06), 0.96, 0]}
                    color="#1e293b"
                    rough={0.35}
                  />
                  <mesh position={[side * (porchW / 2 + 0.06), 0.48, 0]}>
                    <boxGeometry args={[0.025, 0.9, porchD + 0.06]} />
                    <meshStandardMaterial color="#bae6fd" transparent opacity={0.4} roughness={0.1} metalness={0.2} depthWrite={false} />
                  </mesh>
                  <Box
                    size={[0.055, 0.98, 0.055]}
                    pos={[side * (porchW / 2 + 0.06), 0.49, (porchD + 0.08) / 2]}
                    color="#1e293b"
                    rough={0.35}
                  />
                </group>
              ))}
            </group>
          )}
        </>
      )}
    </group>
  )
}

function SiteEnvironment({
  m,
  earthStage,
  landscaped,
}: {
  m: HouseLayoutMetrics
  earthStage: boolean
  landscaped: boolean
}) {
  const padW = m.W + 3.4
  const frontExt = m.carport.d + 0.35
  const backExt = m.backGarden.d + 0.35
  const padD = m.D + frontExt + backExt
  const padZ = (frontExt - backExt) / 2
  const frontZ = m.halfD

  return (
    <group>
      {/* Plinth base & site lot */}
      <Box size={[padW + 0.3, 0.32, padD + 0.3]} pos={[0, -0.18, padZ]} color="#e5e7eb" rough={0.6} />
      <Box
        size={[padW, 0.08, padD]}
        pos={[0, -0.02, padZ]}
        color={landscaped ? '#7fa662' : earthStage ? '#9a7a56' : '#8fb074'}
        rough={0.96}
      />
      {earthStage && !landscaped && (
        <Box size={[m.W + 0.8, 0.05, m.D + 0.8]} pos={[0, 0.03, 0]} color="#dcc58c" rough={1} />
      )}

      {/* Carport slab (always visible once pondasi/site takes shape) */}
      <Box
        size={[m.carport.w, 0.06, m.carport.d]}
        pos={[m.carport.x, 0.03, frontZ + m.carport.d / 2]}
        color="#cbd5e1"
        rough={0.85}
      />

      {landscaped && (
        <>
          {/* Parked 3D Car inside Carport */}
          <ParkedCar pos={[m.carport.x, 0.05, frontZ + 2.02]} />

          {/* Modern Carport Steel + Glass Canopy */}
          <group position={[m.carport.x, BASE_Y + WALL1_H - 0.12, frontZ + (m.carport.d - 0.25) / 2]}>
            <Box size={[m.carport.w - 0.08, 0.06, m.carport.d - 0.25]} pos={[0, 0, 0]} color="#1e293b" rough={0.45} />
            <mesh position={[0, 0.035, 0]}>
              <boxGeometry args={[m.carport.w - 0.2, 0.02, m.carport.d - 0.35]} />
              <meshStandardMaterial color="#94a3b8" transparent opacity={0.45} roughness={0.15} metalness={0.3} depthWrite={false} />
            </mesh>
          </group>
          <Box
            size={[0.09, BASE_Y + WALL1_H - 0.15, 0.09]}
            pos={[-m.halfW + 0.12, (BASE_Y + WALL1_H - 0.15) / 2, frontZ + m.carport.d - 0.3]}
            color="#1e293b"
            rough={0.4}
          />
          <Box
            size={[0.09, BASE_Y + WALL1_H - 0.15, 0.09]}
            pos={[m.leftRoomX - 0.12, (BASE_Y + WALL1_H - 0.15) / 2, frontZ + m.carport.d - 0.3]}
            color="#1e293b"
            rough={0.4}
          />

          {/* Taman Depan stepping stones + planter */}
          {[0, 1, 2, 3].map((idx) => (
            <Box
              key={idx}
              size={[1.2, 0.05, 0.42]}
              pos={[m.porch.stepX, 0.03, frontZ + m.porch.d + 0.65 + idx * 0.62]}
              color="#e7e5e4"
              rough={0.8}
            />
          ))}
          <Box
            size={[Math.max(1.5, m.porch.w * 0.42), 0.28, 0.48]}
            pos={[m.halfW - 0.95, 0.14, frontZ + m.porch.d + 0.45]}
            color="#57534e"
            rough={0.85}
          />
          <Shrub pos={[m.halfW - 1.25, 0.26, frontZ + m.porch.d + 0.45]} scale={0.85} />
          <Shrub pos={[m.halfW - 0.65, 0.26, frontZ + m.porch.d + 0.45]} scale={0.75} />
          <ArchTree pos={[m.halfW + 0.65, 0.02, frontZ + 2.85]} scale={1.0} />
          <Shrub pos={[-m.halfW - 0.65, 0.02, frontZ + 1.2]} scale={1.0} />

          {/* Taman Belakang: Perimeter fence wall + corner water pond + plants */}
          <Box size={[m.W + 0.16, 1.35, 0.12]} pos={[0, 0.675, -m.halfD - m.backGarden.d]} color="#e2e8f0" rough={0.8} />
          <Box size={[0.12, 1.35, m.backGarden.d]} pos={[-m.halfW - 0.02, 0.675, m.backGarden.zCenter]} color="#e2e8f0" rough={0.8} />
          <Box size={[0.12, 1.35, m.backGarden.d]} pos={[m.halfW + 0.02, 0.675, m.backGarden.zCenter]} color="#e2e8f0" rough={0.8} />

          {/* Back-left corner decorative koi pond */}
          <group position={[-m.halfW + 0.72, 0.04, -m.halfD - m.backGarden.d + 0.62]}>
            <Box size={[1.25, 0.14, 1.05]} pos={[0, 0.04, 0]} color="#64748b" rough={0.85} />
            <mesh position={[0, 0.1, 0]}>
              <boxGeometry args={[1.08, 0.04, 0.88]} />
              <meshStandardMaterial color="#38bdf8" roughness={0.12} metalness={0.25} />
            </mesh>
          </group>
          <Shrub pos={[m.halfW - 0.55, 0.02, -m.halfD - 0.65]} scale={0.95} />
          <ArchTree pos={[m.halfW + 0.75, 0.02, -m.halfD - 0.35]} scale={0.88} />
        </>
      )}
    </group>
  )
}

function WallBricks({ len, baseY, wallH, color }: { len: number; baseY: number; wallH: number; color: string }) {
  return (
    <group position={[0, baseY, 0]}>
      <Box size={[len, wallH, WALL_T * 0.78]} pos={[0, wallH / 2, 0]} color="#d8d4cc" />
      <InstancedGrid w={len} h={wallH} cell={[0.24, 0.08]} thick={WALL_T} plane="xy" stagger color={color} />
    </group>
  )
}

interface WallPiece {
  cx: number
  w: number
  y0: number
  h: number
  allowBricks: boolean
}

function SegmentedWall({
  len,
  baseY,
  wallH,
  openings,
  finished,
  outerColor,
  brickColor,
  interiorColor,
  inward,
  trimEnds = 0,
}: {
  len: number
  baseY: number
  wallH: number
  openings: WallOpening[]
  finished: boolean
  outerColor: string
  brickColor: string
  interiorColor: string | null
  inward: number
  trimEnds?: number
}) {
  const pieces = useMemo<WallPiece[]>(() => {
    const out: WallPiece[] = []
    const half = len / 2
    const sorted = [...openings].sort((a, b) => a.cx - a.width / 2 - (b.cx - b.width / 2))
    let cursor = -half

    for (const op of sorted) {
      const left = Math.max(-half, op.cx - op.width / 2)
      const right = Math.min(half, op.cx + op.width / 2)
      if (left - cursor > 0.02) {
        const w = left - cursor
        out.push({ cx: (cursor + left) / 2, w, y0: 0, h: wallH, allowBricks: w >= 0.45 })
      }
      const opW = Math.max(0.02, right - left)
      if (op.bottomY > 0.02) {
        out.push({ cx: (left + right) / 2, w: opW, y0: 0, h: op.bottomY, allowBricks: opW >= 0.45 && op.bottomY >= 0.45 })
      }
      const topEnd = op.bottomY + op.height
      if (wallH - topEnd > 0.02) {
        out.push({
          cx: (left + right) / 2,
          w: opW,
          y0: topEnd,
          h: wallH - topEnd,
          allowBricks: false,
        })
      }
      cursor = Math.max(cursor, right)
    }

    if (half - cursor > 0.02) {
      const w = half - cursor
      out.push({ cx: (cursor + half) / 2, w, y0: 0, h: wallH, allowBricks: w >= 0.45 })
    }
    return out
  }, [len, wallH, openings])

  return (
    <group>
      {pieces.map((p, idx) => {
        const paintMin = -len / 2 + trimEnds
        const paintMax = len / 2 - trimEnds
        const segLeft = Math.max(paintMin, p.cx - p.w / 2)
        const segRight = Math.min(paintMax, p.cx + p.w / 2)
        const paintW = segRight - segLeft
        const paintCx = (segLeft + segRight) / 2

        return (
          <group key={idx}>
            {finished ? (
              <Box
                size={[p.w, p.h, WALL_T + 0.015]}
                pos={[p.cx, baseY + p.y0 + p.h / 2, 0]}
                color={outerColor}
                rough={0.68}
              />
            ) : p.allowBricks ? (
              <group position={[p.cx, 0, 0]}>
                <WallBricks len={p.w} baseY={baseY + p.y0} wallH={p.h} color={brickColor} />
              </group>
            ) : (
              <Box
                size={[p.w, p.h, WALL_T]}
                pos={[p.cx, baseY + p.y0 + p.h / 2, 0]}
                color={brickColor}
                rough={0.85}
              />
            )}
            {finished && interiorColor && paintW > 0.04 && p.h > 0.04 && (
              <Box
                size={[paintW, p.h - 0.02, 0.018]}
                pos={[paintCx, baseY + p.y0 + p.h / 2, inward * (WALL_T / 2 + 0.015)]}
                color={interiorColor}
                rough={0.72}
              />
            )}
          </group>
        )
      })}
    </group>
  )
}

function GroundWalls({
  W,
  D,
  m,
  cfg,
  finished,
  lighting,
  isTwoStory,
  showUpperFloor,
  mainDoorOpen,
  backTerraceDoorOpen,
}: {
  W: number
  D: number
  m: HouseLayoutMetrics
  cfg: HouseConfig
  finished: boolean
  lighting: HouseLightingConfig
  isTwoStory: boolean
  showUpperFloor: boolean
  mainDoorOpen: boolean
  backTerraceDoorOpen: boolean
}) {
  const outer = cfg.exteriorColor ?? '#f4f0e8'
  const { backRightWallCx, backRightWallLen, leftMainWallCz, leftMainWallLen, backTerraceWallCx, backTerraceWallLen } =
    m.wallSpans

  const sides: Array<{
    pos: [number, number, number]
    rot: number
    len: number
    inward: number
    openings: WallOpening[]
    trimEnds: number
  }> = [
    { pos: [0, 0, D / 2], rot: 0, len: W + WALL_T, inward: -1, openings: m.openings.groundFront, trimEnds: WALL_T + 0.02 },
    { pos: [backRightWallCx, 0, -D / 2], rot: 0, len: backRightWallLen, inward: 1, openings: m.openings.groundBackRight, trimEnds: 0.02 },
    { pos: [backTerraceWallCx, 0, m.zBackTerraceFront], rot: 0, len: backTerraceWallLen, inward: 1, openings: m.openings.groundBackTerrace, trimEnds: 0.02 },
    { pos: [W / 2, 0, 0], rot: Math.PI / 2, len: D - WALL_T, inward: -1, openings: m.openings.groundRight, trimEnds: 0.01 },
    { pos: [-W / 2, 0, leftMainWallCz], rot: Math.PI / 2, len: leftMainWallLen, inward: 1, openings: m.openings.groundLeft, trimEnds: 0.01 },
  ]

  const doorLeftEdge = m.mainDoor.cx - m.mainDoor.width / 2
  const doorRightEdge = m.mainDoor.cx + m.mainDoor.width / 2
  const frontLeftSpan = doorLeftEdge - (-W / 2 - WALL_T / 2 - 0.02)
  const frontRightSpan = (W / 2 + WALL_T / 2 + 0.02) - doorRightEdge

  return (
    <group>
      {sides.map((s, i) => (
        <group key={i} position={s.pos} rotation={[0, s.rot, 0]}>
          <SegmentedWall
            len={s.len}
            baseY={BASE_Y}
            wallH={WALL1_H}
            openings={s.openings}
            finished={finished}
            outerColor={outer}
            brickColor={cfg.wallColor}
            interiorColor={cfg.interiorColor}
            inward={s.inward}
            trimEnds={s.trimEnds}
          />
        </group>
      ))}

      {finished && (
        <>
          {frontLeftSpan > 0.1 && (
            <Box
              size={[frontLeftSpan, 0.24, 0.03]}
              pos={[doorLeftEdge - frontLeftSpan / 2, BASE_Y + 0.12, D / 2 + WALL_T / 2 + 0.015]}
              color="#64748b"
              rough={0.85}
            />
          )}
          {frontRightSpan > 0.1 && (
            <Box
              size={[frontRightSpan, 0.24, 0.03]}
              pos={[doorRightEdge + frontRightSpan / 2, BASE_Y + 0.12, D / 2 + WALL_T / 2 + 0.015]}
              color="#64748b"
              rough={0.85}
            />
          )}
          <Box
            size={[backRightWallLen, 0.24, 0.03]}
            pos={[backRightWallCx, BASE_Y + 0.12, -D / 2 - WALL_T / 2 - 0.015]}
            color="#64748b"
            rough={0.85}
          />
        </>
      )}

      <MainDoor pos={[m.mainDoor.cx, BASE_Y, D / 2]} isOpen={mainDoorOpen} lighting={lighting} />
      <SlidingBalconyDoor
        pos={[m.backTerraceDoor.cx, BASE_Y, m.zBackTerraceFront]}
        width={m.backTerraceDoor.width}
        height={m.backTerraceDoor.height}
        isOpen={backTerraceDoorOpen}
        roomLit={lighting.activeZones.f1_kitchen}
        lighting={lighting}
      />

      {m.openings.groundFront
        .filter((o) => o.bottomY > 0)
        .map((win, idx) => (
          <ModernWindow
            key={`gf-${idx}`}
            pos={[win.cx, BASE_Y + win.bottomY + win.height / 2, D / 2]}
            width={win.width}
            height={win.height}
            roomLit={win.cx < m.leftRoomX ? lighting.activeZones.f1_bed1 : lighting.activeZones.f1_living}
            lighting={lighting}
          />
        ))}
      {m.openings.groundBackRight.map((win, idx) => (
        <ModernWindow
          key={`gbr-${idx}`}
          pos={[backRightWallCx + win.cx, BASE_Y + win.bottomY + win.height / 2, -D / 2]}
          width={win.width}
          height={win.height}
          roomLit={lighting.activeZones.f1_bed2}
          lighting={lighting}
        />
      ))}
      {m.openings.groundRight.map((win, idx) => {
        const zWorld = -win.cx
        const rLit =
          zWorld > m.zBathFront
            ? lighting.activeZones.f1_living
            : zWorld >= m.zBathBack
              ? lighting.activeZones.f1_bath1
              : lighting.activeZones.f1_bed2
        return (
          <ModernWindow
            key={`gr-${idx}`}
            pos={[W / 2, BASE_Y + win.bottomY + win.height / 2, zWorld]}
            rotY={Math.PI / 2}
            width={win.width}
            height={win.height}
            roomLit={rLit}
            lighting={lighting}
          />
        )
      })}
      {m.openings.groundLeft.map((win, idx) => (
        <ModernWindow
          key={`gl-${idx}`}
          pos={[-W / 2, BASE_Y + win.bottomY + win.height / 2, leftMainWallCz - win.cx]}
          rotY={Math.PI / 2}
          width={win.width}
          height={win.height}
          roomLit={lighting.activeZones.f1_bed1}
          lighting={lighting}
        />
      ))}

      <TropicalPorch
        m={m}
        finished={finished}
        lighting={lighting}
        isTwoStory={isTwoStory}
        showUpperFloor={showUpperFloor}
      />
    </group>
  )
}

function UpperStoryWalls({
  W,
  D,
  m,
  cfg,
  finished,
  lighting,
  balconyDoorOpen,
  backBalconyDoorOpen,
}: {
  W: number
  D: number
  m: HouseLayoutMetrics
  cfg: HouseConfig
  finished: boolean
  lighting: HouseLightingConfig
  balconyDoorOpen: boolean
  backBalconyDoorOpen: boolean
}) {
  const outer = cfg.exteriorColor ?? '#f4f0e8'
  const { backRightWallCx, backRightWallLen, leftMainWallCz, leftMainWallLen, backTerraceWallCx, backTerraceWallLen } =
    m.wallSpans

  const sides: Array<{
    pos: [number, number, number]
    rot: number
    len: number
    inward: number
    openings: WallOpening[]
    trimEnds: number
  }> = [
    { pos: [0, 0, D / 2], rot: 0, len: W + WALL_T, inward: -1, openings: m.openings.upperFront, trimEnds: WALL_T + 0.02 },
    { pos: [backRightWallCx, 0, -D / 2], rot: 0, len: backRightWallLen, inward: 1, openings: m.openings.upperBackRight, trimEnds: 0.02 },
    { pos: [backTerraceWallCx, 0, m.zBackTerraceFront], rot: 0, len: backTerraceWallLen, inward: 1, openings: m.openings.upperBackBalcony, trimEnds: 0.02 },
    { pos: [W / 2, 0, 0], rot: Math.PI / 2, len: D - WALL_T, inward: -1, openings: m.openings.upperRight, trimEnds: 0.01 },
    { pos: [-W / 2, 0, leftMainWallCz], rot: Math.PI / 2, len: leftMainWallLen, inward: 1, openings: m.openings.upperLeft, trimEnds: 0.01 },
  ]

  const backBalcW = m.backTerrace.w
  const backBalcD = m.backTerrace.d

  return (
    <group>
      {sides.map((s, i) => (
        <group key={i} position={s.pos} rotation={[0, s.rot, 0]}>
          <SegmentedWall
            len={s.len}
            baseY={FLOOR2_Y}
            wallH={WALL2_H}
            openings={s.openings}
            finished={finished}
            outerColor={outer}
            brickColor={cfg.wallColor}
            interiorColor={cfg.interiorColor}
            inward={s.inward}
            trimEnds={s.trimEnds}
          />
        </group>
      ))}

      {finished && (
        <>
          <Box size={[W + 0.24, SLAB2_H + 0.02, 0.06]} pos={[0, SLAB2_Y + SLAB2_H / 2, D / 2 + 0.1]} color="#334155" rough={0.55} />
          <Box size={[W + 0.24, SLAB2_H + 0.02, 0.06]} pos={[0, SLAB2_Y + SLAB2_H / 2, -D / 2 - 0.1]} color="#334155" rough={0.55} />
          <Box size={[0.06, SLAB2_H + 0.02, D + 0.24]} pos={[W / 2 + 0.1, SLAB2_Y + SLAB2_H / 2, 0]} color="#334155" rough={0.55} />
          <Box size={[0.06, SLAB2_H + 0.02, D + 0.24]} pos={[-W / 2 - 0.1, SLAB2_Y + SLAB2_H / 2, 0]} color="#334155" rough={0.55} />

          {/* Timber slats on Floor 2 front facade left side */}
          {Array.from({ length: 6 }, (_, i) => (
            <Box
              key={i}
              size={[0.055, WALL2_H - 0.2, 0.06]}
              pos={[-W / 2 + 0.24 + i * 0.12, FLOOR2_Y + WALL2_H / 2, D / 2 + WALL_T / 2 + 0.03]}
              color="#b47441"
              rough={0.55}
            />
          ))}

          {/* Glass + steel railings for Back Balcony (Balkon Belakang) */}
          <group>
            <Box size={[backBalcW, 0.045, 0.05]} pos={[m.backTerrace.x, FLOOR2_Y + 0.96, -m.halfD + 0.02]} color="#1e293b" rough={0.35} />
            <mesh position={[m.backTerrace.x, FLOOR2_Y + 0.48, -m.halfD + 0.02]}>
              <boxGeometry args={[backBalcW - 0.06, 0.9, 0.025]} />
              <meshStandardMaterial color="#bae6fd" transparent opacity={0.4} roughness={0.1} metalness={0.2} depthWrite={false} />
            </mesh>
            <Box size={[0.05, 0.045, backBalcD]} pos={[-m.halfW + 0.02, FLOOR2_Y + 0.96, m.backTerrace.zCenter]} color="#1e293b" rough={0.35} />
            <mesh position={[-m.halfW + 0.02, FLOOR2_Y + 0.48, m.backTerrace.zCenter]}>
              <boxGeometry args={[0.025, 0.9, backBalcD - 0.06]} />
              <meshStandardMaterial color="#bae6fd" transparent opacity={0.4} roughness={0.1} metalness={0.2} depthWrite={false} />
            </mesh>
            <Box size={[0.055, 0.98, 0.055]} pos={[-m.halfW + 0.02, FLOOR2_Y + 0.49, -m.halfD + 0.02]} color="#1e293b" rough={0.35} />
          </group>

          <group position={[W * 0.42, FLOOR2_Y + 1.75, D / 2 + WALL_T / 2 + 0.05]}>
            <Box size={[0.09, 0.22, 0.08]} pos={[0, 0, 0]} color="#27272a" rough={0.35} />
            <mesh position={[0, 0.115, 0]}>
              <boxGeometry args={[0.07, 0.02, 0.06]} />
              <meshStandardMaterial
                color={lighting.activeZones.exterior ? lighting.lampColor : '#52525b'}
                emissive={lighting.lampEmissive}
                emissiveIntensity={
                  lighting.activeZones.exterior
                    ? (1.8 + lighting.nightFactor * 1.4) * lighting.lampBrightness
                    : 0
                }
              />
            </mesh>
            {lighting.activeZones.exterior && (
              <>
                <SoftLightBeam
                  color={lighting.lampColor}
                  opacity={(0.12 + lighting.nightFactor * 0.24) * lighting.lampBrightness}
                  topR={0.34}
                  bottomR={0.045}
                  height={0.72}
                  pos={[0, 0.48, -0.01]}
                  invert={true}
                />
              </>
            )}
          </group>
        </>
      )}

      <SlidingBalconyDoor
        pos={[m.balconyDoor.cx, FLOOR2_Y, D / 2]}
        width={m.balconyDoor.width}
        isOpen={balconyDoorOpen}
        roomLit={lighting.activeZones.f2_lounge}
        lighting={lighting}
      />
      <SlidingBalconyDoor
        pos={[m.backBalconyDoor.cx, FLOOR2_Y, m.zBackTerraceFront]}
        width={m.backBalconyDoor.width}
        height={m.backBalconyDoor.height}
        isOpen={backBalconyDoorOpen}
        roomLit={lighting.activeZones.f2_lounge}
        lighting={lighting}
      />

      {m.openings.upperFront
        .filter((o) => o.bottomY > 0)
        .map((win, idx) => (
          <ModernWindow
            key={`uf-${idx}`}
            pos={[win.cx, FLOOR2_Y + win.bottomY + win.height / 2, D / 2]}
            width={win.width}
            height={win.height}
            roomLit={win.cx < m.leftRoomX ? lighting.activeZones.f2_master : lighting.activeZones.f2_lounge}
            lighting={lighting}
          />
        ))}
      {m.openings.upperBackRight.map((win, idx) => (
        <ModernWindow
          key={`ubr-${idx}`}
          pos={[backRightWallCx + win.cx, FLOOR2_Y + win.bottomY + win.height / 2, -D / 2]}
          width={win.width}
          height={win.height}
          roomLit={lighting.activeZones.f2_bed3}
          lighting={lighting}
        />
      ))}
      {m.openings.upperRight.map((win, idx) => {
        const zWorld = -win.cx
        const rLit =
          zWorld > m.zBathFront
            ? lighting.activeZones.f2_lounge
            : zWorld >= m.zBathBack
              ? lighting.activeZones.f2_bath2
              : lighting.activeZones.f2_bed3
        return (
          <ModernWindow
            key={`ur-${idx}`}
            pos={[W / 2, FLOOR2_Y + win.bottomY + win.height / 2, zWorld]}
            rotY={Math.PI / 2}
            width={win.width}
            height={win.height}
            roomLit={rLit}
            lighting={lighting}
          />
        )
      })}
      {m.openings.upperLeft.map((win, idx) => (
        <ModernWindow
          key={`ul-${idx}`}
          pos={[-W / 2, FLOOR2_Y + win.bottomY + win.height / 2, leftMainWallCz - win.cx]}
          rotY={Math.PI / 2}
          width={win.width}
          height={win.height}
          roomLit={lighting.activeZones.f2_master}
          lighting={lighting}
        />
      ))}
    </group>
  )
}

function Structure({
  W,
  D,
  m,
  topY,
  isTwoStory,
  concreteColor,
}: {
  W: number
  D: number
  m: HouseLayoutMetrics
  topY: number
  isTwoStory: boolean
  concreteColor: string
}) {
  const pts: Array<[number, number]> = [
    [-W / 2, D / 2],
    [m.frontColumnX, D / 2],
    [W / 2, D / 2],
    [-W / 2, -D / 2],
    [m.rightRoomX, -D / 2],
    [W / 2, -D / 2],
    [-W / 2, m.zBed1Back],
    [-W / 2, m.zBackTerraceFront],
    [W / 2, m.zBathFront],
    [W / 2, m.zBathBack],
  ]
  return (
    <group>
      {pts.map(([x, z], i) => (
        <Box key={i} size={[0.26, topY + 0.14, 0.26]} pos={[x, (topY + 0.14) / 2, z]} color={concreteColor} />
      ))}
      <Box size={[W + 0.26, 0.18, 0.22]} pos={[0, BASE_Y - 0.06, D / 2]} color={concreteColor} />
      <Box size={[W + 0.26, 0.18, 0.22]} pos={[0, BASE_Y - 0.06, -D / 2]} color={concreteColor} />
      <Box size={[0.22, 0.18, D]} pos={[W / 2, BASE_Y - 0.06, 0]} color={concreteColor} />
      <Box size={[0.22, 0.18, D]} pos={[-W / 2, BASE_Y - 0.06, 0]} color={concreteColor} />

      {isTwoStory && (
        <>
          <Box size={[W + 0.26, 0.2, 0.24]} pos={[0, SLAB2_Y + 0.06, D / 2]} color={concreteColor} />
          <Box size={[W + 0.26, 0.2, 0.24]} pos={[0, SLAB2_Y + 0.06, -D / 2]} color={concreteColor} />
          <Box size={[0.24, 0.2, D]} pos={[W / 2, SLAB2_Y + 0.06, 0]} color={concreteColor} />
          <Box size={[0.24, 0.2, D]} pos={[-W / 2, SLAB2_Y + 0.06, 0]} color={concreteColor} />
        </>
      )}

      <Box size={[W + 0.26, 0.22, 0.24]} pos={[0, topY + 0.06, D / 2]} color={concreteColor} />
      <Box size={[W + 0.26, 0.22, 0.24]} pos={[0, topY + 0.06, -D / 2]} color={concreteColor} />
      <Box size={[0.24, 0.22, D]} pos={[W / 2, topY + 0.06, 0]} color={concreteColor} />
      <Box size={[0.24, 0.22, D]} pos={[-W / 2, topY + 0.06, 0]} color={concreteColor} />
    </group>
  )
}

function Foundation({ W, D }: { W: number; D: number }) {
  const c = '#78716c'
  return (
    <group>
      <Box size={[W + 0.65, BASE_Y + 0.04, 0.52]} pos={[0, BASE_Y / 2, D / 2]} color={c} rough={0.98} />
      <Box size={[W + 0.65, BASE_Y + 0.04, 0.52]} pos={[0, BASE_Y / 2, -D / 2]} color={c} rough={0.98} />
      <Box size={[0.52, BASE_Y + 0.04, D]} pos={[W / 2, BASE_Y / 2, 0]} color={c} rough={0.98} />
      <Box size={[0.52, BASE_Y + 0.04, D]} pos={[-W / 2, BASE_Y / 2, 0]} color={c} rough={0.98} />
    </group>
  )
}

function Ceiling({ W, D, topY }: { W: number; D: number; topY: number }) {
  return (
    <Box
      size={[W - 0.1, 0.04, D - 0.1]}
      pos={[0, topY - 0.02, 0]}
      color="#f5f5f2"
      rough={0.55}
    />
  )
}

function Roof({ W, D, topY, cfg, visible }: { W: number; D: number; topY: number; cfg: HouseConfig; visible: boolean }) {
  const xray = useContext(XRayContext)
  const highlight = useContext(HighlightContext)
  const emissiveColor =
    highlight === 'selected' ? '#2563eb' : highlight === 'hover' ? '#0ea5e9' : '#000000'
  const emissiveIntensity =
    highlight === 'selected' ? (xray ? 0.6 : 0.4) : highlight === 'hover' ? (xray ? 0.42 : 0.26) : 0
  const ang = (27 * Math.PI) / 180
  const S = D + 1.65
  const len = W + 1.55
  const half = S / 2
  const s = half / Math.cos(ang)
  const rise = half * Math.tan(ang)
  const baseY = topY + 0.14

  const gable = useMemo(() => {
    const sh = new THREE.Shape()
    sh.moveTo(-D / 2, 0)
    sh.lineTo(D / 2, 0)
    sh.lineTo(0, rise * (D / S) + 0.05)
    sh.closePath()
    const g = new THREE.ExtrudeGeometry(sh, { depth: WALL_T, bevelEnabled: false })
    g.translate(0, 0, -WALL_T / 2)
    g.rotateY(Math.PI / 2)
    return g
  }, [D, rise, S])

  const rafters: number[] = []
  for (let x = -len / 2 + 0.35; x < len / 2; x += 0.65) rafters.push(x)

  if (!visible) return null

  return (
    <group>
      {[-1, 1].map((side) => (
        <group
          key={side}
          position={[0, baseY + rise / 2, (side * S) / 4]}
          rotation={[side * ang, 0, 0]}
        >
          {cfg.roofFrameOnly ? (
            <>
              {rafters.map((x) => (
                <Box key={x} size={[0.05, 0.08, s]} pos={[x, 0, 0]} color="#94a3b8" rough={0.35} />
              ))}
              {Array.from({ length: Math.ceil(s / 0.45) }, (_, i) => (
                <Box
                  key={i}
                  size={[len, 0.03, 0.03]}
                  pos={[0, 0.06, -s / 2 + 0.2 + i * 0.45]}
                  color="#64748b"
                  rough={0.4}
                />
              ))}
            </>
          ) : (
            <>
              <Box size={[len - 0.04, 0.04, s - 0.04]} pos={[0, -0.04, 0]} color="#f1f5f9" rough={0.7} />
              <Box size={[len, 0.06, s]} pos={[0, 0.01, 0]} color={cfg.roofColor} rough={0.6} />
              {Array.from({ length: Math.floor(s / 0.42) }, (_, i) => (
                <Box
                  key={i}
                  size={[len + 0.01, 0.025, 0.04]}
                  pos={[0, 0.045, -s / 2 + 0.22 + i * 0.42]}
                  color="#334155"
                  rough={0.55}
                />
              ))}
              <Box
                size={[len + 0.06, 0.14, 0.05]}
                pos={[0, -0.02, side * (s / 2 + 0.01)]}
                color="#f8fafc"
                rough={0.45}
              />
            </>
          )}
        </group>
      ))}

      <Box
        size={[len + 0.08, 0.13, 0.22]}
        pos={[0, baseY + rise + 0.05, 0]}
        color={cfg.roofFrameOnly ? '#94a3b8' : '#1e293b'}
        rough={0.5}
      />

      {!cfg.roofFrameOnly && (
        <>
          <mesh geometry={gable} position={[W / 2, baseY, 0]} castShadow={!xray} receiveShadow={!xray}>
            <meshStandardMaterial
              key={xray ? 'xray' : 'solid'}
              color={xray ? '#cbd5e1' : (cfg.exteriorColor ?? cfg.wallColor)}
              roughness={xray ? 0.25 : 0.72}
              emissive={emissiveColor}
              emissiveIntensity={emissiveIntensity}
              transparent={xray}
              opacity={xray ? 0.17 : 1}
              depthWrite={!xray}
            />
          </mesh>
          <mesh geometry={gable} position={[-W / 2, baseY, 0]} castShadow={!xray} receiveShadow={!xray}>
            <meshStandardMaterial
              key={xray ? 'xray' : 'solid'}
              color={xray ? '#cbd5e1' : (cfg.exteriorColor ?? cfg.wallColor)}
              roughness={xray ? 0.25 : 0.72}
              emissive={emissiveColor}
              emissiveIntensity={emissiveIntensity}
              transparent={xray}
              opacity={xray ? 0.17 : 1}
              depthWrite={!xray}
            />
          </mesh>
        </>
      )}
    </group>
  )
}

function Preparation({ W, D }: { W: number; D: number }) {
  const mx = W / 2 + 1.55
  const mz = D / 2 + 1.55
  const stakes: Array<[number, number]> = [
    [mx, mz],
    [-mx, mz],
    [mx, -mz],
    [-mx, -mz],
  ]
  return (
    <group>
      {stakes.map(([x, z], i) => (
        <Box key={i} size={[0.08, 0.85, 0.08]} pos={[x, 0.42, z]} color="#8a5d2b" />
      ))}
      <Box size={[mx * 2, 0.04, 0.12]} pos={[0, 0.76, mz]} color="#d9b77c" />
      <Box size={[mx * 2, 0.04, 0.12]} pos={[0, 0.76, -mz]} color="#d9b77c" />
      <Box size={[0.12, 0.04, mz * 2]} pos={[mx, 0.76, 0]} color="#d9b77c" />
      <Box size={[0.12, 0.04, mz * 2]} pos={[-mx, 0.76, 0]} color="#d9b77c" />
    </group>
  )
}

function ExteriorGardenLights({
  m,
  lighting,
}: {
  m: HouseLayoutMetrics
  lighting: HouseLightingConfig
}) {
  const lit = lighting.activeZones.exterior
  const positions: Array<[number, number, number]> = [
    [m.porch.colX + 0.18, 0, m.halfD + m.porch.d + 1.35],
    [m.halfW - 0.35, 0, m.halfD + m.porch.d + 1.35],
    [m.backTerrace.x - m.backTerrace.w * 0.3, 0, -m.halfD - 0.55],
  ]
  const capEmissive = lit ? (1.8 + lighting.nightFactor * 1.4) * lighting.lampBrightness : 0

  return (
    <group>
      {positions.map(([x, y, z], i) => (
        <group key={`bollard-${i}`} position={[x, y, z]}>
          {/* Dark aluminum bollard post */}
          <mesh position={[0, 0.32, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.055, 0.64, 12]} />
            <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.5} />
          </mesh>
          {/* Diffuser lantern ring */}
          <mesh position={[0, 0.66, 0]}>
            <cylinderGeometry args={[0.048, 0.048, 0.1, 12]} />
            <meshStandardMaterial
              color={lit ? lighting.lampColor : '#71717a'}
              emissive={lighting.lampEmissive}
              emissiveIntensity={capEmissive}
            />
          </mesh>
          {/* Top cap */}
          <mesh position={[0, 0.725, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.06, 0.03, 12]} />
            <meshStandardMaterial color="#18181b" roughness={0.35} metalness={0.6} />
          </mesh>
          {lit && (
            <SoftLightPool
              color={lighting.lampColor}
              opacity={(0.08 + lighting.nightFactor * 0.28) * lighting.lampBrightness}
              radius={1.45}
              pos={[0, 0.02, 0]}
            />
          )}
        </group>
      ))}
    </group>
  )
}

function InteriorLights({
  m,
  showFloor2,
  lighting,
}: {
  m: HouseLayoutMetrics
  showFloor2: boolean
  lighting: HouseLightingConfig
}) {
  const f1CeilY = BASE_Y + WALL1_H - 0.04
  const f2CeilY = FLOOR2_Y + WALL2_H - 0.04
  const leftCx = (-m.halfW + m.leftRoomX) / 2
  const rightCx = (m.rightRoomX + m.halfW) / 2
  const midCx = (m.leftRoomX + m.rightRoomX) / 2
  const bathZ = (m.zBathFront + m.zBathBack) / 2

  const spots1: Array<{ pos: [number, number]; zone: LightZoneId }> = [
    { pos: [rightCx - 0.25, (m.zBathFront + m.halfD) / 2], zone: 'f1_living' },
    { pos: [midCx - 0.35, (m.zBackTerraceFront + m.zBathBack) / 2], zone: 'f1_kitchen' },
    { pos: [leftCx, (m.zBed1Back + m.halfD) / 2], zone: 'f1_bed1' },
    { pos: [rightCx, (-m.halfD + m.zBathBack) / 2], zone: 'f1_bed2' },
    { pos: [rightCx, bathZ], zone: 'f1_bath1' },
  ]
  const spots2: Array<{ pos: [number, number]; zone: LightZoneId }> = [
    { pos: [rightCx - 0.25, (m.zBathFront + m.halfD) / 2], zone: 'f2_lounge' },
    { pos: [midCx - 0.2, (m.zBackTerraceFront + m.stair.topZ) / 2], zone: 'f2_lounge' },
    { pos: [leftCx, (m.zBed1Back + m.halfD) / 2], zone: 'f2_master' },
    { pos: [rightCx, (-m.halfD + m.zBathBack) / 2], zone: 'f2_bed3' },
    { pos: [rightCx, bathZ], zone: 'f2_bath2' },
  ]

  const renderSpot = (key: string, x: number, y: number, z: number, floorY: number, zone: LightZoneId) => {
    const lit = lighting.activeZones[zone]
    const lensEmissive = lit ? (2.0 + lighting.nightFactor * 1.8) * lighting.lampBrightness : 0
    const poolOpacity = (0.04 + lighting.nightFactor * 0.2) * lighting.lampBrightness
    return (
      <group key={key} position={[x, y, z]}>
        {/* Recessed trim ring */}
        <mesh>
          <cylinderGeometry args={[0.135, 0.135, 0.018, 18]} />
          <meshStandardMaterial color="#27272a" roughness={0.45} metalness={0.4} />
        </mesh>
        {/* Diffuser lens (matte grey when OFF, glowing kelvin color when ON) */}
        <mesh position={[0, -0.008, 0]}>
          <cylinderGeometry args={[0.105, 0.105, 0.016, 18]} />
          <meshStandardMaterial
            color={lit ? lighting.lampColor : '#d4d4d8'}
            emissive={lighting.lampEmissive}
            emissiveIntensity={lensEmissive}
          />
        </mesh>
        {lit && (
          <>
            {/* Volumetric soft-edge downward light cone */}
            <SoftLightBeam
              color={lighting.lampColor}
              opacity={(0.06 + lighting.nightFactor * 0.18) * lighting.lampBrightness}
              topR={0.1}
              bottomR={0.95}
              height={1.38}
              pos={[0, -0.7, 0]}
            />
            {/* Soft additive floor light pool */}
            <SoftLightPool
              color={lighting.lampColor}
              opacity={poolOpacity}
              radius={1.55}
              pos={[0, floorY - y + 0.016, 0]}
            />
          </>
        )}
      </group>
    )
  }

  return (
    <group>
      {spots1.map((s, idx) => renderSpot(`l1-${idx}`, s.pos[0], f1CeilY, s.pos[1], FLOOR1_Y, s.zone))}
      {showFloor2 &&
        spots2.map((s, idx) => renderSpot(`l2-${idx}`, s.pos[0], f2CeilY, s.pos[1], FLOOR2_Y, s.zone))}
    </group>
  )
}

/** Always-mounted 3-light rig so toggling lamps never triggers WebGL shader recompilation. */
function HouseLightRig({
  m,
  showFloor2,
  lighting,
}: {
  m: HouseLayoutMetrics
  showFloor2: boolean
  lighting: HouseLightingConfig
}) {
  const leftCx = (-m.halfW + m.leftRoomX) / 2
  const rightCx = (m.rightRoomX + m.halfW) / 2
  const midCx = (m.leftRoomX + m.rightRoomX) / 2
  const bathZ = (m.zBathFront + m.zBathBack) / 2

  const f1Zones: Array<{ id: LightZoneId; x: number; z: number }> = [
    { id: 'f1_living', x: rightCx - 0.25, z: (m.zBathFront + m.halfD) / 2 },
    { id: 'f1_kitchen', x: midCx - 0.35, z: (m.zBackTerraceFront + m.zBathBack) / 2 },
    { id: 'f1_bed1', x: leftCx, z: (m.zBed1Back + m.halfD) / 2 },
    { id: 'f1_bed2', x: rightCx, z: (-m.halfD + m.zBathBack) / 2 },
    { id: 'f1_bath1', x: rightCx, z: bathZ },
  ]
  const f2Zones: Array<{ id: LightZoneId; x: number; z: number }> = [
    { id: 'f2_lounge', x: rightCx - 0.25, z: (m.zBathFront + m.halfD) / 2 },
    { id: 'f2_master', x: leftCx, z: (m.zBed1Back + m.halfD) / 2 },
    { id: 'f2_bed3', x: rightCx, z: (-m.halfD + m.zBathBack) / 2 },
    { id: 'f2_bath2', x: rightCx, z: bathZ },
  ]

  let f1Count = 0
  let f1X = 0
  let f1Z = 0
  for (const z of f1Zones) {
    if (lighting.activeZones[z.id]) {
      f1Count += 1
      f1X += z.x
      f1Z += z.z
    }
  }
  const f1Pos: [number, number, number] = f1Count > 0 ? [f1X / f1Count, BASE_Y + WALL1_H - 0.45, f1Z / f1Count] : [0, BASE_Y + WALL1_H - 0.45, 0]
  const f1Int = f1Count > 0 ? (3.2 + f1Count * 2.2 + lighting.nightFactor * 4.5) * lighting.lampBrightness : 0

  let f2Count = 0
  let f2X = 0
  let f2Z = 0
  if (showFloor2) {
    for (const z of f2Zones) {
      if (lighting.activeZones[z.id]) {
        f2Count += 1
        f2X += z.x
        f2Z += z.z
      }
    }
  }
  const f2Pos: [number, number, number] = f2Count > 0 ? [f2X / f2Count, FLOOR2_Y + WALL2_H - 0.45, f2Z / f2Count] : [0, FLOOR2_Y + WALL2_H - 0.45, 0]
  const f2Int = f2Count > 0 ? (3.2 + f2Count * 2.2 + lighting.nightFactor * 4.5) * lighting.lampBrightness : 0

  const extInt = lighting.activeZones.exterior
    ? (4.2 + lighting.nightFactor * 5.2) * lighting.lampBrightness
    : 0

  return (
    <group name="house-light-rig">
      <pointLight
        color={lighting.lampColor}
        intensity={f1Int}
        distance={11}
        decay={2}
        position={f1Pos}
      />
      <pointLight
        color={lighting.lampColor}
        intensity={f2Int}
        distance={11}
        decay={2}
        position={f2Pos}
      />
      <pointLight
        color={lighting.lampColor}
        intensity={extInt}
        distance={10}
        decay={2}
        position={[m.porch.x, BASE_Y + 2.4, m.halfD + m.porch.d * 0.65]}
      />
    </group>
  )
}

export function House({
  W,
  D,
  stories,
  cfg,
  visible,
  viewLayer,
  sunset = false,
  lighting,
  mainDoorOpen = false,
  backTerraceDoorOpen = false,
  balconyDoorOpen = false,
  backBalconyDoorOpen = false,
  showPlumbing = false,
  plumbingFilter = 'all',
  showElectrical = false,
  electricalFilter = 'all',
  plumbingXRay = true,
  plumbingArrows = true,
  showWind = false,
  windResult = null,
  windSpeedMs = 3.0,
  windXRay = true,
  rainState,
  rainAnalytics = null,
  windAngleDeg = 0,
  inspectEnabled = false,
  mepOnlyInspect = false,
  selectedElement = null,
  hoveredElement = null,
  onHoverElement,
  onUnhoverElement,
  onSelectElement,
}: {
  W: number
  D: number
  stories: 1 | 2
  cfg: HouseConfig
  visible: (id: StageId) => boolean
  viewLayer: ViewLayer
  sunset?: boolean
  lighting?: HouseLightingConfig
  mainDoorOpen?: boolean
  backTerraceDoorOpen?: boolean
  balconyDoorOpen?: boolean
  backBalconyDoorOpen?: boolean
  fpsActive?: boolean
  showPlumbing?: boolean
  plumbingFilter?: PlumbingFilter
  showElectrical?: boolean
  electricalFilter?: ElectricalFilter
  plumbingXRay?: boolean
  plumbingArrows?: boolean
  showWind?: boolean
  windResult?: WindSimulationResult | null
  windSpeedMs?: number
  windXRay?: boolean
  rainState?: RainControlState
  rainAnalytics?: RainAnalyticsResult | null
  windAngleDeg?: number
  inspectEnabled?: boolean
  mepOnlyInspect?: boolean
  selectedElement?: InspectableElementId | null
  hoveredElement?: InspectableElementId | null
  onHoverElement?: (id: InspectableElementId) => void
  onUnhoverElement?: (id: InspectableElementId) => void
  onSelectElement?: (id: InspectableElementId) => void
}) {
  const m = useMemo(() => getHouseLayoutMetrics(W, D, stories), [W, D, stories])
  const effLighting = useMemo(
    () => lighting ?? createFallbackHouseLighting(sunset),
    [lighting, sunset],
  )
  const isTwoStory = stories === 2
  const hasWalls = visible('dinding')
  const hasStruct = visible('struktur')
  const hasFinishing = visible('finishing')
  const isFinishedLook = hasFinishing || (hasWalls && visible('atap'))
  const showUpperFloor = isTwoStory && viewLayer !== 'floor1'
  const showRoof = viewLayer === 'full'
  const activeTopY = isTwoStory && showUpperFloor ? FLOOR2_Y + WALL2_H : BASE_Y + WALL1_H
  const isXray = ((showPlumbing || showElectrical) && plumbingXRay) || (showWind && windXRay)

  const inspectorValue = useMemo(
    () => ({
      enabled: inspectEnabled,
      mepOnly: mepOnlyInspect,
      selectedId: selectedElement,
      hoveredId: hoveredElement,
      onHover: (id: InspectableElementId) => onHoverElement?.(id),
      onUnhover: (id: InspectableElementId) => onUnhoverElement?.(id),
      onSelect: (id: InspectableElementId) => onSelectElement?.(id),
    }),
    [inspectEnabled, mepOnlyInspect, selectedElement, hoveredElement, onHoverElement, onUnhoverElement, onSelectElement],
  )

  return (
    <InspectorContext.Provider value={inspectorValue}>
      <group>
        <XRayContext.Provider value={isXray}>
          <InspectableGroup id="tanah">
            <SiteEnvironment m={m} earthStage={visible('tanah')} landscaped={isFinishedLook} />
          </InspectableGroup>
          {visible('persiapan') && !isFinishedLook && (
            <InspectableGroup id="persiapan">
              <Preparation W={W} D={D} />
            </InspectableGroup>
          )}
          {visible('pondasi') && (
            <InspectableGroup id="pondasi">
              <Foundation W={W} D={D} />
            </InspectableGroup>
          )}
          {hasStruct && (
            <InspectableGroup id="struktur">
              <Structure
                W={W}
                D={D}
                m={m}
                topY={activeTopY}
                isTwoStory={isTwoStory && showUpperFloor}
                concreteColor={cfg.concreteColor}
              />
            </InspectableGroup>
          )}

          <GroundFloorInterior
            W={W}
            D={D}
            baseY={BASE_Y}
            wallH={WALL1_H}
            tiled={visible('lantai')}
            slab={hasStruct || visible('pondasi')}
            hasWalls={hasWalls}
            floorColor={cfg.floorColor}
            floorTile={cfg.floorTile}
            isTwoStory={isTwoStory}
            floor2Rise={FLOOR2_Y - FLOOR1_Y}
          />

          {hasWalls && (
            <InspectableGroup id="dinding">
              <GroundWalls
                W={W}
                D={D}
                m={m}
                cfg={cfg}
                finished={hasFinishing}
                lighting={effLighting}
                isTwoStory={isTwoStory}
                showUpperFloor={showUpperFloor}
                mainDoorOpen={mainDoorOpen}
                backTerraceDoorOpen={backTerraceDoorOpen}
              />
            </InspectableGroup>
          )}

          {showUpperFloor && (
            <>
              {(hasStruct || hasWalls) && (
                <UpperFloorInterior
                  W={W}
                  D={D}
                  slabY={SLAB2_Y}
                  slabH={SLAB2_H}
                  wallH={WALL2_H}
                  tiled={visible('lantai')}
                  hasWalls={hasWalls}
                  floorColor={cfg.floorColor}
                  floorTile={cfg.floorTile}
                />
              )}
              {hasWalls && (
                <InspectableGroup id="dinding">
                  <UpperStoryWalls
                    W={W}
                    D={D}
                    m={m}
                    cfg={cfg}
                    finished={hasFinishing}
                    lighting={effLighting}
                    balconyDoorOpen={balconyDoorOpen}
                    backBalconyDoorOpen={backBalconyDoorOpen}
                  />
                </InspectableGroup>
              )}
            </>
          )}

          {hasWalls && (
            <InteriorLights m={m} showFloor2={showUpperFloor} lighting={effLighting} />
          )}

          <HouseLightRig m={m} showFloor2={showUpperFloor} lighting={effLighting} />

          {isFinishedLook && <ExteriorGardenLights m={m} lighting={effLighting} />}

          {visible('plafon') && showRoof && (
            <InspectableGroup id="plafon">
              <Ceiling W={W} D={D} topY={activeTopY} />
            </InspectableGroup>
          )}
          {visible('atap') && (
            <InspectableGroup id="atap">
              {!hasWalls &&
                !hasStruct &&
                (
                  [
                    [1, 1],
                    [-1, 1],
                    [1, -1],
                    [-1, -1],
                  ] as Array<[number, number]>
                ).map(([sx, sz], i) => (
                  <Box
                    key={i}
                    size={[0.2, activeTopY + 0.14, 0.2]}
                    pos={[(sx * W) / 2, (activeTopY + 0.14) / 2, (sz * D) / 2]}
                    color="#8a5d2b"
                  />
                ))}
              <Roof W={W} D={D} topY={activeTopY} cfg={cfg} visible={showRoof} />
            </InspectableGroup>
          )}
        </XRayContext.Provider>

        {showPlumbing && (
          <InspectableGroup id="plumbing">
            <PlumbingSystem3D
              W={W}
              D={D}
              stories={stories}
              filter={plumbingFilter}
              showArrows={plumbingArrows}
            />
          </InspectableGroup>
        )}

        {showElectrical && (
          <InspectableGroup id="elektrikal">
            <ElectricalSystem3D
              W={W}
              D={D}
              stories={stories}
              filter={electricalFilter}
              showArrows={plumbingArrows}
            />
          </InspectableGroup>
        )}

        {showWind && windResult && (
          <WindFlow3D
            W={W}
            D={D}
            stories={stories}
            result={windResult}
            speedMs={windSpeedMs}
            nightFactor={effLighting.nightFactor}
            xrayMode={windXRay}
          />
        )}

        {rainState?.enabled && rainAnalytics && (
          <RainSimulation3D
            W={W}
            D={D}
            stories={stories}
            showUpperFloor={showUpperFloor}
            showRoof={showRoof && visible('atap')}
            hasPorch={hasWalls && hasFinishing}
            nightFactor={effLighting.nightFactor}
            rainState={rainState}
            windAngleDeg={windAngleDeg}
            analytics={rainAnalytics}
          />
        )}
      </group>
    </InspectorContext.Provider>
  )
}
