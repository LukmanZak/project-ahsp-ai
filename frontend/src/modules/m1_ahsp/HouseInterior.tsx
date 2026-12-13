import { Box, InstancedGrid } from './Model3D'

/* ---------------- individual furniture sets ---------------- */

/** Meja Makan + 4 Kursi + Runner & Peralatan Makan */
export function DiningSet({ pos }: { pos: [number, number, number] }) {
  const tableW = 1.32
  const tableD = 0.74
  const legH = 0.72
  const wood = '#8f5b34'
  const darkWood = '#5c3a21'
  const legCol = '#334155'
  const seatCol = '#94a3b8'

  const legOffsets: Array<[number, number]> = [
    [-tableW / 2 + 0.08, -tableD / 2 + 0.08],
    [tableW / 2 - 0.08, -tableD / 2 + 0.08],
    [-tableW / 2 + 0.08, tableD / 2 - 0.08],
    [tableW / 2 - 0.08, tableD / 2 - 0.08],
  ]

  const chairCoords: Array<{ x: number; z: number; rotY: number }> = [
    { x: -0.34, z: -tableD / 2 - 0.22, rotY: 0 },
    { x: 0.34, z: -tableD / 2 - 0.22, rotY: 0 },
    { x: -0.34, z: tableD / 2 + 0.22, rotY: Math.PI },
    { x: 0.34, z: tableD / 2 + 0.22, rotY: Math.PI },
  ]

  return (
    <group position={pos}>
      {/* Tabletop */}
      <Box size={[tableW, 0.055, tableD]} pos={[0, legH + 0.025, 0]} color={wood} rough={0.45} />
      {/* 4 tapered-style legs */}
      {legOffsets.map(([lx, lz], i) => (
        <Box key={i} size={[0.05, legH, 0.05]} pos={[lx, legH / 2, lz]} color={legCol} rough={0.5} />
      ))}
      {/* Table runner & plates */}
      <Box size={[tableW * 0.78, 0.01, 0.22]} pos={[0, legH + 0.058, 0]} color="#e2e8f0" rough={0.85} />
      <mesh position={[0, legH + 0.095, 0]} castShadow>
        <cylinderGeometry args={[0.075, 0.05, 0.07, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.3} />
      </mesh>
      {[-0.34, 0.34].map((px) => (
        <group key={px}>
          <mesh position={[px, legH + 0.06, -0.22]}>
            <cylinderGeometry args={[0.1, 0.09, 0.015, 14]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.3} />
          </mesh>
          <mesh position={[px, legH + 0.06, 0.22]}>
            <cylinderGeometry args={[0.1, 0.09, 0.015, 14]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.3} />
          </mesh>
        </group>
      ))}

      {/* 4 Dining Chairs */}
      {chairCoords.map((c, idx) => (
        <group key={idx} position={[c.x, 0, c.z]} rotation={[0, c.rotY, 0]}>
          {/* Seat */}
          <Box size={[0.38, 0.05, 0.38]} pos={[0, 0.44, 0]} color={seatCol} rough={0.75} />
          <Box size={[0.36, 0.03, 0.36]} pos={[0, 0.405, 0]} color={darkWood} rough={0.55} />
          {/* 4 Legs */}
          {(
            [
              [-0.15, -0.15],
              [0.15, -0.15],
              [-0.15, 0.15],
              [0.15, 0.15],
            ] as Array<[number, number]>
          ).map(([lx, lz], j) => (
            <Box key={j} size={[0.035, 0.4, 0.035]} pos={[lx, 0.2, lz]} color={darkWood} rough={0.55} />
          ))}
          {/* Backrest */}
          <Box size={[0.38, 0.42, 0.04]} pos={[0, 0.67, -0.17]} color={wood} rough={0.5} />
        </group>
      ))}
    </group>
  )
}

/** Kitchen Set (Kabinet Dapur, Meja Marmer, Sink, Kompor Induksi, Kulkas) */
export function KitchenSet({ pos }: { pos: [number, number, number] }) {
  const counterW = 1.6
  const counterD = 0.54
  const counterH = 0.84

  return (
    <group position={pos}>
      {/* Base wood cabinet */}
      <Box size={[counterW, counterH - 0.05, counterD]} pos={[0, (counterH - 0.05) / 2, 0]} color="#9a6035" rough={0.55} />
      {/* Marble countertop */}
      <Box size={[counterW + 0.04, 0.05, counterD + 0.04]} pos={[0, counterH - 0.025, 0.01]} color="#f1f5f9" rough={0.25} />
      {/* Cabinet door seam lines */}
      {[-0.4, 0, 0.4].map((x) => (
        <Box key={x} size={[0.015, counterH - 0.14, 0.02]} pos={[x, (counterH - 0.08) / 2, counterD / 2 + 0.005]} color="#6b4122" />
      ))}

      {/* Stainless sink basin & faucet */}
      <Box size={[0.48, 0.02, 0.36]} pos={[-0.42, counterH + 0.006, 0]} color="#94a3b8" rough={0.3} />
      <Box size={[0.42, 0.018, 0.3]} pos={[-0.42, counterH + 0.01, 0]} color="#475569" rough={0.3} />
      <Box size={[0.03, 0.18, 0.03]} pos={[-0.42, counterH + 0.09, -0.18]} color="#cbd5e1" rough={0.25} />
      <Box size={[0.03, 0.025, 0.1]} pos={[-0.42, counterH + 0.17, -0.13]} color="#cbd5e1" rough={0.25} />

      {/* 2-burner induction stove */}
      <Box size={[0.52, 0.02, 0.38]} pos={[0.38, counterH + 0.01, 0]} color="#0f172a" rough={0.2} />
      <mesh position={[0.25, counterH + 0.023, 0]}>
        <cylinderGeometry args={[0.09, 0.09, 0.006, 16]} />
        <meshStandardMaterial color="#334155" roughness={0.4} />
      </mesh>
      <mesh position={[0.5, counterH + 0.023, 0]}>
        <cylinderGeometry args={[0.075, 0.075, 0.006, 16]} />
        <meshStandardMaterial color="#334155" roughness={0.4} />
      </mesh>

      {/* Upper wall kitchen cabinets */}
      <Box size={[counterW, 0.56, 0.32]} pos={[0, 1.72, -0.11]} color="#f8fafc" rough={0.45} />
      <Box size={[0.015, 0.52, 0.02]} pos={[0, 1.72, 0.055]} color="#cbd5e1" />

      {/* Freestanding brushed-silver refrigerator */}
      <group position={[counterW / 2 + 0.36, 0, 0.02]}>
        <Box size={[0.58, 1.66, 0.56]} pos={[0, 0.83, 0]} color="#cbd5e1" rough={0.32} />
        <Box size={[0.58, 0.025, 0.57]} pos={[0, 1.08, 0.005]} color="#64748b" rough={0.4} />
        <Box size={[0.025, 0.34, 0.03]} pos={[-0.2, 1.32, 0.29]} color="#475569" rough={0.3} />
        <Box size={[0.025, 0.28, 0.03]} pos={[-0.2, 0.84, 0.29]} color="#475569" rough={0.3} />
      </group>
    </group>
  )
}

/** Ruang Tamu: Karpet, Sofa dengan bantal aksen, Meja Tamu & TV Console */
export function LivingRoomSet({
  pos,
  rotY = 0,
  compact = false,
}: {
  pos: [number, number, number]
  rotY?: number
  compact?: boolean
}) {
  const sofaW = compact ? 1.25 : 1.48
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      {/* Woven rug */}
      <Box size={[1.5, 0.025, 1.65]} pos={[0.25, 0.012, 0]} color="#d6cfc4" rough={0.95} />

      {/* Sofa oriented along Z facing +X (toward TV console) */}
      <group position={[-0.4, 0, 0]}>
        <Box size={[0.66, 0.34, sofaW]} pos={[0, 0.17, 0]} color="#64748b" rough={0.85} />
        <Box size={[0.14, 0.62, sofaW]} pos={[-0.26, 0.31, 0]} color="#475569" rough={0.85} />
        {/* Armrests */}
        <Box size={[0.66, 0.46, 0.12]} pos={[0, 0.23, -sofaW / 2 + 0.06]} color="#475569" rough={0.85} />
        <Box size={[0.66, 0.46, 0.12]} pos={[0, 0.23, sofaW / 2 - 0.06]} color="#475569" rough={0.85} />
        {/* Accent cushions */}
        <Box size={[0.1, 0.22, 0.26]} pos={[-0.14, 0.42, -0.35]} color="#d97706" rough={0.85} />
        <Box size={[0.1, 0.22, 0.26]} pos={[-0.14, 0.42, 0.35]} color="#f8fafc" rough={0.85} />
      </group>

      {/* Coffee table */}
      <Box size={[0.46, 0.04, 0.82]} pos={[0.26, 0.28, 0]} color="#9a6840" rough={0.5} />
      <Box size={[0.38, 0.26, 0.72]} pos={[0.26, 0.13, 0]} color="#334155" rough={0.6} />

      {/* TV Credenza & Flat-screen TV */}
      {!compact && (
        <group position={[0.92, 0, 0]}>
          <Box size={[0.34, 0.42, 1.32]} pos={[0, 0.21, 0]} color="#8f5b34" rough={0.55} />
          <Box size={[0.04, 0.56, 0.96]} pos={[0.04, 0.74, 0]} color="#0f172a" rough={0.2} />
          <Box size={[0.06, 0.1, 0.26]} pos={[0.04, 0.46, 0]} color="#334155" rough={0.4} />
        </group>
      )}
    </group>
  )
}

/** Kamar Tidur: Tempat Tidur, 2 Bantal, Nakas & Lemari Pakaian */
export function BedroomSet({
  pos,
  rotY = 0,
  wardrobeSide = -1,
  compact = false,
}: {
  pos: [number, number, number]
  rotY?: number
  wardrobeSide?: -1 | 1
  compact?: boolean
}) {
  const sideDist = compact ? 0.88 : 1.02
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      {/* Bed frame & headboard */}
      <Box size={[compact ? 1.24 : 1.48, 0.24, compact ? 1.65 : 1.85]} pos={[0, 0.12, 0]} color="#7c5030" rough={0.6} />
      <Box size={[compact ? 1.28 : 1.52, 0.84, 0.08]} pos={[0, 0.42, compact ? -0.8 : -0.9]} color="#6b4226" rough={0.6} />
      {/* Mattress + Duvet */}
      <Box size={[compact ? 1.18 : 1.42, 0.16, compact ? 1.56 : 1.76]} pos={[0, 0.3, 0.02]} color="#f8fafc" rough={0.8} />
      <Box size={[compact ? 1.2 : 1.44, 0.12, compact ? 1.02 : 1.18]} pos={[0, 0.35, 0.28]} color="#64748b" rough={0.9} />
      {/* Pillows */}
      <Box size={[0.46, 0.1, 0.28]} pos={[-0.31, 0.42, compact ? -0.58 : -0.66]} color="#ffffff" rough={0.8} />
      <Box size={[0.46, 0.1, 0.28]} pos={[0.31, 0.42, compact ? -0.58 : -0.66]} color="#ffffff" rough={0.8} />

      {/* Bedside nightstand (Nakas) + warm lamp */}
      {!compact && (
        <group position={[-wardrobeSide * 0.96, 0, -0.68]}>
          <Box size={[0.42, 0.45, 0.38]} pos={[0, 0.225, 0]} color="#8f5b34" rough={0.55} />
          <mesh position={[0, 0.56, 0]} castShadow>
            <cylinderGeometry args={[0.09, 0.12, 0.18, 12]} />
            <meshStandardMaterial color="#fef3c7" emissive="#fbbf24" emissiveIntensity={0.35} />
          </mesh>
        </group>
      )}

      {/* Tall minimalist wardrobe (Lemari pakaian) */}
      <group position={[wardrobeSide * sideDist, 0, -0.15]}>
        <Box size={[0.46, 1.82, 1.05]} pos={[0, 0.91, 0]} color="#e2e8f0" rough={0.5} />
        <Box size={[0.02, 1.74, 0.02]} pos={[-wardrobeSide * 0.235, 0.91, 0]} color="#94a3b8" />
      </group>
    </group>
  )
}

/** Meja Kerja + Kursi + Monitor */
export function WorkDeskSet({ pos, rotY = 0 }: { pos: [number, number, number]; rotY?: number }) {
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      <Box size={[1.05, 0.04, 0.52]} pos={[0, 0.72, 0]} color="#9a6035" rough={0.5} />
      <Box size={[0.04, 0.7, 0.46]} pos={[-0.48, 0.35, 0]} color="#334155" rough={0.5} />
      <Box size={[0.04, 0.7, 0.46]} pos={[0.48, 0.35, 0]} color="#334155" rough={0.5} />
      {/* Monitor */}
      <Box size={[0.54, 0.34, 0.03]} pos={[0, 0.98, -0.15]} color="#0f172a" rough={0.25} />
      <Box size={[0.06, 0.12, 0.06]} pos={[0, 0.78, -0.15]} color="#475569" rough={0.3} />
      {/* Chair */}
      <Box size={[0.42, 0.06, 0.42]} pos={[0, 0.44, 0.42]} color="#475569" rough={0.8} />
      <Box size={[0.4, 0.42, 0.05]} pos={[0, 0.66, 0.61]} color="#334155" rough={0.8} />
      <Box size={[0.06, 0.42, 0.06]} pos={[0, 0.21, 0.42]} color="#1e293b" />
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
      {/* Floating oak treads */}
      {Array.from({ length: steps }, (_, i) => (
        <Box
          key={i}
          size={[stairW, 0.055, treadD * 1.06]}
          pos={[0, (i + 0.5) * stepH, runD / 2 - (i + 0.5) * treadD]}
          color="#9a6035"
          rough={0.55}
        />
      ))}
      {/* Central steel stringer */}
      <Box
        size={[0.1, 0.12, Math.hypot(riseH, runD)]}
        pos={[0, riseH / 2 - 0.06, 0]}
        rot={[Math.atan2(riseH, runD), 0, 0]}
        color="#334155"
        rough={0.45}
      />
      {/* Left handrail */}
      <Box
        size={[0.04, 0.04, Math.hypot(riseH, runD)]}
        pos={[-stairW / 2 + 0.04, riseH / 2 + 0.78, 0]}
        rot={[Math.atan2(riseH, runD), 0, 0]}
        color="#1e293b"
        rough={0.4}
      />
      {[0, 0.5, 1].map((t, idx) => (
        <Box
          key={idx}
          size={[0.035, 0.82, 0.035]}
          pos={[
            -stairW / 2 + 0.04,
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
      {[-0.55, 0.55].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <Box size={[0.46, 0.06, 0.46]} pos={[0, 0.4, 0]} color="#9a6035" rough={0.6} />
          <Box size={[0.46, 0.36, 0.06]} pos={[0, 0.6, -0.2]} color="#9a6035" rough={0.6} />
          <Box size={[0.42, 0.38, 0.42]} pos={[0, 0.19, 0]} color="#334155" rough={0.5} />
        </group>
      ))}
      <mesh position={[0, 0.44, 0.06]} castShadow>
        <cylinderGeometry args={[0.24, 0.24, 0.04, 16]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.22, 0.06]} castShadow>
        <cylinderGeometry args={[0.04, 0.04, 0.44, 10]} />
        <meshStandardMaterial color="#334155" roughness={0.4} />
      </mesh>
    </group>
  )
}

/* ---------------- composite floor layouts ---------------- */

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
  const fy = baseY + 0.06

  return (
    <group>
      {(slab || tiled) && (
        <Box size={[W - 0.08, 0.1, D - 0.08]} pos={[0, baseY, 0]} color="#b3b0a8" />
      )}
      {tiled &&
        (floorTile ? (
          <group position={[0, baseY + 0.05, 0]}>
            <InstancedGrid
              w={W - 0.22}
              h={D - 0.22}
              cell={floorTile}
              thick={0.03}
              plane="xz"
              color={floorColor}
              jitter={0.02}
            />
          </group>
        ) : (
          <Box size={[W - 0.22, 0.03, D - 0.22]} pos={[0, baseY + 0.065, 0]} color="#d6d3cd" />
        ))}

      {tiled && hasWalls && (
        <group>
          {/* Interior partition wall separating bedroom/stairs (left) from dining/living/kitchen (right) */}
          <Box
            size={[0.1, wallH - 0.15, D * 0.6]}
            pos={[-W * 0.1, fy + (wallH - 0.15) / 2, -D * 0.18]}
            color="#f1ede6"
            rough={0.75}
          />

          {/* Right-back: Kitchen Set + Kulkas (only when footprint is wide enough for full layout) */}
          {W >= 6.2 && <KitchenSet pos={[W * 0.13, fy, -D / 2 + 0.4]} />}

          {/* Right-middle: Meja Makan + 4 Kursi */}
          <DiningSet pos={[W * 0.21, fy, W >= 6.2 ? -D * 0.06 : -D * 0.18]} />

          {/* Right-front: Ruang Tamu (Sofa, Meja Tamu, TV Console) */}
          <LivingRoomSet pos={[W * 0.22, fy, D * 0.26]} compact={W < 6.2} />

          {/* Left-back: Kamar Tidur (Kasur, Nakas, Lemari) */}
          <BedroomSet pos={[-W * 0.29, fy, -D * 0.2]} wardrobeSide={-1} compact={W < 6.2} />

          {/* Left-front: Tangga ke Lt. 2 (jika 2 lantai) atau Meja Kerja (jika 1 lantai) */}
          {isTwoStory ? (
            <Staircase pos={[-W * 0.29, fy, D * 0.24]} riseH={floor2Rise} runD={Math.min(2.05, D * 0.36)} />
          ) : (
            <WorkDeskSet pos={[-W * 0.29, fy, D * 0.26]} />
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
  const fy = slabY + slabH

  return (
    <group>
      {/* Floor 2 structural concrete slab */}
      <Box size={[W + 0.16, slabH, D + 0.16]} pos={[0, slabY + slabH / 2, 0]} color="#cbd5e1" rough={0.7} />

      {/* Floor 2 tile finish */}
      {tiled &&
        (floorTile ? (
          <group position={[0, fy - 0.01, 0]}>
            <InstancedGrid
              w={W - 0.22}
              h={D - 0.22}
              cell={floorTile}
              thick={0.03}
              plane="xz"
              color={floorColor}
              jitter={0.02}
            />
          </group>
        ) : (
          <Box size={[W - 0.22, 0.03, D - 0.22]} pos={[0, fy + 0.015, 0]} color="#dfd8cc" />
        ))}

      {tiled && hasWalls && (
        <group>
          {/* Stairwell floor trim indicator on Floor 2 */}
          <Box size={[0.92, 0.035, 1.9]} pos={[-W * 0.29, fy + 0.015, D * 0.22]} color="#334155" rough={0.6} />

          {/* Floor 2 partition wall */}
          <Box
            size={[0.1, wallH - 0.15, D * 0.56]}
            pos={[-W * 0.1, fy + (wallH - 0.15) / 2, -D * 0.2]}
            color="#f1ede6"
            rough={0.75}
          />

          {/* Master Bedroom (left-back) */}
          <BedroomSet pos={[-W * 0.3, fy, -D * 0.2]} wardrobeSide={-1} />

          {/* Upper Lounge Sofa (right-front) & Study Desk (right-back) */}
          <WorkDeskSet pos={[W * 0.22, fy, -D * 0.32]} />
          <LivingRoomSet pos={[W * 0.2, fy, D * 0.18]} compact />

          {/* Balcony lounge chairs out on front balcony */}
          <BalconyLounge pos={[W * 0.14, fy, D / 2 + 0.85]} />
        </group>
      )}
    </group>
  )
}
