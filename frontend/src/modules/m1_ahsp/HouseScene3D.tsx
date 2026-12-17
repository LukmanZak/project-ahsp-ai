import { useMemo } from 'react'
import * as THREE from 'three'
import type { PreviewRow } from './Preview3DModal'
import { Box, InstancedGrid } from './Model3D'
import { GroundFloorInterior, UpperFloorInterior } from './HouseInterior'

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
  roofColor: string
  roofFrameOnly: boolean
  floorColor: string
  floorTile: [number, number] | null
  stageCounts: Record<StageId, number>
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export function buildConfig(rows: PreviewRow[]): HouseConfig {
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

    if ((st === 'lantai' || st === 'plafon') && r.item.unit.toLowerCase() === 'm2' && !n.includes('plint') && !n.includes('paving')) {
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

export function getFootprint(floorArea: number, stories: 1 | 2): { W: number; D: number } {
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
      <Box size={[0.88, h - 0.08, depth * 0.65]} pos={[-0.17, (h - 0.08) / 2 + 0.01, 0]} color="#2563eb" rough={0.48} />
      {[0.55, 1.05, 1.55].map((gy) => (
        <Box key={gy} size={[0.78, 0.018, depth * 0.72]} pos={[-0.17, gy, 0.005]} color="#1d4ed8" rough={0.55} />
      ))}
      <mesh position={[0.16, 1.08, depth * 0.42]} castShadow>
        <boxGeometry args={[0.028, 0.42, 0.04]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.8} roughness={0.22} />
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
      <Box
        size={[porchW, BASE_Y - 0.04, porchD]}
        pos={[porchX, (BASE_Y - 0.04) / 2, frontZ + porchD / 2]}
        color={finished ? '#d9b991' : '#b8b4ac'}
        rough={0.72}
      />
      <Box
        size={[1.65, BASE_Y * 0.48, 0.38]}
        pos={[porchX - porchW * 0.12, BASE_Y * 0.24, frontZ + porchD + 0.18]}
        color="#d9b991"
        rough={0.75}
      />

      {finished && (
        <>
          {(!isTwoStory || showUpperFloor) && (
            <>
              <Box
                size={[porchW + 0.35, 0.18, porchD + 0.35]}
                pos={[porchX, canopyY, frontZ + porchD / 2 + 0.1]}
                color="#27272a"
                rough={0.55}
              />
              <mesh position={[porchX, canopyY - 0.095, frontZ + porchD / 2]}>
                <cylinderGeometry args={[0.1, 0.1, 0.02, 16]} />
                <meshStandardMaterial color="#fef3c7" emissive="#fbbf24" emissiveIntensity={sunset ? 2.5 : 0.2} />
              </mesh>
            </>
          )}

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

          {Array.from({ length: 6 }, (_, i) => (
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

          {isTwoStory && showUpperFloor && (
            <group position={[porchX, FLOOR2_Y, frontZ + porchD / 2 + 0.1]}>
              <Box size={[porchW + 0.28, 0.045, 0.05]} pos={[0, 0.96, (porchD + 0.24) / 2]} color="#1e293b" rough={0.35} />
              <mesh position={[0, 0.48, (porchD + 0.24) / 2]}>
                <boxGeometry args={[porchW + 0.24, 0.9, 0.025]} />
                <meshStandardMaterial color="#bae6fd" transparent opacity={0.42} roughness={0.1} metalness={0.2} />
              </mesh>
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
      <Box size={[padW + 0.35, 0.32, padD + 0.35]} pos={[0, -0.18, 0.45]} color="#e5e7eb" rough={0.6} />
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

      {finished && (
        <>
          <Box size={[W + 0.24, SLAB2_H + 0.02, 0.06]} pos={[0, SLAB2_Y + SLAB2_H / 2, D / 2 + 0.1]} color="#334155" rough={0.55} />
          <Box size={[W + 0.24, SLAB2_H + 0.02, 0.06]} pos={[0, SLAB2_Y + SLAB2_H / 2, -D / 2 - 0.1]} color="#334155" rough={0.55} />
          <Box size={[0.06, SLAB2_H + 0.02, D + 0.24]} pos={[W / 2 + 0.1, SLAB2_Y + SLAB2_H / 2, 0]} color="#334155" rough={0.55} />
          <Box size={[0.06, SLAB2_H + 0.02, D + 0.24]} pos={[-W / 2 - 0.1, SLAB2_Y + SLAB2_H / 2, 0]} color="#334155" rough={0.55} />

          {Array.from({ length: 7 }, (_, i) => (
            <Box
              key={i}
              size={[0.055, WALL2_H - 0.2, 0.06]}
              pos={[-W / 2 + 0.24 + i * 0.12, FLOOR2_Y + WALL2_H / 2, D / 2 + WALL_T / 2 + 0.03]}
              color="#b47441"
              rough={0.55}
            />
          ))}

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

      <SlidingBalconyDoor pos={[W * 0.14, FLOOR2_Y, D / 2]} sunset={sunset} />
      <ModernWindow pos={[-W * 0.22, FLOOR2_Y + 1.45, D / 2]} width={1.55} height={1.15} sunset={sunset} />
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

export function House({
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
