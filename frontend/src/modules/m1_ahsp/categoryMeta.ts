import {
  Box,
  BrickWall,
  ClipboardList,
  DoorOpen,
  Droplets,
  Hammer,
  Home,
  Landmark,
  LayoutGrid,
  Mountain,
  PaintRoller,
  Sparkles,
  Trees,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react'

export interface CategoryStyle {
  icon: LucideIcon
  bg: string
  text: string
  shortLabel: string
}

export function getCategoryStyle(category: string): CategoryStyle {
  const c = category.toLowerCase()
  if (c.includes('beton')) {
    return { icon: Box, bg: 'bg-blue-50', text: 'text-[#2563EB]', shortLabel: 'Beton' }
  }
  if (c.includes('dinding')) {
    return { icon: BrickWall, bg: 'bg-neutral-100', text: 'text-neutral-700', shortLabel: 'Dinding' }
  }
  if (c.includes('plester') || c.includes('acian')) {
    return { icon: Sparkles, bg: 'bg-neutral-100', text: 'text-neutral-700', shortLabel: 'Plester' }
  }
  if (c.includes('tanah')) {
    return { icon: Mountain, bg: 'bg-neutral-100', text: 'text-neutral-700', shortLabel: 'Tanah' }
  }
  if (c.includes('pondasi')) {
    return { icon: Landmark, bg: 'bg-neutral-100', text: 'text-neutral-700', shortLabel: 'Pondasi' }
  }
  if (c.includes('lantai') || c.includes('keramik')) {
    return { icon: LayoutGrid, bg: 'bg-neutral-100', text: 'text-neutral-700', shortLabel: 'Lantai' }
  }
  if (c.includes('cat') || c.includes('plafon')) {
    return { icon: PaintRoller, bg: 'bg-neutral-100', text: 'text-neutral-700', shortLabel: 'Finishing' }
  }
  if (c.includes('atap')) {
    return { icon: Home, bg: 'bg-neutral-100', text: 'text-neutral-700', shortLabel: 'Atap' }
  }
  if (c.includes('pintu') || c.includes('jendela')) {
    return { icon: DoorOpen, bg: 'bg-neutral-100', text: 'text-neutral-700', shortLabel: 'Pintu & Jendela' }
  }
  if (c.includes('elektrikal')) {
    return { icon: Zap, bg: 'bg-blue-50', text: 'text-[#2563EB]', shortLabel: 'Elektrikal' }
  }
  if (c.includes('plumbing') || c.includes('sanitair')) {
    return { icon: Droplets, bg: 'bg-blue-50', text: 'text-[#2563EB]', shortLabel: 'Plumbing' }
  }
  if (c.includes('eksterior') || c.includes('waterproofing')) {
    return { icon: Trees, bg: 'bg-neutral-100', text: 'text-neutral-700', shortLabel: 'Eksterior' }
  }
  if (c.includes('pembongkaran')) {
    return { icon: Hammer, bg: 'bg-amber-50', text: 'text-amber-700', shortLabel: 'Bongkaran' }
  }
  if (c.includes('besi') || c.includes('baja')) {
    return { icon: Wrench, bg: 'bg-slate-100', text: 'text-slate-700', shortLabel: 'Besi & Baja' }
  }
  return { icon: ClipboardList, bg: 'bg-neutral-100', text: 'text-neutral-700', shortLabel: 'Persiapan' }
}
