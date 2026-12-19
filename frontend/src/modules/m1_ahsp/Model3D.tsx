import { createContext, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import type { AHSPItem } from '../../api/m1Client'
import type { InspectableElementId } from './costInspector'

/** Enables translucent architectural X-Ray mode so MEP/plumbing pipes inside walls & floors shine cleanly */
export const XRayContext = createContext(false)

export type HighlightState = 'none' | 'hover' | 'selected'

export const HighlightContext = createContext<HighlightState>('none')

export interface InspectorContextValue {
  enabled: boolean
  mepOnly: boolean
  selectedId: InspectableElementId | null
  hoveredId: InspectableElementId | null
  onHover: (id: InspectableElementId) => void
  onUnhover: (id: InspectableElementId) => void
  onSelect: (id: InspectableElementId) => void
}

export const InspectorContext = createContext<InspectorContextValue>({
  enabled: false,
  mepOnly: false,
  selectedId: null,
  hoveredId: null,
  onHover: () => {},
  onUnhover: () => {},
  onSelect: () => {},
})

export function InspectableGroup({
  id,
  children,
}: {
  id: InspectableElementId
  children: ReactNode
}) {
  const ctx = useContext(InspectorContext)
  const parentHighlight = useContext(HighlightContext)

  const isMep = id === 'plumbing' || id === 'elektrikal'
  const isInteractable = ctx.enabled && (!ctx.mepOnly || isMep)

  const highlight: HighlightState = !ctx.enabled
    ? parentHighlight
    : !isInteractable
      ? 'none'
      : ctx.selectedId === id
        ? 'selected'
        : ctx.hoveredId === id
          ? 'hover'
          : 'none'

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (!isInteractable) return
    e.stopPropagation()
    ctx.onHover(id)
  }

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    if (!isInteractable) return
    e.stopPropagation()
    ctx.onUnhover(id)
  }

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!isInteractable || e.delta > 6) return
    e.stopPropagation()
    ctx.onSelect(id)
  }

  return (
    <group
      userData={{ inspectId: id }}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
      onClick={handleClick}
    >
      <HighlightContext.Provider value={highlight}>{children}</HighlightContext.Provider>
    </group>
  )
}

export type ModelKind =
  | 'slab'
  | 'bar'
  | 'rebar'
  | 'formwork'
  | 'brick'
  | 'split'
  | 'tiles'
  | 'ceiling'
  | 'roof'
  | 'trench'
  | 'fill'
  | 'footing'
  | 'fence'
  | 'ground'
  | 'hut'
  | 'generic'

/** Dimensi w/h/d dalam meter, sudah dibatasi untuk tampilan (bukan nilai riil). */
export interface ModelSpec {
  kind: ModelKind
  w: number
  h: number
  d: number
  color: string
  color2?: string
  tile?: [number, number]
  vertical?: boolean
  frameOnly?: boolean
  title: string
  dimsLabel: string
  note?: string
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const fmt = (n: number) => Number(n.toFixed(2)).toString()

const C = {
  concrete: '#b9bec7',
  brick: '#c2603d',
  hebel: '#d4d8dc',
  batako: '#9ca3af',
  wood: '#c08a4b',
  plaster: '#e8e1d4',
  paint: '#7fb6d8',
  tile: '#ebe6dc',
  granite: '#8d929c',
  gypsum: '#f3f3ef',
  roof: '#b4533a',
  steel: '#9aa3ad',
  soil: '#8a6a4b',
  sand: '#dcc58c',
  stone: '#7d8087',
  green: '#86b36b',
}

export function buildSpec(item: AHSPItem, volume: number): ModelSpec {
  const n = item.name.toLowerCase()
  const u = item.unit.toLowerCase()
  const V = Math.max(volume, 0.01)
  const has = (...k: string[]) => k.some((x) => n.includes(x))

  if (has('bekisting')) {
    const hr = clamp(Math.sqrt(V) * 0.6, 1, 3)
    const wr = V / hr
    return {
      kind: 'formwork', w: Math.min(wr, 12), h: hr, d: 0.06, color: C.wood,
      title: 'Bekisting (cetakan beton)',
      dimsLabel: `${fmt(wr)} m × ${fmt(hr)} m = ${fmt(V)} m²`,
    }
  }

  if (has('pembesian')) {
    const L = clamp(V / 40, 1, 8)
    return {
      kind: 'rebar', w: 0.5, h: L, d: 0.5, color: C.steel,
      title: 'Rangka tulangan besi',
      dimsLabel: `${fmt(V)} kg ≈ ${fmt(V / 40)} m rangka kolom`,
      note: 'Ilustrasi: 1 m rangka ≈ 40 kg. Ukuran penampang diperbesar.',
    }
  }

  if (u === "m'") {
    const L = Math.min(V, 10)
    if (has('pagar')) {
      return { kind: 'fence', w: L, h: 2, d: 0.1, color: '#c9d1d9', title: 'Pagar seng sementara', dimsLabel: `${fmt(V)} m' × tinggi 2 m` }
    }
    if (has('bouwplank')) {
      return { kind: 'fence', w: L, h: 1, d: 0.1, color: C.wood, title: 'Bouwplank', dimsLabel: `${fmt(V)} m'` }
    }
    let color = C.concrete
    let title = 'Elemen linear'
    let sec = 0.11
    let vertical = false
    if (has('kolom praktis')) { title = 'Kolom praktis 11×11 cm'; vertical = true }
    else if (has('ring balok')) { title = 'Ring balok 10×15 cm'; sec = 0.12 }
    else if (has('plint')) { title = 'Plint lantai'; color = C.granite; sec = 0.08 }
    else if (has('list')) { title = 'List plafon'; color = C.gypsum; sec = 0.08 }
    else if (has('nok', 'bubungan')) { title = 'Nok / bubungan atap'; color = C.roof; sec = 0.15 }
    else if (has('benangan', 'sudut')) { title = 'Benangan sudut plesteran'; color = C.plaster; sec = 0.06 }
    const len = vertical ? Math.min(V, 4) : L
    const s = Math.max(sec, len * 0.07)
    return {
      kind: 'bar', w: vertical ? s : len, h: vertical ? len : s, d: s, color, vertical,
      title,
      dimsLabel: `${fmt(V)} m'`,
      note: 'Ukuran penampang diperbesar agar terlihat.',
    }
  }

  if (has('beton')) {
    const lean = has('lantai kerja', 'k-100')
    const t = lean ? 0.05 : 0.2
    const side = Math.sqrt(V / t)
    return {
      kind: 'slab', w: Math.min(side, 12), h: t, d: Math.min(side, 12), color: C.concrete,
      title: lean ? 'Lantai kerja beton' : 'Pelat beton',
      dimsLabel: `${fmt(side)} m × ${fmt(side)} m × ${fmt(t * 100)} cm = ${fmt(V)} m³`,
      note: 'Ilustrasi sebagai pelat; bentuk aktual bisa kolom/balok.',
    }
  }

  if (has('keramik', 'granit', 'homogenous', 'screed')) {
    const wallTile = has('keramik dinding')
    if (has('screed')) {
      const wr = Math.sqrt(V * 1.3)
      const dr = V / wr
      return { kind: 'slab', w: Math.min(wr, 12), h: 0.03, d: Math.min(dr, 12), color: '#b3b0a8', title: 'Screed / rabat lantai', dimsLabel: `${fmt(wr)} m × ${fmt(dr)} m = ${fmt(V)} m²` }
    }
    const granite = has('granit', 'homogenous')
    const tile: [number, number] = wallTile ? [0.25, 0.4] : granite ? [0.6, 0.6] : [0.4, 0.4]
    if (wallTile) {
      const hr = clamp(Math.sqrt(V) * 0.7, 1.2, 2.8)
      const wr = V / hr
      return { kind: 'tiles', w: Math.min(wr, 8), h: hr, d: 0.03, color: '#d9e6ea', tile, vertical: true, title: 'Keramik dinding', dimsLabel: `${fmt(wr)} m × ${fmt(hr)} m = ${fmt(V)} m²` }
    }
    const wr = Math.sqrt(V * 1.3)
    const dr = V / wr
    return {
      kind: 'tiles', w: Math.min(wr, 12), h: 0.03, d: Math.min(dr, 12), color: granite ? C.granite : C.tile, tile,
      title: granite ? 'Lantai granit / homogenous tile' : 'Lantai keramik',
      dimsLabel: `${fmt(wr)} m × ${fmt(dr)} m = ${fmt(V)} m²`,
    }
  }

  if (has('pengecatan')) {
    if (has('plafon')) {
      const wr = Math.sqrt(V * 1.3)
      return { kind: 'ceiling', w: Math.min(wr, 12), h: 0.03, d: Math.min(V / wr, 12), color: '#f4f1ff', title: 'Plafon dicat', dimsLabel: `${fmt(V)} m²` }
    }
    const hr = 3
    const wr = V / hr
    return {
      kind: 'split', w: Math.min(wr, 12), h: hr, d: 0.15, color: C.plaster, color2: has('eksterior') ? '#e0a96d' : C.paint,
      title: 'Pengecatan dinding', dimsLabel: `${fmt(wr)} m × ${fmt(hr)} m = ${fmt(V)} m²`,
      note: 'Sisi kanan menunjukkan area yang dicat.',
    }
  }

  if (has('plafon')) {
    const wr = Math.sqrt(V * 1.3)
    return { kind: 'ceiling', w: Math.min(wr, 12), h: 0.03, d: Math.min(V / wr, 12), color: C.gypsum, title: 'Plafon gypsum + rangka hollow', dimsLabel: `${fmt(V)} m²` }
  }

  if (has('plesteran', 'acian')) {
    const hr = 3
    const wr = V / hr
    return {
      kind: 'split', w: Math.min(wr, 12), h: hr, d: 0.15, color: C.brick, color2: has('acian') ? '#f2efe9' : C.plaster,
      title: has('acian') ? 'Acian dinding' : 'Plesteran dinding',
      dimsLabel: `${fmt(wr)} m × ${fmt(hr)} m = ${fmt(V)} m²`,
      note: 'Sisi kanan menunjukkan area yang diplester.',
    }
  }

  if (has('dinding', 'bata', 'batako')) {
    const hr = clamp(Math.sqrt(V) / 2, 2, 3.2)
    const wr = V / hr
    const hebel = has('ringan', 'hebel')
    const batako = has('batako')
    return {
      kind: 'brick', w: Math.min(wr, 12), h: hr, d: hebel ? 0.1 : 0.11,
      color: hebel ? C.hebel : batako ? C.batako : C.brick,
      tile: hebel ? [0.6, 0.2] : batako ? [0.4, 0.2] : [0.22, 0.07],
      title: hebel ? 'Dinding bata ringan (hebel)' : batako ? 'Dinding batako' : 'Dinding bata merah',
      dimsLabel: `${fmt(wr)} m × ${fmt(hr)} m = ${fmt(V)} m²`,
    }
  }

  if (has('atap', 'genteng')) {
    const frame = has('rangka')
    const s = clamp(Math.sqrt(V / 2) / 1.2, 1.5, 6)
    const len = V / (2 * s)
    return {
      kind: 'roof', w: 2 * s * Math.cos(Math.PI / 6), h: s * Math.sin(Math.PI / 6), d: Math.min(len, 12),
      color: frame ? C.steel : C.roof, frameOnly: frame,
      title: frame ? 'Rangka atap baja ringan' : 'Penutup atap genteng metal',
      dimsLabel: `${fmt(V)} m² (2 bidang, kemiringan 30°)`,
    }
  }

  if (has('urug', 'pemadatan', 'pembuangan')) {
    const t = 0.3
    const side = Math.sqrt(V / t)
    return {
      kind: 'fill', w: Math.min(side, 10), h: t, d: Math.min(side, 10), color: has('pasir') ? C.sand : C.soil,
      title: has('pasir') ? 'Urugan pasir' : 'Urugan / pemadatan tanah',
      dimsLabel: `${fmt(V)} m³ (ilustrasi tebal 30 cm)`,
    }
  }

  if (has('galian')) {
    const depth = has('2 meter') ? 2 : 1
    const area = V / depth
    const dr = Math.max(0.6, Math.sqrt(area / 4))
    const wr = area / dr
    return {
      kind: 'trench', w: Math.min(wr, 10), h: depth, d: dr, color: C.soil,
      title: `Galian tanah sedalam ${depth} m`,
      dimsLabel: `${fmt(wr)} m × ${fmt(dr)} m × ${depth} m = ${fmt(V)} m³`,
    }
  }

  if (has('pondasi', 'batu kosong', 'aanstamping')) {
    const L = V / 0.315
    const k = clamp((Math.min(L, 10) * 0.12) / 0.6, 1, 3)
    return {
      kind: 'footing', w: Math.min(L, 10), h: 0.7 * k, d: 0.6 * k, color: C.stone,
      title: 'Pondasi batu belah / batu kali',
      dimsLabel: `${fmt(V)} m³ ≈ ${fmt(L)} m pondasi menerus`,
      note: 'Penampang trapesium 30/60 × 70 cm (diperbesar bila perlu).',
    }
  }

  if (has('pembersihan')) {
    const side = Math.sqrt(V)
    return { kind: 'ground', w: Math.min(side, 12), h: 0.05, d: Math.min(side, 12), color: C.green, title: 'Pembersihan lapangan', dimsLabel: `${fmt(V)} m²` }
  }

  if (has('kantor sementara', 'direksi')) {
    const wr = Math.sqrt(V * 1.5)
    return { kind: 'hut', w: Math.min(wr, 10), h: 2.6, d: Math.min(V / wr, 10), color: '#d9c7a0', title: 'Direksi keet', dimsLabel: `${fmt(V)} m²` }
  }

  const side = Math.cbrt(V)
  return { kind: 'generic', w: side, h: side, d: side, color: C.concrete, title: item.name, dimsLabel: `${fmt(V)} ${item.unit}` }
}

/* ---------- helper: grid of instanced boxes (bata / keramik) ---------- */

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

interface GridProps {
  w: number
  h: number
  cell: [number, number]
  thick: number
  plane: 'xy' | 'xz'
  stagger?: boolean
  color: string
  jitter?: number
  x0?: number
  width?: number
}

export function InstancedGrid({ w, h, cell, thick, plane, stagger, color, jitter = 0.05, x0, width }: GridProps) {
  const xray = useContext(XRayContext)
  const highlight = useContext(HighlightContext)
  const ref = useRef<THREE.InstancedMesh>(null!)
  const spanW = width ?? w
  const cols = Math.max(1, Math.ceil(spanW / cell[0]))
  const rows = Math.max(1, Math.ceil(h / cell[1]))
  const cw = spanW / (stagger ? cols + 0.5 : cols)
  const ch = h / rows
  const count = cols * rows
  const startX = x0 ?? -w / 2

  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    const rnd = seeded(42)
    const dummy = new THREE.Object3D()
    const col = new THREE.Color()
    let i = 0
    for (let r = 0; r < rows; r++) {
      const off = stagger && r % 2 === 1 ? cw / 2 : 0
      for (let c = 0; c < cols; c++) {
        const x = startX + off + c * cw + cw / 2
        const gap = 0.94
        if (plane === 'xy') {
          dummy.position.set(x, r * ch + ch / 2, 0)
          dummy.scale.set(cw * gap, ch * gap, thick)
        } else {
          dummy.position.set(x, thick / 2, r * ch + ch / 2 - h / 2)
          dummy.scale.set(cw * gap, thick, ch * gap)
        }
        dummy.updateMatrix()
        m.setMatrixAt(i, dummy.matrix)
        col.set(color)
        col.offsetHSL(0, 0, (rnd() - 0.5) * jitter * 2)
        m.setColorAt(i, col)
        i++
      }
    }
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [rows, cols, cw, ch, thick, plane, stagger, color, jitter, startX, h])

  const emissiveColor =
    highlight === 'selected' ? '#2563eb' : highlight === 'hover' ? '#0ea5e9' : '#000000'
  const emissiveIntensity =
    highlight === 'selected' ? (xray ? 0.6 : 0.4) : highlight === 'hover' ? (xray ? 0.42 : 0.26) : 0

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} castShadow={!xray} receiveShadow={!xray}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial
        key={xray ? 'xray' : 'solid'}
        roughness={xray ? 0.3 : 0.85}
        emissive={emissiveColor}
        emissiveIntensity={emissiveIntensity}
        transparent={xray}
        opacity={xray ? 0.14 : 1}
        depthWrite={!xray}
      />
    </instancedMesh>
  )
}

// Single shared unit cube buffer reused by every <Box /> via scale to cut ~180 GPU geometries down to 1.
const UNIT_BOX_GEO = new THREE.BoxGeometry(1, 1, 1)

export function Box({ size, pos, color, rough = 0.8, rot }: { size: [number, number, number]; pos: [number, number, number]; color: string; rough?: number; rot?: [number, number, number] }) {
  const xray = useContext(XRayContext)
  const highlight = useContext(HighlightContext)
  const emissiveColor =
    highlight === 'selected' ? '#2563eb' : highlight === 'hover' ? '#0ea5e9' : '#000000'
  const emissiveIntensity =
    highlight === 'selected' ? (xray ? 0.6 : 0.4) : highlight === 'hover' ? (xray ? 0.42 : 0.26) : 0

  return (
    <mesh geometry={UNIT_BOX_GEO} position={pos} rotation={rot} scale={size} castShadow={!xray} receiveShadow={!xray}>
      <meshStandardMaterial
        key={xray ? 'xray' : 'solid'}
        color={xray ? '#cbd5e1' : color}
        roughness={xray ? 0.25 : rough}
        emissive={emissiveColor}
        emissiveIntensity={emissiveIntensity}
        transparent={xray}
        opacity={xray ? 0.17 : 1}
        depthWrite={!xray}
      />
    </mesh>
  )
}

/* ---------- models ---------- */

function BrickWall({ spec }: { spec: ModelSpec }) {
  const cell: [number, number] = [spec.tile![0] + 0.01, spec.tile![1] + 0.005]
  return (
    <group>
      <Box size={[spec.w, spec.h, spec.d * 0.85]} pos={[0, spec.h / 2, 0]} color="#d8d4cc" />
      <InstancedGrid w={spec.w} h={spec.h} cell={cell} thick={spec.d} plane="xy" stagger color={spec.color} />
    </group>
  )
}

function SplitWall({ spec }: { spec: ModelSpec }) {
  const half = spec.w * 0.55
  return (
    <group>
      <Box size={[spec.w, spec.h, 0.11]} pos={[0, spec.h / 2, 0]} color="#d8d4cc" />
      <InstancedGrid w={spec.w} h={spec.h} cell={[0.23, 0.075]} thick={0.11} plane="xy" stagger color={spec.color} width={spec.w - half} x0={-spec.w / 2} />
      <Box size={[half, spec.h, 0.15]} pos={[spec.w / 2 - half / 2, spec.h / 2, 0.02]} color={spec.color2 ?? C.plaster} rough={0.6} />
    </group>
  )
}

function Tiles({ spec }: { spec: ModelSpec }) {
  if (spec.vertical) {
    return (
      <group>
        <Box size={[spec.w, spec.h, 0.02]} pos={[0, spec.h / 2, -0.02]} color="#bcbcbc" />
        <InstancedGrid w={spec.w} h={spec.h} cell={spec.tile!} thick={spec.d} plane="xy" color={spec.color} jitter={0.03} />
      </group>
    )
  }
  return (
    <group>
      <Box size={[spec.w, 0.02, spec.d]} pos={[0, 0.01, 0]} color="#b8b4aa" />
      <InstancedGrid w={spec.w} h={spec.d} cell={spec.tile!} thick={spec.h} plane="xz" color={spec.color} jitter={0.025} />
    </group>
  )
}

function Ceiling({ spec }: { spec: ModelSpec }) {
  const y = 0.5
  const lines: number[] = []
  for (let x = -spec.w / 2 + 0.6; x < spec.w / 2; x += 0.6) lines.push(x)
  const lines2: number[] = []
  for (let z = -spec.d / 2 + 1.2; z < spec.d / 2; z += 1.2) lines2.push(z)
  return (
    <group>
      <Box size={[spec.w, 0.03, spec.d]} pos={[0, y, 0]} color={spec.color} rough={0.5} />
      {lines.map((x) => (
        <Box key={`a${x}`} size={[0.04, 0.04, spec.d]} pos={[x, y - 0.04, 0]} color={C.steel} rough={0.4} />
      ))}
      {lines2.map((z) => (
        <Box key={`b${z}`} size={[spec.w, 0.04, 0.04]} pos={[0, y - 0.08, z]} color={C.steel} rough={0.4} />
      ))}
    </group>
  )
}

function Roof({ spec }: { spec: ModelSpec }) {
  const ang = Math.PI / 6
  const s = spec.w / (2 * Math.cos(ang))
  const cx = (s * Math.cos(ang)) / 2
  const cy = (s * Math.sin(ang)) / 2
  const rafters: number[] = []
  for (let z = -spec.d / 2 + 0.3; z < spec.d / 2; z += 0.6) rafters.push(z)
  return (
    <group>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * cx, cy, 0]} rotation={[0, 0, -side * ang]}>
          {spec.frameOnly ? (
            <>
              {rafters.map((z) => (
                <Box key={z} size={[s, 0.07, 0.05]} pos={[0, 0, z]} color={C.steel} rough={0.4} />
              ))}
              {Array.from({ length: Math.ceil(s / 0.45) }, (_, i) => (
                <Box key={i} size={[0.03, 0.03, spec.d]} pos={[-s / 2 + 0.2 + i * 0.45, 0.05, 0]} color="#7b8590" rough={0.4} />
              ))}
            </>
          ) : (
            <Box size={[s, 0.05, spec.d]} pos={[0, 0, 0]} color={spec.color} rough={0.7} />
          )}
        </group>
      ))}
      <Box size={[0.12, 0.12, spec.d]} pos={[0, spec.h + 0.02, 0]} color={spec.frameOnly ? C.steel : '#8f3f2b'} />
    </group>
  )
}

function Trench({ spec }: { spec: ModelSpec }) {
  const m = 1.6
  const W = spec.w + m * 2
  const D = spec.d + m * 2
  const t = spec.h
  return (
    <group>
      <Box size={[W, t, m]} pos={[0, -t / 2, spec.d / 2 + m / 2]} color={C.soil} rough={1} />
      <Box size={[W, t, m]} pos={[0, -t / 2, -spec.d / 2 - m / 2]} color={C.soil} rough={1} />
      <Box size={[m, t, spec.d]} pos={[spec.w / 2 + m / 2, -t / 2, 0]} color={C.soil} rough={1} />
      <Box size={[m, t, spec.d]} pos={[-spec.w / 2 - m / 2, -t / 2, 0]} color={C.soil} rough={1} />
      <Box size={[spec.w, 0.05, spec.d]} pos={[0, -t - 0.02, 0]} color="#5b4430" rough={1} />
      <Box size={[W, 0.02, D]} pos={[0, 0.01, 0]} color={C.green} rough={1} rot={[0, 0, 0]} />
    </group>
  )
}

function Footing({ spec }: { spec: ModelSpec }) {
  const geo = useMemo(() => {
    const sh = new THREE.Shape()
    const b = spec.d / 2
    const t = b / 2
    sh.moveTo(-b, 0)
    sh.lineTo(b, 0)
    sh.lineTo(t, spec.h)
    sh.lineTo(-t, spec.h)
    sh.closePath()
    const g = new THREE.ExtrudeGeometry(sh, { depth: spec.w, bevelEnabled: false })
    g.translate(0, 0, -spec.w / 2)
    g.rotateY(Math.PI / 2)
    return g
  }, [spec.w, spec.h, spec.d])
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <meshStandardMaterial color={spec.color} roughness={0.95} flatShading />
    </mesh>
  )
}

function Rebar({ spec }: { spec: ModelSpec }) {
  const o = spec.w / 2 - 0.04
  const stirrups: number[] = []
  for (let y = 0.1; y < spec.h; y += 0.2) stirrups.push(y)
  return (
    <group>
      {[[-o, -o], [o, -o], [-o, o], [o, o]].map(([x, z], i) => (
        <mesh key={i} position={[x, spec.h / 2, z]} castShadow>
          <cylinderGeometry args={[0.025, 0.025, spec.h, 10]} />
          <meshStandardMaterial color="#6e7782" metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
      {stirrups.map((y) => (
        <group key={y} position={[0, y, 0]}>
          <Box size={[spec.w - 0.04, 0.02, 0.02]} pos={[0, 0, o]} color="#7b8590" rough={0.4} />
          <Box size={[spec.w - 0.04, 0.02, 0.02]} pos={[0, 0, -o]} color="#7b8590" rough={0.4} />
          <Box size={[0.02, 0.02, spec.w - 0.04]} pos={[o, 0, 0]} color="#7b8590" rough={0.4} />
          <Box size={[0.02, 0.02, spec.w - 0.04]} pos={[-o, 0, 0]} color="#7b8590" rough={0.4} />
        </group>
      ))}
    </group>
  )
}

function Formwork({ spec }: { spec: ModelSpec }) {
  const planks = Math.max(2, Math.round(spec.h / 0.22))
  const ph = spec.h / planks
  const battens: number[] = []
  for (let x = -spec.w / 2 + 0.3; x < spec.w / 2; x += 0.9) battens.push(x)
  return (
    <group>
      {Array.from({ length: planks }, (_, i) => (
        <Box key={i} size={[spec.w, ph * 0.95, 0.03]} pos={[0, i * ph + ph / 2, 0]} color={i % 2 ? '#c9965a' : '#b9833f'} />
      ))}
      {battens.map((x) => (
        <Box key={x} size={[0.06, spec.h, 0.05]} pos={[x, spec.h / 2, -0.04]} color="#8a5d2b" />
      ))}
    </group>
  )
}

function Fence({ spec }: { spec: ModelSpec }) {
  const posts: number[] = []
  for (let x = -spec.w / 2; x <= spec.w / 2 + 0.01; x += 2) posts.push(x)
  const ribs = Math.max(2, Math.round(spec.w / 0.18))
  const rw = spec.w / ribs
  return (
    <group>
      {posts.map((x) => (
        <Box key={x} size={[0.1, spec.h + 0.2, 0.1]} pos={[x, (spec.h + 0.2) / 2, 0]} color="#8a5d2b" />
      ))}
      {Array.from({ length: ribs }, (_, i) => (
        <Box key={i} size={[rw * 0.95, spec.h, 0.02]} pos={[-spec.w / 2 + i * rw + rw / 2, spec.h / 2 + 0.05, 0.06 + (i % 2) * 0.015]} color={spec.color} rough={0.35} />
      ))}
    </group>
  )
}

function Hut({ spec }: { spec: ModelSpec }) {
  return (
    <group>
      <Box size={[spec.w, spec.h, spec.d]} pos={[0, spec.h / 2, 0]} color={spec.color} />
      <Box size={[spec.w + 0.5, 0.1, spec.d + 0.5]} pos={[0, spec.h + 0.05, 0]} color="#9aa3ad" rough={0.4} />
      <Box size={[0.9, 1.9, 0.05]} pos={[0, 0.95, spec.d / 2 + 0.03]} color="#6b4a2b" />
    </group>
  )
}

export function Model({ spec }: { spec: ModelSpec }) {
  switch (spec.kind) {
    case 'slab':
    case 'fill':
      return <Box size={[spec.w, spec.h, spec.d]} pos={[0, spec.h / 2, 0]} color={spec.color} rough={spec.kind === 'fill' ? 1 : 0.9} />
    case 'bar':
      return <Box size={[spec.w, spec.h, spec.d]} pos={[0, spec.h / 2, 0]} color={spec.color} />
    case 'ground':
      return <Box size={[spec.w, spec.h, spec.d]} pos={[0, spec.h / 2, 0]} color={spec.color} rough={1} />
    case 'brick':
      return <BrickWall spec={spec} />
    case 'split':
      return <SplitWall spec={spec} />
    case 'tiles':
      return <Tiles spec={spec} />
    case 'ceiling':
      return <Ceiling spec={spec} />
    case 'roof':
      return <Roof spec={spec} />
    case 'trench':
      return <Trench spec={spec} />
    case 'footing':
      return <Footing spec={spec} />
    case 'rebar':
      return <Rebar spec={spec} />
    case 'formwork':
      return <Formwork spec={spec} />
    case 'fence':
      return <Fence spec={spec} />
    case 'hut':
      return <Hut spec={spec} />
    default:
      return <Box size={[spec.w, spec.h, spec.d]} pos={[0, spec.h / 2, 0]} color={spec.color} />
  }
}
