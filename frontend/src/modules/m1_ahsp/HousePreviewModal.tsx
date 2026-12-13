import { useEffect, useMemo, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, Grid, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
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
import { Box, InstancedGrid } from './Model3D'
import { GroundFloorInterior, UpperFloorInterior } from './HouseInterior'

/* ---------------- stage detection from RAB ---------------- */

type StageId =
  | 'persiapan'
  | 'tanah'
  | 'pondasi'
  | 'struktur'
  | 'dinding'
  | 'finishing'
  | 'lantai'
  | 'plafon'
  | 'atap'

type CameraPreset = 'iso' | 'front' | 'top'
type MoodMode = 'day' | 'sunset'
type ViewLayer = 'full' | 'floor2' | 'floor1'

const STAGES: Array<{ id: StageId; label: string; hint: string }> = [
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

function classify(nameRaw: string): StageId | null {
  const n = nameRaw.toLowerCase()
  const has = (...k: string[]) => k.some((x) => n.includes(x))
  if (has('pengecatan')) return has('plafon') ? 'plafon' : 'finishing'
  if (has('plesteran', 'acian')) return 'finishing'
  if (has('plafon')) return 'plafon'
  if (has('keramik', 'granit', 'homogenous', 'screed', 'plint')) return 'lantai'
  if (has('atap', 'genteng', 'bubungan')) return 'atap'
  if (has('pondasi', 'batu kosong', 'aanstamping', 'lantai kerja', 'k-100')) return 'pondasi'
  if (has('bekisting', 'pembesian', 'kolom', 'ring balok', 'sloof', 'beton')) return 'struktur'
  if (has('dinding', 'bata', 'batako')) return 'dinding'
  if (has('urug', 'galian', 'pemadatan', 'pembersihan', 'pembuangan')) return 'tanah'
  if (has('pagar', 'bouwplank', 'direksi', 'kantor sementara')) return 'persiapan'
  return null
}

interface HouseConfig {
  defaultStories: 1 | 2
  floorArea: number
  wallColor: string
  exteriorColor: string | null
  interiorColor: string | null
  roofColor: string
  roofFrameOnly: boolean
  floorColor: string
  floorTile: [number, number] | null
  stageCounts: Record<StageId, number>
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

function buildConfig(rows: PreviewRow[]): HouseConfig {
  const counts = Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Record<StageId, number>
  let floorArea = 0
  let concreteVol = 0
  let hasSlabFormwork = false
  let wallColor = '#c2603d'
  let exteriorColor: string | null = null
  let interiorColor: string | null = null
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

    if ((st === 'lantai' || st === 'plafon') && r.item.unit.toLowerCase() === 'm2' && !n.includes('plint')) {
      floorArea = Math.max(floorArea, r.volume)
    }
    if (n.includes('bekisting') && (n.includes('balok') || n.includes('pelat'))) {
      hasSlabFormwork = true
    }
    if (n.includes('beton') && r.item.unit.toLowerCase() === 'm3') {
      concreteVol += r.volume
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
    roofColor,
    roofFrameOnly: hasRoof && !hasCover,
    floorColor,
    floorTile,
    stageCounts: counts,
  }
}

function getFootprint(floorArea: number, stories: 1 | 2): { W: number; D: number } {
  const perFloor = stories === 2 && floorArea > 0 ? floorArea / 2 : floorArea
  if (perFloor <= 0) {
    return stories === 2 ? { W: 7.6, D: 6.0 } : { W: 7.4, D: 6.0 }
  }
  const minW = stories === 2 ? 5.4 : 4.6
  const minD = stories === 2 ? 4.6 : 4.0
  const W = clamp(Math.sqrt(perFloor * 1.28), minW, 11.2)
  const D = clamp(perFloor / W, minD, 8.8)
  return { W, D }
}

/* ---------------- architectural constants ---------------- */

const WALL_T = 0.15
const BASE_Y = 0.44
const WALL1_H = 2.85
const SLAB2_Y = BASE_Y + WALL1_H // 3.29
const SLAB2_H = 0.18
const FLOOR2_Y = SLAB2_Y + SLAB2_H // 3.47
const WALL2_H = 2.75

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

function ModernWindow({
  pos,
  rotY = 0,
  width = 1.45,
  height = 1.25,
  sunset = false,
}: {
  pos: [number, number, number]
  rotY?: number
  width?: number
  height?: number
  sunset?: boolean
}) {
  const frame = '#27272a'
  const fT = 0.06
  const depth = WALL_T + 0.07
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <Box size={[width, fT, depth]} pos={[0, height / 2 - fT / 2, 0]} color={frame} rough={0.4} />
      <Box size={[width, fT, depth]} pos={[0, -height / 2 + fT / 2, 0]} color={frame} rough={0.4} />
      <Box size={[fT, height, depth]} pos={[-width / 2 + fT / 2, 0, 0]} color={frame} rough={0.4} />
      <Box size={[fT, height, depth]} pos={[width / 2 - fT / 2, 0, 0]} color={frame} rough={0.4} />
      <Box size={[0.045, height - fT * 2, depth * 0.78]} pos={[0, 0, 0]} color={frame} rough={0.4} />
      <Box size={[width + 0.14, 0.05, depth + 0.08]} pos={[0, -height / 2 - 0.02, 0.02]} color="#d6d3d1" rough={0.7} />
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[width - fT * 1.6, height - fT * 1.6, depth * 0.35]} />
        <meshStandardMaterial
          color={sunset ? '#fef08a' : '#8ec5e8'}
          emissive={sunset ? '#f59e0b' : '#1e3a5f'}
          emissiveIntensity={sunset ? 1.15 : 0.08}
          metalness={sunset ? 0.15 : 0.35}
          roughness={0.12}
        />
      </mesh>
    </group>
  )
}

function SlidingBalconyDoor({ pos, sunset }: { pos: [number, number, number]; sunset: boolean }) {
  const frame = '#27272a'
  const w = 1.95
  const h = 2.15
  const depth = WALL_T + 0.07
  return (
    <group position={pos}>
      <Box size={[w, 0.07, depth]} pos={[0, h - 0.035, 0]} color={frame} rough={0.4} />
      <Box size={[w, 0.05, depth]} pos={[0, 0.025, 0]} color={frame} rough={0.4} />
      <Box size={[0.07, h, depth]} pos={[-w / 2 + 0.035, h / 2, 0]} color={frame} rough={0.4} />
      <Box size={[0.07, h, depth]} pos={[w / 2 - 0.035, h / 2, 0]} color={frame} rough={0.4} />
      <Box size={[0.055, h - 0.1, depth * 0.85]} pos={[0, h / 2, 0]} color={frame} rough={0.4} />
      <mesh position={[0, h / 2, 0]}>
        <boxGeometry args={[w - 0.14, h - 0.12, depth * 0.32]} />
        <meshStandardMaterial
          color={sunset ? '#fef08a' : '#93c5fd'}
          emissive={sunset ? '#f59e0b' : '#1e3a5f'}
          emissiveIntensity={sunset ? 1.15 : 0.1}
          metalness={sunset ? 0.15 : 0.35}
          roughness={0.1}
        />
      </mesh>
    </group>
  )
}

function MainDoor({ pos, sunset }: { pos: [number, number, number]; sunset: boolean }) {
  const frame = '#27272a'
  const h = 2.2
  const w = 1.38
  const depth = WALL_T + 0.08
  return (
    <group position={pos}>
      <Box size={[w, 0.07, depth]} pos={[0, h - 0.035, 0]} color={frame} rough={0.4} />
      <Box size={[0.07, h, depth]} pos={[-w / 2 + 0.035, h / 2, 0]} color={frame} rough={0.4} />
      <Box size={[0.07, h, depth]} pos={[w / 2 - 0.035, h / 2, 0]} color={frame} rough={0.4} />
      <Box size={[0.05, h - 0.07, depth * 0.8]} pos={[0.3, h / 2, 0]} color={frame} rough={0.4} />
      <Box size={[0.88, h - 0.08, depth * 0.65]} pos={[-0.17, (h - 0.08) / 2 + 0.01, 0]} color="#8b5a34" rough={0.55} />
      {[0.55, 1.05, 1.55].map((gy) => (
        <Box key={gy} size={[0.78, 0.018, depth * 0.72]} pos={[-0.17, gy, 0.005]} color="#694122" rough={0.6} />
      ))}
      <mesh position={[0.16, 1.08, depth * 0.42]} castShadow>
        <boxGeometry args={[0.028, 0.42, 0.04]} />
        <meshStandardMaterial color="#d97706" metalness={0.75} roughness={0.25} />
      </mesh>
      <mesh position={[0.48, h / 2, 0]}>
        <boxGeometry args={[0.3, h - 0.14, depth * 0.35]} />
        <meshStandardMaterial
          color={sunset ? '#fef08a' : '#93c5fd'}
          emissive={sunset ? '#f59e0b' : '#1e3a5f'}
          emissiveIntensity={sunset ? 1.1 : 0.1}
          metalness={0.25}
          roughness={0.12}
        />
      </mesh>
      <group position={[-w / 2 - 0.22, 1.82, depth * 0.52]}>
        <Box size={[0.09, 0.24, 0.09]} pos={[0, 0, 0]} color="#27272a" rough={0.35} />
        <mesh position={[0, 0.125, 0]}>
          <boxGeometry args={[0.07, 0.02, 0.07]} />
          <meshStandardMaterial color="#fef3c7" emissive="#fbbf24" emissiveIntensity={sunset ? 2.2 : 0.3} />
        </mesh>
        <mesh position={[0, -0.125, 0]}>
          <boxGeometry args={[0.07, 0.02, 0.07]} />
          <meshStandardMaterial color="#fef3c7" emissive="#fbbf24" emissiveIntensity={sunset ? 2.2 : 0.3} />
        </mesh>
        {sunset && <pointLight color="#fbbf24" intensity={2.4} distance={5.5} decay={2} position={[0, 0, 0.25]} />}
      </group>
    </group>
  )
}

/** Modern Tropical Porch (plus 2nd-floor balcony terrace & tempered glass railing when stories === 2) */
function TropicalPorch({
  W,
  D,
  finished,
  sunset,
  isTwoStory,
  showUpperFloor,
}: {
  W: number
  D: number
  finished: boolean
  sunset: boolean
  isTwoStory: boolean
  showUpperFloor: boolean
}) {
  const porchW = Math.min(W * 0.62, 4.6)
  const porchD = 1.55
  const porchX = W * 0.14
  const frontZ = D / 2
  const canopyY = isTwoStory ? SLAB2_Y + SLAB2_H / 2 : BASE_Y + WALL1_H - 0.14

  return (
    <group>
      {/* Raised ground-floor porch deck */}
      <Box
        size={[porchW, BASE_Y - 0.04, porchD]}
        pos={[porchX, (BASE_Y - 0.04) / 2, frontZ + porchD / 2]}
        color={finished ? '#d6d3cd' : '#b8b4ac'}
        rough={0.75}
      />
      <Box
        size={[1.65, BASE_Y * 0.48, 0.38]}
        pos={[porchX - porchW * 0.12, BASE_Y * 0.24, frontZ + porchD + 0.18]}
        color="#d6d3cd"
        rough={0.75}
      />

      {finished && (
        <>
          {/* Porch canopy (or 2nd floor balcony deck when 2 stories & upper floor shown) */}
          {(!isTwoStory || showUpperFloor) && (
            <>
              <Box
                size={[porchW + 0.35, 0.18, porchD + 0.35]}
                pos={[porchX, canopyY, frontZ + porchD / 2 + 0.1]}
                color="#334155"
                rough={0.55}
              />
              <mesh position={[porchX, canopyY - 0.095, frontZ + porchD / 2]}>
                <cylinderGeometry args={[0.1, 0.1, 0.02, 16]} />
                <meshStandardMaterial color="#fef3c7" emissive="#fbbf24" emissiveIntensity={sunset ? 2.5 : 0.2} />
              </mesh>
            </>
          )}

          {/* Natural dark andesite stone accent pillar */}
          <Box
            size={[0.36, WALL1_H - 0.16, 0.36]}
            pos={[porchX - porchW / 2 + 0.18, BASE_Y + (WALL1_H - 0.16) / 2, frontZ + porchD - 0.18]}
            color="#57534e"
            rough={0.92}
          />
          {[0.8, 1.35, 1.9, 2.45].map((yOff) => (
            <Box
              key={yOff}
              size={[0.38, 0.025, 0.38]}
              pos={[porchX - porchW / 2 + 0.18, BASE_Y + yOff, frontZ + porchD - 0.18]}
              color="#3f3b37"
              rough={0.9}
            />
          ))}

          {/* WPC Wood Vertical Slat Screen */}
          {Array.from({ length: 6 }, (_, i) => (
            <Box
              key={i}
              size={[0.045, WALL1_H - 0.18, 0.085]}
              pos={[
                porchX + porchW / 2 - 0.12 - i * 0.11,
                BASE_Y + (WALL1_H - 0.18) / 2,
                frontZ + porchD - 0.14,
              ]}
              color="#9a6035"
              rough={0.55}
            />
          ))}

          {/* 2nd-floor tempered glass balcony railing */}
          {isTwoStory && showUpperFloor && (
            <group position={[porchX, FLOOR2_Y, frontZ + porchD / 2 + 0.1]}>
              {/* Front handrail & glass */}
              <Box size={[porchW + 0.28, 0.045, 0.05]} pos={[0, 0.96, (porchD + 0.24) / 2]} color="#1e293b" rough={0.35} />
              <mesh position={[0, 0.48, (porchD + 0.24) / 2]}>
                <boxGeometry args={[porchW + 0.24, 0.9, 0.025]} />
                <meshStandardMaterial color="#bae6fd" transparent opacity={0.42} roughness={0.1} metalness={0.2} />
              </mesh>
              {/* Side railings */}
              {[-1, 1].map((side) => (
                <group key={side}>
                  <Box
                    size={[0.05, 0.045, porchD + 0.26]}
                    pos={[side * (porchW / 2 + 0.12), 0.96, 0]}
                    color="#1e293b"
                    rough={0.35}
                  />
                  <mesh position={[side * (porchW / 2 + 0.12), 0.48, 0]}>
                    <boxGeometry args={[0.025, 0.9, porchD + 0.22]} />
                    <meshStandardMaterial color="#bae6fd" transparent opacity={0.42} roughness={0.1} metalness={0.2} />
                  </mesh>
                  <Box
                    size={[0.055, 0.98, 0.055]}
                    pos={[side * (porchW / 2 + 0.12), 0.49, (porchD + 0.24) / 2]}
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
  W,
  D,
  earthStage,
  landscaped,
}: {
  W: number
  D: number
  earthStage: boolean
  landscaped: boolean
}) {
  const padW = W + 6.4
  const padD = D + 6.8
  const frontZ = D / 2

  return (
    <group>
      <Box size={[padW + 0.35, 0.32, padD + 0.35]} pos={[0, -0.18, 0.45]} color="#e2e8f0" rough={0.6} />
      <Box
        size={[padW, 0.08, padD]}
        pos={[0, -0.02, 0.45]}
        color={landscaped ? '#7fa662' : earthStage ? '#9a7a56' : '#8fb074'}
        rough={0.96}
      />
      {earthStage && !landscaped && (
        <Box size={[W + 1.2, 0.05, D + 1.2]} pos={[0, 0.03, 0]} color="#dcc58c" rough={1} />
      )}
      {landscaped && (
        <>
          <Box
            size={[Math.max(2.6, W * 0.38), 0.06, 3.1]}
            pos={[-W * 0.32, 0.03, frontZ + 1.75]}
            color="#cbd5e1"
            rough={0.85}
          />
          {[0, 1, 2].map((idx) => (
            <Box
              key={idx}
              size={[1.15, 0.05, 0.42]}
              pos={[W * 0.06, 0.03, frontZ + 2.25 + idx * 0.62]}
              color="#e7e5e4"
              rough={0.8}
            />
          ))}
          <Box
            size={[Math.max(1.8, W * 0.32), 0.28, 0.55]}
            pos={[W * 0.34, 0.14, frontZ + 2.05]}
            color="#57534e"
            rough={0.85}
          />
          <Shrub pos={[W * 0.26, 0.26, frontZ + 2.05]} scale={0.85} />
          <Shrub pos={[W * 0.41, 0.26, frontZ + 2.02]} scale={0.75} />
          <ArchTree pos={[W / 2 + 1.75, 0.02, frontZ + 1.45]} scale={1.08} />
          <ArchTree pos={[-W / 2 - 1.85, 0.02, -D / 2 + 0.6]} scale={0.95} />
          <Shrub pos={[-W / 2 - 1.3, 0.02, frontZ + 0.4]} scale={1.1} />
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

function GroundWalls({
  W,
  D,
  cfg,
  finished,
  sunset,
  isTwoStory,
  showUpperFloor,
}: {
  W: number
  D: number
  cfg: HouseConfig
  finished: boolean
  sunset: boolean
  isTwoStory: boolean
  showUpperFloor: boolean
}) {
  const outer = cfg.exteriorColor ?? '#f4f0e8'
  const sides: Array<{ pos: [number, number, number]; rot: number; len: number; inward: number }> = [
    { pos: [0, 0, D / 2], rot: 0, len: W + WALL_T, inward: -1 },
    { pos: [0, 0, -D / 2], rot: 0, len: W + WALL_T, inward: 1 },
    { pos: [W / 2, 0, 0], rot: Math.PI / 2, len: D, inward: -1 },
    { pos: [-W / 2, 0, 0], rot: Math.PI / 2, len: D, inward: 1 },
  ]

  return (
    <group>
      {sides.map((s, i) => (
        <group key={i} position={s.pos} rotation={[0, s.rot, 0]}>
          {finished ? (
            <Box
              size={[s.len, WALL1_H, WALL_T + 0.02]}
              pos={[0, BASE_Y + WALL1_H / 2, 0]}
              color={outer}
              rough={0.68}
            />
          ) : (
            <WallBricks len={s.len} baseY={BASE_Y} wallH={WALL1_H} color={cfg.wallColor} />
          )}
          {finished && cfg.interiorColor && (
            <Box
              size={[s.len - 0.24, WALL1_H - 0.06, 0.02]}
              pos={[0, BASE_Y + WALL1_H / 2, s.inward * (WALL_T / 2 + 0.018)]}
              color={cfg.interiorColor}
              rough={0.7}
            />
          )}
        </group>
      ))}

      {finished && (
        <>
          <Box size={[W + WALL_T + 0.06, 0.24, 0.03]} pos={[0, BASE_Y + 0.12, D / 2 + WALL_T / 2 + 0.015]} color="#64748b" rough={0.85} />
          <Box size={[W + WALL_T + 0.06, 0.24, 0.03]} pos={[0, BASE_Y + 0.12, -D / 2 - WALL_T / 2 - 0.015]} color="#64748b" rough={0.85} />
        </>
      )}

      <MainDoor pos={[W * 0.06, BASE_Y, D / 2]} sunset={sunset} />
      <ModernWindow pos={[-W * 0.3, BASE_Y + 1.52, D / 2]} width={1.45} height={1.35} sunset={sunset} />
      <ModernWindow pos={[W * 0.35, BASE_Y + 1.52, D / 2]} width={1.05} height={1.35} sunset={sunset} />
      <ModernWindow pos={[W * 0.24, BASE_Y + 1.52, -D / 2]} width={1.5} height={1.25} sunset={sunset} />
      <ModernWindow pos={[-W * 0.3, BASE_Y + 1.52, -D / 2]} width={1.1} height={1.25} sunset={sunset} />
      <ModernWindow pos={[W / 2, BASE_Y + 1.52, 0]} rotY={Math.PI / 2} width={1.45} height={1.2} sunset={sunset} />
      <ModernWindow pos={[-W / 2, BASE_Y + 1.52, 0]} rotY={Math.PI / 2} width={1.45} height={1.2} sunset={sunset} />

      <TropicalPorch
        W={W}
        D={D}
        finished={finished}
        sunset={sunset}
        isTwoStory={isTwoStory}
        showUpperFloor={showUpperFloor}
      />
    </group>
  )
}

/** 2nd-Story Walls, Horizontal Ribbon Window, Sliding Balcony Door & WPC Facade Louvers */
function UpperStoryWalls({
  W,
  D,
  cfg,
  finished,
  sunset,
}: {
  W: number
  D: number
  cfg: HouseConfig
  finished: boolean
  sunset: boolean
}) {
  const outer = cfg.exteriorColor ?? '#f4f0e8'
  const sides: Array<{ pos: [number, number, number]; rot: number; len: number; inward: number }> = [
    { pos: [0, 0, D / 2], rot: 0, len: W + WALL_T, inward: -1 },
    { pos: [0, 0, -D / 2], rot: 0, len: W + WALL_T, inward: 1 },
    { pos: [W / 2, 0, 0], rot: Math.PI / 2, len: D, inward: -1 },
    { pos: [-W / 2, 0, 0], rot: Math.PI / 2, len: D, inward: 1 },
  ]

  return (
    <group>
      {sides.map((s, i) => (
        <group key={i} position={s.pos} rotation={[0, s.rot, 0]}>
          {finished ? (
            <Box
              size={[s.len, WALL2_H, WALL_T + 0.02]}
              pos={[0, FLOOR2_Y + WALL2_H / 2, 0]}
              color={outer}
              rough={0.68}
            />
          ) : (
            <WallBricks len={s.len} baseY={FLOOR2_Y} wallH={WALL2_H} color={cfg.wallColor} />
          )}
          {finished && cfg.interiorColor && (
            <Box
              size={[s.len - 0.24, WALL2_H - 0.06, 0.02]}
              pos={[0, FLOOR2_Y + WALL2_H / 2, s.inward * (WALL_T / 2 + 0.018)]}
              color={cfg.interiorColor}
              rough={0.7}
            />
          )}
        </group>
      ))}

      {/* Crisp dark architectural concrete slab band between Floor 1 and Floor 2 */}
      {finished && (
        <>
          <Box size={[W + 0.24, SLAB2_H + 0.02, 0.06]} pos={[0, SLAB2_Y + SLAB2_H / 2, D / 2 + 0.1]} color="#334155" rough={0.55} />
          <Box size={[W + 0.24, SLAB2_H + 0.02, 0.06]} pos={[0, SLAB2_Y + SLAB2_H / 2, -D / 2 - 0.1]} color="#334155" rough={0.55} />
          <Box size={[0.06, SLAB2_H + 0.02, D + 0.24]} pos={[W / 2 + 0.1, SLAB2_Y + SLAB2_H / 2, 0]} color="#334155" rough={0.55} />
          <Box size={[0.06, SLAB2_H + 0.02, D + 0.24]} pos={[-W / 2 - 0.1, SLAB2_Y + SLAB2_H / 2, 0]} color="#334155" rough={0.55} />

          {/* Upper-left modern vertical WPC wood accent panel */}
          {Array.from({ length: 7 }, (_, i) => (
            <Box
              key={i}
              size={[0.055, WALL2_H - 0.2, 0.06]}
              pos={[-W / 2 + 0.24 + i * 0.12, FLOOR2_Y + WALL2_H / 2, D / 2 + WALL_T / 2 + 0.03]}
              color="#9a6035"
              rough={0.55}
            />
          ))}

          {/* Warm balcony sconce lamp */}
          <group position={[W * 0.42, FLOOR2_Y + 1.75, D / 2 + WALL_T / 2 + 0.05]}>
            <Box size={[0.09, 0.22, 0.08]} pos={[0, 0, 0]} color="#27272a" rough={0.35} />
            <mesh position={[0, 0.115, 0]}>
              <boxGeometry args={[0.07, 0.02, 0.06]} />
              <meshStandardMaterial color="#fef3c7" emissive="#fbbf24" emissiveIntensity={sunset ? 2.2 : 0.25} />
            </mesh>
            {sunset && <pointLight color="#fbbf24" intensity={2.0} distance={5} decay={2} position={[0, 0, 0.25]} />}
          </group>
        </>
      )}

      {/* Front-right sliding balcony door + Front-left wide ribbon window */}
      <SlidingBalconyDoor pos={[W * 0.14, FLOOR2_Y, D / 2]} sunset={sunset} />
      <ModernWindow pos={[-W * 0.22, FLOOR2_Y + 1.45, D / 2]} width={1.55} height={1.15} sunset={sunset} />
      {/* Rear & side upper windows */}
      <ModernWindow pos={[W * 0.24, FLOOR2_Y + 1.45, -D / 2]} width={1.5} height={1.2} sunset={sunset} />
      <ModernWindow pos={[-W * 0.3, FLOOR2_Y + 1.45, -D / 2]} width={1.1} height={1.2} sunset={sunset} />
      <ModernWindow pos={[W / 2, FLOOR2_Y + 1.45, 0]} rotY={Math.PI / 2} width={1.45} height={1.2} sunset={sunset} />
      <ModernWindow pos={[-W / 2, FLOOR2_Y + 1.45, 0]} rotY={Math.PI / 2} width={1.45} height={1.2} sunset={sunset} />
    </group>
  )
}

function Structure({ W, D, topY, isTwoStory }: { W: number; D: number; topY: number; isTwoStory: boolean }) {
  const xs = [-W / 2, 0, W / 2]
  const pts: Array<[number, number]> = []
  xs.forEach((x) => {
    pts.push([x, D / 2], [x, -D / 2])
  })
  pts.push([-W / 2, 0], [W / 2, 0])
  return (
    <group>
      {pts.map(([x, z], i) => (
        <Box key={i} size={[0.26, topY + 0.14, 0.26]} pos={[x, (topY + 0.14) / 2, z]} color="#b9bec7" />
      ))}
      <Box size={[W + 0.26, 0.2, 0.22]} pos={[0, BASE_Y, D / 2]} color="#a9aeb7" />
      <Box size={[W + 0.26, 0.2, 0.22]} pos={[0, BASE_Y, -D / 2]} color="#a9aeb7" />
      <Box size={[0.22, 0.2, D]} pos={[W / 2, BASE_Y, 0]} color="#a9aeb7" />
      <Box size={[0.22, 0.2, D]} pos={[-W / 2, BASE_Y, 0]} color="#a9aeb7" />

      {isTwoStory && (
        <>
          <Box size={[W + 0.26, 0.22, 0.24]} pos={[0, SLAB2_Y + 0.08, D / 2]} color="#a9aeb7" />
          <Box size={[W + 0.26, 0.22, 0.24]} pos={[0, SLAB2_Y + 0.08, -D / 2]} color="#a9aeb7" />
          <Box size={[0.24, 0.22, D]} pos={[W / 2, SLAB2_Y + 0.08, 0]} color="#a9aeb7" />
          <Box size={[0.24, 0.22, D]} pos={[-W / 2, SLAB2_Y + 0.08, 0]} color="#a9aeb7" />
        </>
      )}

      <Box size={[W + 0.26, 0.22, 0.24]} pos={[0, topY + 0.06, D / 2]} color="#b9bec7" />
      <Box size={[W + 0.26, 0.22, 0.24]} pos={[0, topY + 0.06, -D / 2]} color="#b9bec7" />
      <Box size={[0.24, 0.22, D]} pos={[W / 2, topY + 0.06, 0]} color="#b9bec7" />
      <Box size={[0.24, 0.22, D]} pos={[-W / 2, topY + 0.06, 0]} color="#b9bec7" />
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
          <mesh geometry={gable} position={[W / 2, baseY, 0]} castShadow receiveShadow>
            <meshStandardMaterial color={cfg.exteriorColor ?? cfg.wallColor} roughness={0.72} />
          </mesh>
          <mesh geometry={gable} position={[-W / 2, baseY, 0]} castShadow receiveShadow>
            <meshStandardMaterial color={cfg.exteriorColor ?? cfg.wallColor} roughness={0.72} />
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

function House({
  W,
  D,
  stories,
  cfg,
  visible,
  viewLayer,
  sunset,
}: {
  W: number
  D: number
  stories: 1 | 2
  cfg: HouseConfig
  visible: (id: StageId) => boolean
  viewLayer: ViewLayer
  sunset: boolean
}) {
  const isTwoStory = stories === 2
  const hasWalls = visible('dinding')
  const hasStruct = visible('struktur')
  const hasFinishing = visible('finishing')
  const isFinishedLook = hasFinishing || (hasWalls && visible('atap'))
  const showUpperFloor = isTwoStory && viewLayer !== 'floor1'
  const showRoof = viewLayer === 'full'
  const activeTopY = isTwoStory && showUpperFloor ? FLOOR2_Y + WALL2_H : BASE_Y + WALL1_H

  return (
    <group>
      <SiteEnvironment W={W} D={D} earthStage={visible('tanah')} landscaped={isFinishedLook} />
      {visible('persiapan') && !isFinishedLook && <Preparation W={W} D={D} />}
      {visible('pondasi') && <Foundation W={W} D={D} />}
      {hasStruct && <Structure W={W} D={D} topY={activeTopY} isTwoStory={isTwoStory && showUpperFloor} />}

      {/* Ground Floor Slab, Tiles & Rich Full-Furnished Interior */}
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
        floor2Rise={FLOOR2_Y - (BASE_Y + 0.06)}
      />

      {hasWalls && (
        <GroundWalls
          W={W}
          D={D}
          cfg={cfg}
          finished={hasFinishing}
          sunset={sunset}
          isTwoStory={isTwoStory}
          showUpperFloor={showUpperFloor}
        />
      )}

      {/* 2nd Floor Slab, Upper Interior, Balcony & Upper Walls */}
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
            <UpperStoryWalls W={W} D={D} cfg={cfg} finished={hasFinishing} sunset={sunset} />
          )}
        </>
      )}

      {/* Ceiling & Roof */}
      {visible('plafon') && showRoof && <Ceiling W={W} D={D} topY={activeTopY} />}
      {visible('atap') && (
        <>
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
        </>
      )}
    </group>
  )
}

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
