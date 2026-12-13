import {
  Box,
  BrickWall,
  ClipboardList,
  Home,
  Landmark,
  LayoutGrid,
  Mountain,
  PaintRoller,
  Sparkles,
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
    return { icon: Box, bg: 'bg-blue-50', text: 'text-blue-600', shortLabel: 'Beton' }
  }
  if (c.includes('dinding')) {
    return { icon: BrickWall, bg: 'bg-orange-50', text: 'text-orange-600', shortLabel: 'Dinding' }
  }
  if (c.includes('plester') || c.includes('acian')) {
    return { icon: Sparkles, bg: 'bg-amber-50', text: 'text-amber-600', shortLabel: 'Plester' }
  }
  if (c.includes('tanah')) {
    return { icon: Mountain, bg: 'bg-stone-100', text: 'text-stone-600', shortLabel: 'Tanah' }
  }
  if (c.includes('pondasi')) {
    return { icon: Landmark, bg: 'bg-slate-100', text: 'text-slate-700', shortLabel: 'Pondasi' }
  }
  if (c.includes('lantai') || c.includes('keramik')) {
    return { icon: LayoutGrid, bg: 'bg-teal-50', text: 'text-teal-600', shortLabel: 'Lantai' }
  }
  if (c.includes('cat') || c.includes('plafon')) {
    return { icon: PaintRoller, bg: 'bg-violet-50', text: 'text-violet-600', shortLabel: 'Finishing' }
  }
  if (c.includes('atap')) {
    return { icon: Home, bg: 'bg-sky-50', text: 'text-sky-600', shortLabel: 'Atap' }
  }
  return { icon: ClipboardList, bg: 'bg-slate-100', text: 'text-slate-600', shortLabel: 'Persiapan' }
}
