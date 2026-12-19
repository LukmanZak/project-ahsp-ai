import * as THREE from 'three'

export type TimePresetId = 'morning' | 'noon' | 'sunset' | 'night'
export type CompassHeading = 'N' | 'E' | 'S' | 'W'
export type LampKelvin = 'warm' | 'neutral' | 'cool'

export type LightZoneId =
  | 'exterior'
  | 'f1_living'
  | 'f1_kitchen'
  | 'f1_bed1'
  | 'f1_bed2'
  | 'f1_bath1'
  | 'f2_lounge'
  | 'f2_master'
  | 'f2_bed3'
  | 'f2_bath2'

export interface LightZoneMeta {
  id: LightZoneId
  label: string
  shortLabel: string
  floor: 0 | 1 | 2
  watts: number
  points: number
}

export const LIGHT_ZONES: LightZoneMeta[] = [
  { id: 'exterior', label: 'Eksterior & Taman', shortLabel: 'Teras & Taman', floor: 0, watts: 40, points: 4 },
  { id: 'f1_living', label: 'Lt.1 Ruang Keluarga', shortLabel: 'R. Keluarga', floor: 1, watts: 12, points: 1 },
  { id: 'f1_kitchen', label: 'Lt.1 Dapur & Makan', shortLabel: 'Dapur & Makan', floor: 1, watts: 12, points: 1 },
  { id: 'f1_bed1', label: 'Lt.1 Kamar Tidur 1', shortLabel: 'Kamar 1', floor: 1, watts: 12, points: 1 },
  { id: 'f1_bed2', label: 'Lt.1 Kamar Tidur 2', shortLabel: 'Kamar 2', floor: 1, watts: 12, points: 1 },
  { id: 'f1_bath1', label: 'Lt.1 Kamar Mandi', shortLabel: 'K. Mandi Lt.1', floor: 1, watts: 9, points: 1 },
  { id: 'f2_lounge', label: 'Lt.2 R. Santai & Tangga', shortLabel: 'R. Santai Lt.2', floor: 2, watts: 24, points: 2 },
  { id: 'f2_master', label: 'Lt.2 Kamar Utama', shortLabel: 'Kamar Utama', floor: 2, watts: 12, points: 1 },
  { id: 'f2_bed3', label: 'Lt.2 Kamar Tidur 3', shortLabel: 'Kamar 3', floor: 2, watts: 12, points: 1 },
  { id: 'f2_bath2', label: 'Lt.2 Kamar Mandi', shortLabel: 'K. Mandi Lt.2', floor: 2, watts: 9, points: 1 },
]

export const TIME_PRESETS: Array<{ id: TimePresetId; label: string; hour: number }> = [
  { id: 'morning', label: 'Pagi', hour: 6.75 },
  { id: 'noon', label: 'Siang', hour: 12.5 },
  { id: 'sunset', label: 'Sore', hour: 17.6 },
  { id: 'night', label: 'Malam', hour: 21.0 },
]

export const COMPASS_DEG: Record<CompassHeading, number> = {
  N: 0,
  E: 90,
  S: 180,
  W: 270,
}

export const COMPASS_OPTIONS: Array<{ id: CompassHeading; label: string; title: string }> = [
  { id: 'N', label: 'U', title: 'Menghadap Utara (Matahari Timur → Barat)' },
  { id: 'E', label: 'T', title: 'Menghadap Timur (Matahari pagi langsung ke fasad)' },
  { id: 'S', label: 'S', title: 'Menghadap Selatan' },
  { id: 'W', label: 'B', title: 'Menghadap Barat (Matahari sore langsung ke fasad)' },
]

export const LAMP_KELVIN_META: Record<
  LampKelvin,
  { label: string; kelvin: string; color: string; emissive: string; hex: string }
> = {
  warm: { label: 'Warm', kelvin: '3000K', color: '#ffcf87', emissive: '#f59e0b', hex: '#ffcf87' },
  neutral: { label: 'Neutral', kelvin: '4000K', color: '#fff1d6', emissive: '#fde68a', hex: '#fff1d6' },
  cool: { label: 'Cool', kelvin: '6500K', color: '#e0f2fe', emissive: '#bae6fd', hex: '#e0f2fe' },
}

export interface LightingControlState {
  hour: number
  compass: CompassHeading
  autoDusk: boolean
  masterOn: boolean
  zones: Record<LightZoneId, boolean>
  kelvin: LampKelvin
  brightness: number
}

export interface HouseLightingConfig {
  nightFactor: number
  duskFactor: number
  lampColor: string
  lampEmissive: string
  lampBrightness: number
  activeZones: Record<LightZoneId, boolean>
}

export interface EnvironmentSnapshot {
  keyPos: [number, number, number]
  keyColor: string
  keyIntensity: number
  hemiSky: string
  hemiGround: string
  hemiIntensity: number
  fillPos: [number, number, number]
  fillColor: string
  fillIntensity: number
  ambientIntensity: number
  skyZenith: string
  skyHorizon: string
  skyGround: string
  fogColor: string
  fogNear: number
  fogFar: number
  sunPos: [number, number, number]
  sunVisible: boolean
  sunColor: string
  moonPos: [number, number, number]
  moonVisible: boolean
  starsOpacity: number
  nightFactor: number
  duskFactor: number
  exposure: number
  gridCellColor: string
  gridSectionColor: string
  contactShadowOpacity: number
}

export function createAllZones(value = true): Record<LightZoneId, boolean> {
  return {
    exterior: value,
    f1_living: value,
    f1_kitchen: value,
    f1_bed1: value,
    f1_bed2: value,
    f1_bath1: value,
    f2_lounge: value,
    f2_master: value,
    f2_bed3: value,
    f2_bath2: value,
  }
}

export function createDefaultLightingState(): LightingControlState {
  return {
    hour: 12.5,
    compass: 'N',
    autoDusk: true,
    masterOn: false,
    zones: createAllZones(true),
    kelvin: 'warm',
    brightness: 0.85,
  }
}

export function isDuskOrNight(hour: number): boolean {
  const h = ((hour % 24) + 24) % 24
  return h < 6.0 || h >= 17.25
}

export function formatClockHour(hour: number): string {
  const hNorm = ((hour % 24) + 24) % 24
  const totalMin = Math.round(hNorm * 60) % (24 * 60)
  const hh = Math.floor(totalMin / 60)
  const mm = totalMin % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function getActiveTimePreset(hour: number): TimePresetId {
  const h = ((hour % 24) + 24) % 24
  if (h >= 5.0 && h < 10.0) return 'morning'
  if (h >= 10.0 && h < 15.5) return 'noon'
  if (h >= 15.5 && h < 19.0) return 'sunset'
  return 'night'
}

export function resolveHouseLighting(
  state: LightingControlState,
  env: EnvironmentSnapshot,
): HouseLightingConfig {
  const meta = LAMP_KELVIN_META[state.kelvin]
  const activeZones = createAllZones(false)
  for (const z of LIGHT_ZONES) {
    activeZones[z.id] = state.masterOn && state.zones[z.id]
  }
  return {
    nightFactor: env.nightFactor,
    duskFactor: env.duskFactor,
    lampColor: meta.color,
    lampEmissive: meta.emissive,
    lampBrightness: state.brightness,
    activeZones,
  }
}

export function createFallbackHouseLighting(sunset: boolean): HouseLightingConfig {
  return {
    nightFactor: sunset ? 0.55 : 0.0,
    duskFactor: sunset ? 0.85 : 0.0,
    lampColor: '#fde68a',
    lampEmissive: '#fbbf24',
    lampBrightness: sunset ? 0.9 : 0.55,
    activeZones: createAllZones(sunset),
  }
}

interface EnvKeyframe {
  h: number
  sunColor: string
  sunInt: number
  hemiSky: string
  hemiGround: string
  hemiInt: number
  fillColor: string
  fillInt: number
  ambOrbit: number
  ambFps: number
  skyZenith: string
  skyHorizon: string
  skyGround: string
  fogColor: string
  nightFactor: number
  duskFactor: number
  exposure: number
  gridCell: string
  gridSection: string
  shadowOp: number
}

const KEYFRAMES: EnvKeyframe[] = [
  {
    h: 0.0,
    sunColor: '#93c5fd',
    sunInt: 0.2,
    hemiSky: '#1e3a5f',
    hemiGround: '#0b1120',
    hemiInt: 0.12,
    fillColor: '#60a5fa',
    fillInt: 0.08,
    ambOrbit: 0.025,
    ambFps: 0.04,
    skyZenith: '#020617',
    skyHorizon: '#0b1222',
    skyGround: '#050810',
    fogColor: '#0b1222',
    nightFactor: 1.0,
    duskFactor: 0.0,
    exposure: 1.06,
    gridCell: '#1e293b',
    gridSection: '#334155',
    shadowOp: 0.14,
  },
  {
    h: 4.75,
    sunColor: '#818cf8',
    sunInt: 0.28,
    hemiSky: '#1e293b',
    hemiGround: '#0f172a',
    hemiInt: 0.25,
    fillColor: '#6366f1',
    fillInt: 0.16,
    ambOrbit: 0.06,
    ambFps: 0.08,
    skyZenith: '#0b1120',
    skyHorizon: '#1e293b',
    skyGround: '#0f172a',
    fogColor: '#1e293b',
    nightFactor: 0.92,
    duskFactor: 0.18,
    exposure: 1.0,
    gridCell: '#334155',
    gridSection: '#475569',
    shadowOp: 0.2,
  },
  {
    h: 5.85,
    sunColor: '#fdba74',
    sunInt: 0.95,
    hemiSky: '#fed7aa',
    hemiGround: '#334155',
    hemiInt: 0.48,
    fillColor: '#93c5fd',
    fillInt: 0.28,
    ambOrbit: 0.12,
    ambFps: 0.2,
    skyZenith: '#1e3a8a',
    skyHorizon: '#fb923c',
    skyGround: '#475569',
    fogColor: '#d6a488',
    nightFactor: 0.35,
    duskFactor: 0.9,
    exposure: 1.06,
    gridCell: '#64748b',
    gridSection: '#94a3b8',
    shadowOp: 0.28,
  },
  {
    h: 6.75,
    sunColor: '#ffd8a8',
    sunInt: 1.55,
    hemiSky: '#e0f2fe',
    hemiGround: '#cbd5e1',
    hemiInt: 0.72,
    fillColor: '#bae6fd',
    fillInt: 0.34,
    ambOrbit: 0.16,
    ambFps: 0.28,
    skyZenith: '#3b82f6',
    skyHorizon: '#fde6c4',
    skyGround: '#d6dde6',
    fogColor: '#e8e4dc',
    nightFactor: 0.08,
    duskFactor: 0.42,
    exposure: 1.1,
    gridCell: '#cbd5e1',
    gridSection: '#94a3b8',
    shadowOp: 0.32,
  },
  {
    h: 9.25,
    sunColor: '#fff8e7',
    sunInt: 1.72,
    hemiSky: '#f0f9ff',
    hemiGround: '#cbd5e1',
    hemiInt: 0.85,
    fillColor: '#e0f2fe',
    fillInt: 0.38,
    ambOrbit: 0.18,
    ambFps: 0.3,
    skyZenith: '#2563eb',
    skyHorizon: '#dbeafe',
    skyGround: '#e2e8f0',
    fogColor: '#dce8f5',
    nightFactor: 0.0,
    duskFactor: 0.0,
    exposure: 1.08,
    gridCell: '#cbd5e1',
    gridSection: '#94a3b8',
    shadowOp: 0.35,
  },
  {
    h: 12.5,
    sunColor: '#fffef8',
    sunInt: 1.85,
    hemiSky: '#ffffff',
    hemiGround: '#cbd5e1',
    hemiInt: 0.9,
    fillColor: '#e0f2fe',
    fillInt: 0.36,
    ambOrbit: 0.18,
    ambFps: 0.32,
    skyZenith: '#1d4ed8',
    skyHorizon: '#e0f2fe',
    skyGround: '#e2e8f0',
    fogColor: '#e2eef8',
    nightFactor: 0.0,
    duskFactor: 0.0,
    exposure: 1.05,
    gridCell: '#cbd5e1',
    gridSection: '#94a3b8',
    shadowOp: 0.36,
  },
  {
    h: 15.75,
    sunColor: '#ffeed2',
    sunInt: 1.7,
    hemiSky: '#eff6ff',
    hemiGround: '#cbd5e1',
    hemiInt: 0.78,
    fillColor: '#bae6fd',
    fillInt: 0.34,
    ambOrbit: 0.16,
    ambFps: 0.28,
    skyZenith: '#2563eb',
    skyHorizon: '#fef3c7',
    skyGround: '#cbd5e1',
    fogColor: '#e6e4de',
    nightFactor: 0.0,
    duskFactor: 0.15,
    exposure: 1.08,
    gridCell: '#cbd5e1',
    gridSection: '#94a3b8',
    shadowOp: 0.34,
  },
  {
    h: 17.6,
    sunColor: '#fdba74',
    sunInt: 1.45,
    hemiSky: '#fde6c4',
    hemiGround: '#475569',
    hemiInt: 0.56,
    fillColor: '#93c5fd',
    fillInt: 0.34,
    ambOrbit: 0.14,
    ambFps: 0.22,
    skyZenith: '#334155',
    skyHorizon: '#e5a373',
    skyGround: '#475569',
    fogColor: '#c9a68b',
    nightFactor: 0.36,
    duskFactor: 0.92,
    exposure: 1.04,
    gridCell: '#64748b',
    gridSection: '#94a3b8',
    shadowOp: 0.26,
  },
  {
    h: 18.6,
    sunColor: '#93c5fd',
    sunInt: 0.44,
    hemiSky: '#334155',
    hemiGround: '#1e293b',
    hemiInt: 0.22,
    fillColor: '#818cf8',
    fillInt: 0.16,
    ambOrbit: 0.05,
    ambFps: 0.08,
    skyZenith: '#0f172a',
    skyHorizon: '#4c1d95',
    skyGround: '#1e293b',
    fogColor: '#282346',
    nightFactor: 0.85,
    duskFactor: 0.55,
    exposure: 1.05,
    gridCell: '#334155',
    gridSection: '#475569',
    shadowOp: 0.18,
  },
  {
    h: 19.6,
    sunColor: '#93c5fd',
    sunInt: 0.2,
    hemiSky: '#1e3a5f',
    hemiGround: '#0b1120',
    hemiInt: 0.12,
    fillColor: '#60a5fa',
    fillInt: 0.08,
    ambOrbit: 0.025,
    ambFps: 0.04,
    skyZenith: '#020617',
    skyHorizon: '#0b1222',
    skyGround: '#050810',
    fogColor: '#0b1222',
    nightFactor: 1.0,
    duskFactor: 0.0,
    exposure: 1.06,
    gridCell: '#1e293b',
    gridSection: '#334155',
    shadowOp: 0.14,
  },
  {
    h: 24.0,
    sunColor: '#93c5fd',
    sunInt: 0.2,
    hemiSky: '#1e3a5f',
    hemiGround: '#0b1120',
    hemiInt: 0.12,
    fillColor: '#60a5fa',
    fillInt: 0.08,
    ambOrbit: 0.025,
    ambFps: 0.04,
    skyZenith: '#020617',
    skyHorizon: '#0b1222',
    skyGround: '#050810',
    fogColor: '#0b1222',
    nightFactor: 1.0,
    duskFactor: 0.0,
    exposure: 1.06,
    gridCell: '#1e293b',
    gridSection: '#334155',
    shadowOp: 0.14,
  },
]

const _cA = new THREE.Color()
const _cB = new THREE.Color()

function lerpHex(a: string, b: string, t: number): string {
  _cA.set(a)
  _cB.set(b)
  _cA.lerp(_cB, t)
  return `#${_cA.getHexString()}`
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function rotateY(x: number, y: number, z: number, deg: number): [number, number, number] {
  const rad = (deg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return [x * cos + z * sin, y, -x * sin + z * cos]
}

export function computeEnvironmentSnapshot(
  rawHour: number,
  compass: CompassHeading,
  isFps: boolean,
  rainFactor = 0,
): EnvironmentSnapshot {
  const hour = ((rawHour % 24) + 24) % 24

  let k0 = KEYFRAMES[0]
  let k1 = KEYFRAMES[KEYFRAMES.length - 1]
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (hour >= KEYFRAMES[i].h && hour <= KEYFRAMES[i + 1].h) {
      k0 = KEYFRAMES[i]
      k1 = KEYFRAMES[i + 1]
      break
    }
  }
  const span = Math.max(0.0001, k1.h - k0.h)
  const t = Math.min(1, Math.max(0, (hour - k0.h) / span))

  const compassDeg = COMPASS_DEG[compass]

  // Tropical solar arc: sunrise East (+X) at 05:50, zenith near 12:15, sunset West (-X) at 18:10
  const dayStart = 5.6
  const dayEnd = 18.4
  const isDayArc = hour >= dayStart && hour <= dayEnd
  const dayFrac = (hour - dayStart) / (dayEnd - dayStart)
  const sunElevRad = isDayArc ? Math.sin(dayFrac * Math.PI) * ((76 * Math.PI) / 180) : -0.25
  const sunAzX = Math.cos(dayFrac * Math.PI) * 26 // +26 East -> -26 West
  const sunR = 28
  const sunRawX = isDayArc ? sunAzX : -20
  const sunRawY = isDayArc ? Math.max(1.8, Math.sin(sunElevRad) * sunR) : -6
  const sunRawZ = isDayArc ? 7.5 + Math.sin(dayFrac * Math.PI) * 4.5 : 8
  const sunPos = rotateY(sunRawX, sunRawY, sunRawZ, compassDeg)

  // Moon positioned gracefully at night (~42° elevation) casting soft moonlight shadows
  const nightFrac = hour >= 18 ? (hour - 18) / 12 : (hour + 6) / 12
  const moonAngle = nightFrac * Math.PI
  const moonRawX = Math.cos(moonAngle) * 22
  const moonRawY = Math.max(8, Math.sin(moonAngle) * 22 + 4)
  const moonRawZ = -10 + Math.cos(moonAngle) * 8
  const moonPos = rotateY(moonRawX, moonRawY, moonRawZ, compassDeg)

  const nightFactor = lerp(k0.nightFactor, k1.nightFactor, t)
  const useMoonAsKey = !isDayArc || nightFactor > 0.72
  const keyPos = useMoonAsKey ? moonPos : sunPos
  const fillPos = rotateY(-keyPos[0] * 0.45, Math.max(6, Math.abs(keyPos[1]) * 0.5), -keyPos[2] * 0.45, 0)

  const baseStarsOpacity = Math.max(0, Math.min(1, (nightFactor - 0.35) / 0.55))
  const rf = Math.max(0, Math.min(1, rainFactor))

  const baseKeyColor = lerpHex(k0.sunColor, k1.sunColor, t)
  const baseKeyIntensity = lerp(k0.sunInt, k1.sunInt, t)
  const baseHemiSky = lerpHex(k0.hemiSky, k1.hemiSky, t)
  const baseHemiGround = lerpHex(k0.hemiGround, k1.hemiGround, t)
  const baseHemiIntensity = lerp(k0.hemiInt, k1.hemiInt, t)
  const baseSkyZenith = lerpHex(k0.skyZenith, k1.skyZenith, t)
  const baseSkyHorizon = lerpHex(k0.skyHorizon, k1.skyHorizon, t)
  const baseSkyGround = lerpHex(k0.skyGround, k1.skyGround, t)
  const baseFogColor = lerpHex(k0.fogColor, k1.fogColor, t)
  const baseFogNear = lerp(28, 22, nightFactor)
  const baseFogFar = lerp(88, 66, nightFactor)
  const baseShadowOp = lerp(k0.shadowOp, k1.shadowOp, t)

  const overcastZenith = lerpHex('#475569', '#090f1d', nightFactor)
  const overcastHorizon = lerpHex('#94a3b8', '#152036', nightFactor)
  const overcastGround = lerpHex('#64748b', '#0a101d', nightFactor)
  const overcastFog = lerpHex('#94a3b8', '#111b2e', nightFactor)
  const isDay = nightFactor < 0.5

  return {
    keyPos,
    keyColor: rf > 0 ? lerpHex(baseKeyColor, '#cbd5e1', rf * 0.65) : baseKeyColor,
    keyIntensity: rf > 0 ? baseKeyIntensity * (1 - rf * 0.58) : baseKeyIntensity,
    hemiSky: rf > 0 ? lerpHex(baseHemiSky, overcastHorizon, rf * 0.7) : baseHemiSky,
    hemiGround: rf > 0 ? lerpHex(baseHemiGround, overcastGround, rf * 0.6) : baseHemiGround,
    hemiIntensity: rf > 0 ? lerp(baseHemiIntensity, isDay ? 0.55 : 0.2, rf * 0.5) : baseHemiIntensity,
    fillPos,
    fillColor: lerpHex(k0.fillColor, k1.fillColor, t),
    fillIntensity: lerp(k0.fillInt, k1.fillInt, t),
    ambientIntensity: isFps ? lerp(k0.ambFps, k1.ambFps, t) : lerp(k0.ambOrbit, k1.ambOrbit, t),
    skyZenith: rf > 0 ? lerpHex(baseSkyZenith, overcastZenith, rf * 0.82) : baseSkyZenith,
    skyHorizon: rf > 0 ? lerpHex(baseSkyHorizon, overcastHorizon, rf * 0.82) : baseSkyHorizon,
    skyGround: rf > 0 ? lerpHex(baseSkyGround, overcastGround, rf * 0.82) : baseSkyGround,
    fogColor: rf > 0 ? lerpHex(baseFogColor, overcastFog, rf * 0.82) : baseFogColor,
    fogNear: rf > 0 ? lerp(baseFogNear, 14, rf * 0.65) : baseFogNear,
    fogFar: rf > 0 ? lerp(baseFogFar, 44, rf * 0.6) : baseFogFar,
    sunPos,
    sunVisible: isDayArc && nightFactor < 0.7 && rf < 0.35,
    sunColor: baseKeyColor,
    moonPos,
    moonVisible: nightFactor > 0.48 && rf < 0.75,
    starsOpacity: baseStarsOpacity * (1 - rf * 0.9),
    nightFactor,
    duskFactor: lerp(k0.duskFactor, k1.duskFactor, t),
    exposure: lerp(k0.exposure, k1.exposure, t),
    gridCellColor: lerpHex(k0.gridCell, k1.gridCell, t),
    gridSectionColor: lerpHex(k0.gridSection, k1.gridSection, t),
    contactShadowOpacity: rf > 0 ? baseShadowOp * (1 - rf * 0.45) : baseShadowOp,
  }
}

export function mapFpsZoneToLightZone(zoneName: string): LightZoneId {
  const z = zoneName.toLowerCase()
  if (z.includes('lantai 2')) {
    if (z.includes('kamar utama')) return 'f2_master'
    if (z.includes('kamar tidur 3')) return 'f2_bed3'
    if (z.includes('kamar mandi')) return 'f2_bath2'
    if (z.includes('balkon')) return 'exterior'
    return 'f2_lounge'
  }
  if (z.includes('tangga')) return 'f2_lounge'
  if (z.includes('kamar tidur 1')) return 'f1_bed1'
  if (z.includes('kamar tidur 2')) return 'f1_bed2'
  if (z.includes('kamar mandi')) return 'f1_bath1'
  if (z.includes('dapur')) return 'f1_kitchen'
  if (z.includes('ruang keluarga')) return 'f1_living'
  return 'exterior'
}

export function computeActiveLightingPower(
  state: LightingControlState,
  stories: 1 | 2,
): { activePoints: number; totalPoints: number; activeWatts: number } {
  let activePoints = 0
  let totalPoints = 0
  let activeWatts = 0
  for (const z of LIGHT_ZONES) {
    if (stories === 1 && z.floor === 2) continue
    totalPoints += z.points
    if (state.masterOn && state.zones[z.id]) {
      activePoints += z.points
      activeWatts += Math.round(z.watts * state.brightness)
    }
  }
  return { activePoints, totalPoints, activeWatts }
}
