import { Box, InspectableGroup, InstancedGrid } from './Model3D'
import {
  getHouseLayoutMetrics,
  INTERIOR_DOOR_H,
  INTERIOR_DOOR_W,
  INTERIOR_WALL_T,
} from './houseLayout'

/* ---------------- reusable interior architectural walls & doors ---------------- */

function SolidPartitionX({
  x0,
  x1,
  z,
  fy,
  wallH,
  color = '#f1ede6',
}: {
  x0: number
  x1: number
  z: number
  fy: number
  wallH: number
  color?: string
}) {
  const len = x1 - x0
  if (len <= 0.05) return null
  return (
    <Box
      size={[len, wallH - 0.1, INTERIOR_WALL_T]}
      pos={[(x0 + x1) / 2, fy + (wallH - 0.1) / 2, z]}
      color={color}
      rough={0.75}
    />
  )
}

/** Vertical interior partition wall along Z with an open doorway + open wood door leaf */
function InteriorDoorWallZ({
  x,
  z0,
  z1,
  doorZ,
  fy,
  wallH,
  swingDir = -1,
  hingeSide = 'z0',
  color = '#f1ede6',
}: {
  x: number
  z0: number
  z1: number
  doorZ: number
  fy: number
  wallH: number
  swingDir?: -1 | 1
  hingeSide?: 'z0' | 'z1'
  color?: string
}) {
  const dw = INTERIOR_DOOR_W
  const dh = INTERIOR_DOOR_H
  const dMin = Math.max(z0 + 0.05, doorZ - dw / 2)
  const dMax = Math.min(z1 - 0.05, doorZ + dw / 2)
  const seg1Len = dMin - z0
  const seg2Len = z1 - dMax
  const lintelH = Math.max(0.1, wallH - 0.1 - dh)
  const leafZ = hingeSide === 'z0' ? dMin + 0.045 : dMax - 0.045

  return (
    <group>
      {seg1Len > 0.04 && (
        <Box
          size={[INTERIOR_WALL_T, wallH - 0.1, seg1Len]}
          pos={[x, fy + (wallH - 0.1) / 2, (z0 + dMin) / 2]}
          color={color}
          rough={0.75}
        />
      )}
      {seg2Len > 0.04 && (
        <Box
          size={[INTERIOR_WALL_T, wallH - 0.1, seg2Len]}
          pos={[x, fy + (wallH - 0.1) / 2, (dMax + z1) / 2]}
          color={color}
          rough={0.75}
        />
      )}
      {/* Door lintel above opening */}
      <Box
        size={[INTERIOR_WALL_T, lintelH, dMax - dMin]}
        pos={[x, fy + dh + lintelH / 2, (dMin + dMax) / 2]}
        color={color}
        rough={0.75}
      />

      {/* Timber door frame jambs + open wooden door leaf tucked flush against corner side */}
      <Box size={[INTERIOR_WALL_T + 0.02, dh, 0.045]} pos={[x, fy + dh / 2, dMin + 0.02]} color="#5c3a21" rough={0.5} />
      <Box size={[INTERIOR_WALL_T + 0.02, dh, 0.045]} pos={[x, fy + dh / 2, dMax - 0.02]} color="#5c3a21" rough={0.5} />
      <Box size={[INTERIOR_WALL_T + 0.02, 0.045, dw]} pos={[x, fy + dh - 0.02, (dMin + dMax) / 2]} color="#5c3a21" rough={0.5} />

      <group position={[x + swingDir * 0.41, fy + (dh - 0.06) / 2, leafZ]}>
        <Box size={[0.74, dh - 0.06, 0.036]} pos={[0, 0, 0]} color="#9a6035" rough={0.48} />
        <Box size={[0.04, 0.18, 0.055]} pos={[swingDir * 0.27, -0.04, 0]} color="#cbd5e1" rough={0.25} />
      </group>
    </group>
  )
}

/* ---------------- individual furniture sets ---------------- */

/** Meja Makan + 4 Kursi + Runner Oranye (sesuai R. MKN pada denah) */
export function DiningSet({ pos, rotY = Math.PI / 2 }: { pos: [number, number, number]; rotY?: number }) {
  const tableW = 1.24
  const tableD = 0.72
  const legH = 0.72
  const wood = '#8f5b34'
  const darkWood = '#5c3a21'
  const legCol = '#334155'
  const seatCol = '#e2e8f0'

  const legOffsets: Array<[number, number]> = [
    [-tableW / 2 + 0.08, -tableD / 2 + 0.08],
    [tableW / 2 - 0.08, -tableD / 2 + 0.08],
    [-tableW / 2 + 0.08, tableD / 2 - 0.08],
    [tableW / 2 - 0.08, tableD / 2 - 0.08],
  ]

  const chairCoords: Array<{ x: number; z: number; rotY: number }> = [
    { x: -0.32, z: -tableD / 2 - 0.2, rotY: 0 },
    { x: 0.32, z: -tableD / 2 - 0.2, rotY: 0 },
    { x: -0.32, z: tableD / 2 + 0.2, rotY: Math.PI },
    { x: 0.32, z: tableD / 2 + 0.2, rotY: Math.PI },
  ]

  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <Box size={[tableW, 0.055, tableD]} pos={[0, legH + 0.025, 0]} color="#c2603d" rough={0.45} />
      {legOffsets.map(([lx, lz], i) => (
        <Box key={i} size={[0.05, legH, 0.05]} pos={[lx, legH / 2, lz]} color={legCol} rough={0.5} />
      ))}
      <Box size={[tableW * 0.76, 0.01, 0.22]} pos={[0, legH + 0.058, 0]} color="#f8fafc" rough={0.85} />
      <mesh position={[0, legH + 0.095, 0]} castShadow>
        <cylinderGeometry args={[0.075, 0.05, 0.07, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.3} />
      </mesh>
      {chairCoords.map((c, idx) => (
        <group key={idx} position={[c.x, 0, c.z]} rotation={[0, c.rotY, 0]}>
          <Box size={[0.36, 0.05, 0.36]} pos={[0, 0.44, 0]} color={seatCol} rough={0.75} />
          <Box size={[0.34, 0.03, 0.34]} pos={[0, 0.405, 0]} color={darkWood} rough={0.55} />
          {(
            [
              [-0.14, -0.14],
              [0.14, -0.14],
              [-0.14, 0.14],
              [0.14, 0.14],
            ] as Array<[number, number]>
          ).map(([lx, lz], j) => (
            <Box key={j} size={[0.035, 0.4, 0.035]} pos={[lx, 0.2, lz]} color={darkWood} rough={0.55} />
          ))}
          <Box size={[0.36, 0.4, 0.04]} pos={[0, 0.66, -0.16]} color={wood} rough={0.5} />
        </group>
      ))}
    </group>
  )
}

/** Kitchen Set (Meja Marmer Putih, Sink, Kompor, Kabinet Atas, Kulkas) */
export function KitchenSet({ pos, compact = false }: { pos: [number, number, number]; compact?: boolean }) {
  const counterW = compact ? 1.35 : 1.65
  const counterD = 0.52
  const counterH = 0.84

  return (
    <group position={pos}>
      <Box size={[counterW, counterH - 0.05, counterD]} pos={[0, (counterH - 0.05) / 2, 0]} color="#e2e8f0" rough={0.5} />
      <Box size={[counterW + 0.04, 0.05, counterD + 0.04]} pos={[0, counterH - 0.025, 0.01]} color="#f8fafc" rough={0.25} />
      {[-0.36, 0, 0.36].map((x) => (
        <Box key={x} size={[0.015, counterH - 0.14, 0.02]} pos={[x, (counterH - 0.08) / 2, counterD / 2 + 0.005]} color="#94a3b8" />
      ))}

      {/* Stainless sink & faucet */}
      <Box size={[0.44, 0.02, 0.34]} pos={[-counterW * 0.25, counterH + 0.006, 0]} color="#94a3b8" rough={0.3} />
      <Box size={[0.38, 0.018, 0.28]} pos={[-counterW * 0.25, counterH + 0.01, 0]} color="#475569" rough={0.3} />
      <Box size={[0.03, 0.18, 0.03]} pos={[-counterW * 0.25, counterH + 0.09, -0.17]} color="#cbd5e1" rough={0.25} />
      <Box size={[0.03, 0.025, 0.1]} pos={[-counterW * 0.25, counterH + 0.17, -0.12]} color="#cbd5e1" rough={0.25} />

      {/* 2-burner stove */}
      <Box size={[0.48, 0.02, 0.36]} pos={[counterW * 0.24, counterH + 0.01, 0]} color="#0f172a" rough={0.2} />
      <mesh position={[counterW * 0.24 - 0.11, counterH + 0.023, 0]}>
        <cylinderGeometry args={[0.08, 0.08, 0.006, 16]} />
        <meshStandardMaterial color="#334155" roughness={0.4} />
      </mesh>
      <mesh position={[counterW * 0.24 + 0.11, counterH + 0.023, 0]}>
        <cylinderGeometry args={[0.07, 0.07, 0.006, 16]} />
        <meshStandardMaterial color="#334155" roughness={0.4} />
      </mesh>

      {/* Upper cabinets */}
      <Box size={[counterW, 0.56, 0.3]} pos={[0, 1.72, -0.1]} color="#f8fafc" rough={0.45} />

      {/* Refrigerator */}
      {!compact && (
        <group position={[counterW / 2 + 0.34, 0, 0.02]}>
          <Box size={[0.56, 1.66, 0.54]} pos={[0, 0.83, 0]} color="#cbd5e1" rough={0.32} />
          <Box size={[0.56, 0.025, 0.55]} pos={[0, 1.08, 0.005]} color="#64748b" rough={0.4} />
          <Box size={[0.025, 0.32, 0.03]} pos={[-0.18, 1.32, 0.28]} color="#475569" rough={0.3} />
        </group>
      )}
    </group>
  )
}

/** Ruang Keluarga: Sofa di dinding kanan menghadap tengah, Meja Kopi, Karpet, & TV Backdrop */
export function FamilyLoungeSet({
  sofaPos,
  tvPos,
}: {
  sofaPos: [number, number, number]
  tvPos: [number, number, number]
}) {
  const sofaW = 1.62
  return (
    <group>
      {/* Woven rug + Sofa against right wall facing -X */}
      <group position={sofaPos}>
        <Box size={[1.45, 0.022, 1.75]} pos={[-0.55, 0.011, 0]} color="#d6cfc4" rough={0.95} />
        <Box size={[0.68, 0.34, sofaW]} pos={[0, 0.17, 0]} color="#6b4226" rough={0.8} />
        <Box size={[0.14, 0.62, sofaW]} pos={[0.27, 0.31, 0]} color="#5c3a21" rough={0.8} />
        <Box size={[0.68, 0.46, 0.12]} pos={[0, 0.23, -sofaW / 2 + 0.06]} color="#5c3a21" rough={0.8} />
        <Box size={[0.68, 0.46, 0.12]} pos={[0, 0.23, sofaW / 2 - 0.06]} color="#5c3a21" rough={0.8} />
        <Box size={[0.1, 0.22, 0.26]} pos={[0.14, 0.42, -0.36]} color="#f8fafc" rough={0.85} />
        <Box size={[0.1, 0.22, 0.26]} pos={[0.14, 0.42, 0.36]} color="#d97706" rough={0.85} />

        {/* Coffee table */}
        <Box size={[0.48, 0.04, 0.78]} pos={[-0.78, 0.3, 0]} color="#5c3a21" rough={0.5} />
        <Box size={[0.4, 0.27, 0.68]} pos={[-0.78, 0.14, 0]} color="#334155" rough={0.6} />
      </group>

      {/* TV Credenza & Flatscreen against front of bathroom wall */}
      <group position={tvPos}>
        <Box size={[1.38, 0.42, 0.36]} pos={[0, 0.21, 0]} color="#5c3a21" rough={0.55} />
        <Box size={[1.05, 0.6, 0.04]} pos={[0, 0.78, -0.04]} color="#0f172a" rough={0.2} />
        <Box size={[0.26, 0.1, 0.06]} pos={[0, 0.46, -0.04]} color="#334155" rough={0.4} />
        {/* Potted plant accent */}
        <mesh position={[0.92, 0.14, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.09, 0.28, 12]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.5} />
        </mesh>
        <mesh position={[0.92, 0.44, 0]} castShadow>
          <icosahedronGeometry args={[0.22, 1]} />
          <meshStandardMaterial color="#527d41" roughness={0.85} flatShading />
        </mesh>
      </group>
    </group>
  )
}

/** Kamar Mandi Modern (Keramik Gelap, Kloset Duduk, Shower Kaca, Wastafel) */
export function BathroomSet({
  x0,
  x1,
  z0,
  z1,
  fy,
}: {
  x0: number
  x1: number
  z0: number
  z1: number
  fy: number
}) {
  const bw = x1 - x0
  const bd = z1 - z0
  const cx = (x0 + x1) / 2
  const cz = (z0 + z1) / 2

  return (
    <group>
      {/* Dark slate bathroom tiles */}
      <Box size={[bw - 0.12, 0.032, bd - 0.12]} pos={[cx, fy + 0.016, cz]} color="#334155" rough={0.4} />

      {/* White ceramic toilet (Kloset Duduk) against Right wall */}
      <group position={[x1 - 0.36, fy + 0.02, z0 + 0.42]} rotation={[0, -Math.PI / 2, 0]}>
        <Box size={[0.38, 0.36, 0.42]} pos={[0, 0.18, 0]} color="#f8fafc" rough={0.2} />
        <Box size={[0.4, 0.42, 0.18]} pos={[0, 0.52, -0.15]} color="#ffffff" rough={0.2} />
        <Box size={[0.36, 0.04, 0.36]} pos={[0, 0.38, 0.04]} color="#e2e8f0" rough={0.2} />
      </group>

      {/* Glass shower screen & chrome mixer against Back/Right corner */}
      <group position={[x1 - 0.48, fy + 0.02, z1 - 0.46]}>
        <mesh position={[-0.36, 0.95, 0]}>
          <boxGeometry args={[0.025, 1.9, 0.78]} />
          <meshStandardMaterial color="#bae6fd" transparent opacity={0.35} roughness={0.1} depthWrite={false} />
        </mesh>
        <Box size={[0.04, 1.2, 0.04]} pos={[0.36, 1.15, 0]} color="#cbd5e1" rough={0.25} />
        <Box size={[0.16, 0.03, 0.16]} pos={[0.24, 1.75, 0]} color="#cbd5e1" rough={0.2} />
      </group>

      {/* Vanity sink + mirror pushed to far right corner so entryway stays open */}
      <group position={[x1 - 0.92, fy + 0.02, z0 + 0.24]}>
        <Box size={[0.5, 0.72, 0.36]} pos={[0, 0.36, 0]} color="#e2e8f0" rough={0.35} />
        <Box size={[0.44, 0.08, 0.32]} pos={[0, 0.76, 0]} color="#ffffff" rough={0.15} />
        <Box size={[0.46, 0.58, 0.02]} pos={[0, 1.32, -0.15]} color="#93c5fd" rough={0.08} />
      </group>
    </group>
  )
}

/** Tempat Tidur (Headboard menempel dinding luar) */
export function BedOnly({
  pos,
  rotY = 0,
}: {
  pos: [number, number, number]
  rotY?: number
}) {
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <Box size={[1.38, 0.24, 1.66]} pos={[0, 0.12, 0]} color="#7c5030" rough={0.6} />
      <Box size={[1.42, 0.84, 0.08]} pos={[0, 0.42, -0.79]} color="#6b4226" rough={0.6} />
      <Box size={[1.32, 0.16, 1.56]} pos={[0, 0.3, 0.02]} color="#f8fafc" rough={0.8} />
      <Box size={[1.34, 0.12, 1.02]} pos={[0, 0.35, 0.24]} color="#64748b" rough={0.9} />
      <Box size={[0.44, 0.1, 0.26]} pos={[-0.3, 0.42, -0.58]} color="#ffffff" rough={0.8} />
      <Box size={[0.44, 0.1, 0.26]} pos={[0.3, 0.42, -0.58]} color="#ffffff" rough={0.8} />
    </group>
  )
}

/** Lemari Pakaian berdiri terpisah di sudut kamar agar pintu bebas */
export function Wardrobe({
  pos,
  frontFace = 1,
}: {
  pos: [number, number, number]
  frontFace?: -1 | 1
}) {
  return (
    <group position={pos}>
      <Box size={[1.0, 1.85, 0.44]} pos={[0, 0.925, 0]} color="#e2e8f0" rough={0.5} />
      <Box size={[0.02, 1.75, 0.02]} pos={[0, 0.925, frontFace * 0.225]} color="#94a3b8" />
    </group>
  )
}

/** Meja Kerja + Kursi + Monitor */
export function WorkDeskSet({ pos, rotY = 0 }: { pos: [number, number, number]; rotY?: number }) {
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <Box size={[1.0, 0.04, 0.48]} pos={[0, 0.72, 0]} color="#9a6035" rough={0.5} />
      <Box size={[0.04, 0.7, 0.44]} pos={[-0.45, 0.35, 0]} color="#334155" rough={0.5} />
      <Box size={[0.04, 0.7, 0.44]} pos={[0.45, 0.35, 0]} color="#334155" rough={0.5} />
      <Box size={[0.5, 0.32, 0.03]} pos={[0, 0.96, -0.14]} color="#0f172a" rough={0.25} />
      <Box size={[0.06, 0.12, 0.06]} pos={[0, 0.78, -0.14]} color="#475569" rough={0.3} />
      <Box size={[0.4, 0.06, 0.4]} pos={[0, 0.44, 0.4]} color="#475569" rough={0.8} />
      <Box size={[0.38, 0.4, 0.05]} pos={[0, 0.65, 0.58]} color="#334155" rough={0.8} />
      <Box size={[0.06, 0.4, 0.06]} pos={[0, 0.21, 0.4]} color="#1e293b" />
    </group>
  )
}

/** Tangga Kayu Minimalis + Railing Besi (menghubungkan Lt. 1 ke Lt. 2) */
export function Staircase({
  pos,
  riseH,
  runD = 2.05,
}: {
  pos: [number, number, number]
  riseH: number
  runD?: number
}) {
  const steps = 11
  const stepH = riseH / steps
  const treadD = runD / steps
  const stairW = 0.84

  return (
    <group position={pos}>
      {Array.from({ length: steps }, (_, i) => (
        <Box
          key={i}
          size={[stairW, 0.055, treadD * 1.06]}
          pos={[0, (i + 0.5) * stepH, runD / 2 - (i + 0.5) * treadD]}
          color="#9a6035"
          rough={0.55}
        />
      ))}
      <Box
        size={[0.1, 0.12, Math.hypot(riseH, runD)]}
        pos={[0, riseH / 2 - 0.06, 0]}
        rot={[Math.atan2(riseH, runD), 0, 0]}
        color="#334155"
        rough={0.45}
      />
      {/* Right-side handrail facing open room */}
      <Box
        size={[0.04, 0.04, Math.hypot(riseH, runD)]}
        pos={[stairW / 2 - 0.04, riseH / 2 + 0.78, 0]}
        rot={[Math.atan2(riseH, runD), 0, 0]}
        color="#1e293b"
        rough={0.4}
      />
      {[0, 0.5, 1].map((t, idx) => (
        <Box
          key={idx}
          size={[0.035, 0.82, 0.035]}
          pos={[
            stairW / 2 - 0.04,
            t * riseH + 0.41,
            runD / 2 - t * runD,
          ]}
          color="#1e293b"
          rough={0.4}
        />
      ))}
    </group>
  )
}

/** 2 Kursi Santai + Meja Bundar Balkon Lantai 2 */
export function BalconyLounge({ pos }: { pos: [number, number, number] }) {
  return (
    <group position={pos}>
      {[-0.52, 0.52].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <Box size={[0.44, 0.06, 0.44]} pos={[0, 0.4, 0]} color="#9a6035" rough={0.6} />
          <Box size={[0.44, 0.34, 0.06]} pos={[0, 0.59, -0.19]} color="#9a6035" rough={0.6} />
          <Box size={[0.4, 0.38, 0.4]} pos={[0, 0.19, 0]} color="#334155" rough={0.5} />
        </group>
      ))}
      <mesh position={[0, 0.44, 0.05]} castShadow>
        <cylinderGeometry args={[0.22, 0.22, 0.04, 16]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.22, 0.05]} castShadow>
        <cylinderGeometry args={[0.04, 0.04, 0.44, 10]} />
        <meshStandardMaterial color="#334155" roughness={0.4} />
      </mesh>
    </group>
  )
}

/* ---------------- composite floor layouts ---------------- */

interface FloorRect {
  x0: number
  x1: number
  z0: number
  z1: number
}

function buildHollowRects(
  xMin: number,
  xMax: number,
  zMin: number,
  zMax: number,
  hole: { minX: number; maxX: number; minZ: number; maxZ: number },
): FloorRect[] {
  const raw: FloorRect[] = [
    { x0: xMin, x1: hole.minX, z0: zMin, z1: zMax },
    { x0: hole.maxX, x1: xMax, z0: zMin, z1: zMax },
    { x0: hole.minX, x1: hole.maxX, z0: zMin, z1: hole.minZ },
    { x0: hole.minX, x1: hole.maxX, z0: hole.maxZ, z1: zMax },
  ]
  return raw.filter((r) => r.x1 - r.x0 > 0.05 && r.z1 - r.z0 > 0.05)
}

export function GroundFloorInterior({
  W,
  D,
  baseY,
  wallH,
  tiled,
  slab,
  hasWalls,
  floorColor,
  floorTile,
  isTwoStory,
  floor2Rise,
}: {
  W: number
  D: number
  baseY: number
  wallH: number
  tiled: boolean
  slab: boolean
  hasWalls: boolean
  floorColor: string
  floorTile: [number, number] | null
  isTwoStory: boolean
  floor2Rise: number
}) {
  const m = getHouseLayoutMetrics(W, D, isTwoStory ? 2 : 1)
  const fy = baseY + 0.06
  const rightCx = (m.rightRoomX + m.halfW) / 2

  return (
    <group>
      {(slab || tiled) && (
        <InspectableGroup id="struktur">
          <Box size={[W - 0.08, 0.1, D - 0.08]} pos={[0, baseY, 0]} color="#b3b0a8" />
        </InspectableGroup>
      )}

      {/* Teras Belakang recessed stone floor & Interior floor finish */}
      {tiled && (
        <InspectableGroup id="lantai">
          <Box
            size={[m.backTerrace.w - 0.08, 0.035, m.backTerrace.d - 0.04]}
            pos={[m.backTerrace.x, baseY + 0.02, m.backTerrace.zCenter]}
            color="#a8a29e"
            rough={0.82}
          />
          {[
            {
              w: m.halfW - 0.1 - m.rightRoomX,
              d: D - 0.2,
              cx: (m.rightRoomX + m.halfW - 0.1) / 2,
              cz: 0,
            },
            {
              w: m.rightRoomX - (-m.halfW + 0.1),
              d: m.halfD - 0.1 - m.zBackTerraceFront,
              cx: (-m.halfW + 0.1 + m.rightRoomX) / 2,
              cz: (m.zBackTerraceFront + m.halfD - 0.1) / 2,
            },
          ].map((area, idx) =>
            floorTile ? (
              <group key={`gt-${idx}`} position={[area.cx, baseY + 0.05, area.cz]}>
                <InstancedGrid
                  w={area.w}
                  h={area.d}
                  cell={floorTile}
                  thick={0.03}
                  plane="xz"
                  color={floorColor}
                  jitter={0.02}
                />
              </group>
            ) : (
              <Box key={`gt-${idx}`} size={[area.w, 0.03, area.d]} pos={[area.cx, baseY + 0.065, area.cz]} color="#d6d3cd" />
            ),
          )}
        </InspectableGroup>
      )}

      {tiled && hasWalls && (
        <group>
          {/* 1) Enclosed Kamar Tidur 1 (Front-Left — spacious entryway, bed tucked front-left corner) */}
          <InspectableGroup id="dinding">
            <SolidPartitionX x0={-m.halfW + 0.06} x1={m.leftRoomX} z={m.zBed1Back} fy={fy} wallH={wallH} />
            <InteriorDoorWallZ
              x={m.leftRoomX}
              z0={m.zBed1Back}
              z1={m.halfD - 0.06}
              doorZ={m.bed1DoorZ}
              fy={fy}
              wallH={wallH}
              swingDir={-1}
              hingeSide="z0"
            />
          </InspectableGroup>
          <BedOnly pos={[m.furniture.bed1.x, fy, m.furniture.bed1.z]} rotY={Math.PI / 2} />
          <Wardrobe pos={[m.furniture.wardrobe1.x, fy, m.furniture.wardrobe1.z]} frontFace={1} />

          {/* 2) Open Ruang Keluarga (Front-Right) */}
          <FamilyLoungeSet
            sofaPos={[m.halfW - 0.48, fy, (m.zBathFront + m.halfD) / 2 + 0.25]}
            tvPos={[rightCx - 0.2, fy, m.zBathFront + 0.26]}
          />

          {/* 3) Enclosed Kamar Mandi Lt. 1 (Mid-Right) */}
          <InspectableGroup id="dinding">
            <SolidPartitionX x0={m.rightRoomX} x1={m.halfW - 0.06} z={m.zBathFront} fy={fy} wallH={wallH} />
            <SolidPartitionX x0={m.rightRoomX} x1={m.halfW - 0.06} z={m.zBathBack} fy={fy} wallH={wallH} />
            <InteriorDoorWallZ
              x={m.rightRoomX}
              z0={m.zBathBack}
              z1={m.zBathFront}
              doorZ={m.bathDoorZ}
              fy={fy}
              wallH={wallH}
              swingDir={1}
              hingeSide="z1"
            />
          </InspectableGroup>
          <BathroomSet x0={m.rightRoomX} x1={m.halfW} z0={m.zBathBack} z1={m.zBathFront} fy={fy} />

          {/* 4) Enclosed Kamar Tidur 2 (Back-Right — clear doorway, bed tucked far back-right corner) */}
          <InspectableGroup id="dinding">
            <InteriorDoorWallZ
              x={m.rightRoomX}
              z0={-m.halfD + 0.06}
              z1={m.zBathBack}
              doorZ={m.bed2DoorZ}
              fy={fy}
              wallH={wallH}
              swingDir={1}
              hingeSide="z1"
            />
          </InspectableGroup>
          <BedOnly pos={[m.furniture.bed2.x, fy, m.furniture.bed2.z]} rotY={-Math.PI / 2} />
          <Wardrobe pos={[m.furniture.wardrobe2.x, fy, m.furniture.wardrobe2.z]} frontFace={-1} />

          {/* 5) Open Dapur & Ruang Makan (Kitchen on far-left solid wall; Dining clear of vista to back terrace) */}
          <KitchenSet
            pos={[-m.halfW + 1.02, fy, m.zBackTerraceFront + 0.34]}
            compact={false}
          />
          <DiningSet
            pos={[(m.leftRoomX + m.rightRoomX) / 2 - 0.58, fy, (m.zBackTerraceFront + m.zBathBack) / 2 + 0.35]}
            rotY={Math.PI / 2}
          />

          {/* 6) Tangga ke Lantai 2 (hugs mid-left wall cleanly behind R. TDR 1) */}
          {isTwoStory && (
            <Staircase pos={[m.stair.x, fy, m.stair.z]} riseH={floor2Rise} runD={m.stair.runD} />
          )}
        </group>
      )}
    </group>
  )
}

export function UpperFloorInterior({
  W,
  D,
  slabY,
  slabH,
  wallH,
  tiled,
  hasWalls,
  floorColor,
  floorTile,
}: {
  W: number
  D: number
  slabY: number
  slabH: number
  wallH: number
  tiled: boolean
  hasWalls: boolean
  floorColor: string
  floorTile: [number, number] | null
}) {
  const m = getHouseLayoutMetrics(W, D, 2)
  const fy = slabY + slabH
  const hole = m.stairwellHole
  const holeW = hole.maxX - hole.minX
  const holeD = hole.maxZ - hole.minZ
  const holeCx = (hole.minX + hole.maxX) / 2
  const holeCz = (hole.minZ + hole.maxZ) / 2
  const rightCx = (m.rightRoomX + m.halfW) / 2

  const slabRects = buildHollowRects(-m.halfW - 0.08, m.halfW + 0.08, -m.halfD - 0.08, m.halfD + 0.08, hole)
  const tileRects = buildHollowRects(-m.halfW + 0.1, m.halfW - 0.1, -m.halfD + 0.1, m.halfD - 0.1, hole)

  return (
    <group>
      {/* Floor 2 & Front Balcony concrete slab with real stairwell opening */}
      <InspectableGroup id="struktur">
        {slabRects.map((r, i) => (
          <Box
            key={`s2-${i}`}
            size={[r.x1 - r.x0, slabH, r.z1 - r.z0]}
            pos={[(r.x0 + r.x1) / 2, slabY + slabH / 2, (r.z0 + r.z1) / 2]}
            color="#cbd5e1"
            rough={0.7}
          />
        ))}
        <Box
          size={[m.porch.w + 0.08, slabH, m.porch.d + 0.08]}
          pos={[m.porch.x, slabY + slabH / 2, m.halfD + m.porch.d / 2]}
          color="#cbd5e1"
          rough={0.7}
        />
      </InspectableGroup>

      {/* Floor 2 & Front Balcony tile finish */}
      {tiled && (
        <InspectableGroup id="lantai">
          <Box
            size={[m.porch.w, 0.03, m.porch.d]}
            pos={[m.porch.x, fy + 0.012, m.halfD + m.porch.d / 2]}
            color="#d9b991"
            rough={0.75}
          />
          {tileRects.map((r, i) => {
            const rw = r.x1 - r.x0
            const rd = r.z1 - r.z0
            const rcx = (r.x0 + r.x1) / 2
            const rcz = (r.z0 + r.z1) / 2
            return floorTile ? (
              <group key={`t2-${i}`} position={[rcx, fy - 0.01, rcz]}>
                <InstancedGrid
                  w={rw}
                  h={rd}
                  cell={floorTile}
                  thick={0.03}
                  plane="xz"
                  color={floorColor}
                  jitter={0.02}
                />
              </group>
            ) : (
              <Box key={`t2-${i}`} size={[rw, 0.03, rd]} pos={[rcx, fy + 0.015, rcz]} color="#dfd8cc" />
            )
          })}
        </InspectableGroup>
      )}

      {tiled && hasWalls && (
        <group>
          {/* Stairwell 2-sided glass safety railing (Right + Front; Left is exterior wall, Back minZ stays open) */}
          <group>
            <group position={[hole.maxX, fy, holeCz]}>
              <Box size={[0.045, 0.04, holeD]} pos={[0, 0.9, 0]} color="#1e293b" rough={0.35} />
              <Box size={[0.045, 0.9, 0.045]} pos={[0, 0.45, -holeD / 2]} color="#1e293b" rough={0.35} />
              <Box size={[0.045, 0.9, 0.045]} pos={[0, 0.45, holeD / 2]} color="#1e293b" rough={0.35} />
              <mesh position={[0, 0.45, 0]}>
                <boxGeometry args={[0.02, 0.82, holeD - 0.06]} />
                <meshStandardMaterial color="#bae6fd" transparent opacity={0.34} roughness={0.1} metalness={0.2} depthWrite={false} />
              </mesh>
            </group>
            <group position={[holeCx, fy, hole.maxZ]}>
              <Box size={[holeW, 0.04, 0.045]} pos={[0, 0.9, 0]} color="#1e293b" rough={0.35} />
              <mesh position={[0, 0.45, 0]}>
                <boxGeometry args={[holeW - 0.06, 0.82, 0.02]} />
                <meshStandardMaterial color="#bae6fd" transparent opacity={0.34} roughness={0.1} metalness={0.2} depthWrite={false} />
              </mesh>
            </group>
          </group>

          {/* 1) Enclosed Kamar Tidur Utama (Front-Left over KT 1) */}
          <InspectableGroup id="dinding">
            <SolidPartitionX x0={-m.halfW + 0.06} x1={m.leftRoomX} z={m.zBed1Back} fy={fy} wallH={wallH} />
            <InteriorDoorWallZ
              x={m.leftRoomX}
              z0={m.zBed1Back}
              z1={m.halfD - 0.06}
              doorZ={m.bed1DoorZ}
              fy={fy}
              wallH={wallH}
              swingDir={-1}
              hingeSide="z0"
            />
          </InspectableGroup>
          <BedOnly pos={[m.furniture.bed1.x, fy, m.furniture.bed1.z]} rotY={Math.PI / 2} />
          <Wardrobe pos={[m.furniture.wardrobe1.x, fy, m.furniture.wardrobe1.z]} frontFace={1} />

          {/* 2) Open Ruang Santai Lt. 2 (Front-Right opening to Balkon Depan) */}
          <FamilyLoungeSet
            sofaPos={[m.halfW - 0.48, fy, (m.zBathFront + m.halfD) / 2 + 0.25]}
            tvPos={[rightCx - 0.2, fy, m.zBathFront + 0.26]}
          />

          {/* 3) Enclosed Kamar Mandi Lt. 2 (stacked directly over KM Lt. 1) */}
          <InspectableGroup id="dinding">
            <SolidPartitionX x0={m.rightRoomX} x1={m.halfW - 0.06} z={m.zBathFront} fy={fy} wallH={wallH} />
            <SolidPartitionX x0={m.rightRoomX} x1={m.halfW - 0.06} z={m.zBathBack} fy={fy} wallH={wallH} />
            <InteriorDoorWallZ
              x={m.rightRoomX}
              z0={m.zBathBack}
              z1={m.zBathFront}
              doorZ={m.bathDoorZ}
              fy={fy}
              wallH={wallH}
              swingDir={1}
              hingeSide="z1"
            />
          </InspectableGroup>
          <BathroomSet x0={m.rightRoomX} x1={m.halfW} z0={m.zBathBack} z1={m.zBathFront} fy={fy} />

          {/* 4) Enclosed Kamar Tidur 3 (Back-Right over KT 2) */}
          <InspectableGroup id="dinding">
            <InteriorDoorWallZ
              x={m.rightRoomX}
              z0={-m.halfD + 0.06}
              z1={m.zBathBack}
              doorZ={m.bed2DoorZ}
              fy={fy}
              wallH={wallH}
              swingDir={1}
              hingeSide="z1"
            />
          </InspectableGroup>
          <BedOnly pos={[m.furniture.bed2.x, fy, m.furniture.bed2.z]} rotY={-Math.PI / 2} />
          <Wardrobe pos={[m.furniture.wardrobe2.x, fy, m.furniture.wardrobe2.z]} frontFace={-1} />

          {/* 5) Study Nook (far-left solid wall behind stairwell, clear of back balcony door) */}
          <WorkDeskSet pos={[-m.halfW + 0.95, fy, m.zBackTerraceFront + 0.38]} rotY={Math.PI} />

          {/* 6) Balkon Belakang stone floor finish & outdoor planter */}
          <InspectableGroup id="lantai">
            <Box
              size={[m.backTerrace.w - 0.14, 0.032, m.backTerrace.d - 0.1]}
              pos={[m.backTerrace.x, fy + 0.015, m.backTerrace.zCenter]}
              color="#d6cfc4"
              rough={0.8}
            />
          </InspectableGroup>
          <Box size={[0.85, 0.28, 0.34]} pos={[-m.halfW + 0.65, fy + 0.16, -m.halfD + 0.28]} color="#57534e" rough={0.85} />

          {/* 7) Front Balcony Lounge */}
          <BalconyLounge pos={[m.porch.x, fy, m.halfD + 0.98]} />
        </group>
      )}
    </group>
  )
}
