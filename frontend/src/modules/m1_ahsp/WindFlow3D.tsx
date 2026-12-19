import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { AirflowStream, WindSimulationResult } from './windSimulation'

interface WindFlow3DProps {
  W: number
  D: number
  stories: 1 | 2
  result: WindSimulationResult
  speedMs: number
  nightFactor?: number
  xrayMode?: boolean
}

interface BuiltStream {
  stream: AirflowStream
  curve: THREE.CatmullRomCurve3
  tubeGeo: THREE.TubeGeometry
  particlesPerStream: number
}

// High-contrast daytime palette (vivid against bright morning/noon sky)
const DAY_INLET = new THREE.Color('#0055ff')
const DAY_MID = new THREE.Color('#047857')
const DAY_OUTLET = new THREE.Color('#c2410c')
const DAY_DRAFT_OUT = new THREE.Color('#dc2626')
const DAY_EXTERIOR = new THREE.Color('#1d4ed8')

// Luminous nighttime palette (crisp against dark navy sky)
const NIGHT_INLET = new THREE.Color('#38bdf8')
const NIGHT_MID = new THREE.Color('#2dd4bf')
const NIGHT_OUTLET = new THREE.Color('#fb923c')
const NIGHT_DRAFT_OUT = new THREE.Color('#f87171')
const NIGHT_EXTERIOR = new THREE.Color('#93c5fd')

function colorAlongStream(
  kind: AirflowStream['kind'],
  t: number,
  isDark: boolean,
  out: THREE.Color,
): THREE.Color {
  if (kind === 'exterior') {
    return out.copy(isDark ? NIGHT_EXTERIOR : DAY_EXTERIOR)
  }
  const cIn = isDark ? NIGHT_INLET : DAY_INLET
  const cMid = isDark ? NIGHT_MID : DAY_MID
  const cEnd =
    kind === 'direct_draft'
      ? isDark
        ? NIGHT_DRAFT_OUT
        : DAY_DRAFT_OUT
      : isDark
        ? NIGHT_OUTLET
        : DAY_OUTLET
  if (t < 0.5) {
    return out.copy(cIn).lerp(cMid, t * 2)
  }
  return out.copy(cMid).lerp(cEnd, (t - 0.5) * 2)
}

function buildColoredTube(
  curve: THREE.CatmullRomCurve3,
  kind: AirflowStream['kind'],
  radius: number,
  isDark: boolean,
): THREE.TubeGeometry {
  const segs = kind === 'exterior' ? 28 : 38
  const radial = 6
  const geo = new THREE.TubeGeometry(curve, segs, radius, radial, false)
  const posAttr = geo.getAttribute('position')
  const colors = new Float32Array(posAttr.count * 3)
  const tmpCol = new THREE.Color()
  const ringVerts = radial + 1

  for (let i = 0; i < posAttr.count; i++) {
    const segIdx = Math.floor(i / ringVerts)
    const t = Math.min(1, Math.max(0, segIdx / segs))
    colorAlongStream(kind, t, isDark, tmpCol)
    colors[i * 3] = tmpCol.r
    colors[i * 3 + 1] = tmpCol.g
    colors[i * 3 + 2] = tmpCol.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geo
}

function normalToQuat(n: [number, number, number]): THREE.Quaternion {
  const q = new THREE.Quaternion()
  const from = new THREE.Vector3(0, 0, 1)
  const to = new THREE.Vector3(n[0], n[1], n[2]).normalize()
  q.setFromUnitVectors(from, to)
  return q
}

export function WindFlow3D({
  W,
  D,
  result,
  speedMs,
  nightFactor = 0,
  xrayMode = true,
}: WindFlow3DProps) {
  const isDark = nightFactor >= 0.45
  const instRef = useRef<THREE.InstancedMesh>(null)
  const compassRef = useRef<THREE.Group>(null)
  const portalGroupRef = useRef<THREE.Group>(null)
  const timeRef = useRef(0)

  const builtStreams = useMemo<BuiltStream[]>(() => {
    return result.streams
      .filter((s) => s.points.length >= 2)
      .map((stream) => {
        const vecs = stream.points.map(([x, y, z]) => new THREE.Vector3(x, y, z))
        const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.45)
        const radius =
          stream.kind === 'direct_draft'
            ? 0.072
            : stream.kind === 'stack'
              ? 0.052
              : stream.kind === 'cross'
                ? 0.044
                : 0.036
        const particlesPerStream =
          stream.kind === 'direct_draft'
            ? 7
            : stream.kind === 'exterior'
              ? 4
              : 5
        return {
          stream,
          curve,
          tubeGeo: buildColoredTube(curve, stream.kind, radius, isDark),
          particlesPerStream,
        }
      })
  }, [result.streams, isDark])

  const totalParticles = useMemo(
    () => builtStreams.reduce((acc, b) => acc + b.particlesPerStream, 0),
    [builtStreams],
  )

  // Sleek elongated cone pointing toward +Z so Object3D.lookAt aligns tip with tangent
  const arrowGeo = useMemo(() => {
    const geo = new THREE.ConeGeometry(0.075, 0.34, 6)
    geo.rotateX(Math.PI / 2)
    return geo
  }, [])

  const arrowMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        vertexColors: false,
        transparent: true,
        opacity: 1.0,
        depthWrite: false,
      }),
    [],
  )

  const dummy = useMemo(() => new THREE.Object3D(), [])
  const ptTmp = useMemo(() => new THREE.Vector3(), [])
  const tanTmp = useMemo(() => new THREE.Vector3(), [])
  const lookTmp = useMemo(() => new THREE.Vector3(), [])
  const colTmp = useMemo(() => new THREE.Color(), [])

  useEffect(() => {
    return () => {
      builtStreams.forEach((b) => b.tubeGeo.dispose())
    }
  }, [builtStreams])

  useEffect(() => {
    return () => {
      arrowGeo.dispose()
      arrowMat.dispose()
    }
  }, [arrowGeo, arrowMat])

  useFrame((_, dt) => {
    const delta = Math.min(0.05, dt)
    timeRef.current += delta

    const mesh = instRef.current
    if (mesh && totalParticles > 0) {
      let idx = 0
      const baseRate = 0.085 + speedMs * 0.042
      for (const b of builtStreams) {
        const rate = baseRate * b.stream.speedFactor
        const scaleBase =
          b.stream.kind === 'direct_draft'
            ? 1.28
            : b.stream.kind === 'exterior'
              ? 0.85
              : 1.0
        for (let p = 0; p < b.particlesPerStream; p++) {
          const t = ((timeRef.current * rate + p / b.particlesPerStream) % 1 + 1) % 1
          b.curve.getPointAt(t, ptTmp)
          b.curve.getTangentAt(t, tanTmp)
          dummy.position.copy(ptTmp)
          lookTmp.copy(ptTmp).add(tanTmp)
          dummy.lookAt(lookTmp)
          const edgeFade = Math.min(1, Math.min(t * 7, (1 - t) * 7))
          const sc = scaleBase * (0.35 + 0.65 * edgeFade)
          dummy.scale.set(sc, sc, sc * (b.stream.kind === 'direct_draft' ? 1.35 : 1.0))
          dummy.updateMatrix()
          mesh.setMatrixAt(idx, dummy.matrix)
          colorAlongStream(b.stream.kind, t, isDark, colTmp)
          mesh.setColorAt(idx, colTmp)
          idx++
        }
      }
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }

    // Subtle pulsing on inlet/outlet portal rings
    if (portalGroupRef.current) {
      const pulse = 1 + Math.sin(timeRef.current * 4.2) * 0.06
      portalGroupRef.current.children.forEach((child) => {
        child.scale.set(pulse, pulse, 1)
      })
    }

    // Gentle floating motion for exterior wind arrow
    if (compassRef.current) {
      compassRef.current.position.y = 0.72 + Math.sin(timeRef.current * 2.5) * 0.08
    }
  })

  // Position big external wind indicator arrow on the windward yard edge
  const arrowDist = Math.max(W, D) * 0.62 + 3.8
  const arrowPos: [number, number, number] = [
    result.windFromVec[0] * arrowDist,
    0.72,
    result.windFromVec[2] * arrowDist,
  ]
  const arrowQuat = useMemo(
    () => normalToQuat(result.flowDirVec),
    [result.flowDirVec],
  )

  return (
    <group>
      {/* Translucent gradient streamline tubes */}
      {builtStreams.map((b) => (
        <mesh key={b.stream.id} geometry={b.tubeGeo}>
          <meshBasicMaterial
            vertexColors
            transparent
            opacity={
              b.stream.kind === 'direct_draft'
                ? isDark
                  ? 0.72
                  : 0.88
                : b.stream.kind === 'exterior'
                  ? xrayMode
                    ? isDark
                      ? 0.28
                      : 0.38
                    : isDark
                      ? 0.44
                      : 0.56
                  : isDark
                    ? 0.54
                    : 0.72
            }
            depthWrite={false}
          />
        </mesh>
      ))}

      {/* Animated directional darts along every streamline (single draw call) */}
      {totalParticles > 0 && (
        <instancedMesh
          key={`wind-inst-${totalParticles}`}
          ref={instRef}
          args={[arrowGeo, arrowMat, totalParticles]}
          frustumCulled={false}
        />
      )}

      {/* Inlet / Outlet / Blocked portal rings on real house openings */}
      <group ref={portalGroupRef}>
        {result.openings.map((op) => {
          const isWindwardBlocked = op.role === 'blocked' && op.pressureScore > 0.35
          if (op.role === 'blocked' && !isWindwardBlocked) return null
          const color =
            op.role === 'inlet'
              ? isDark
                ? '#38bdf8'
                : '#0055ff'
              : op.role === 'outlet' || op.role === 'venturi'
                ? isDark
                  ? '#fb923c'
                  : '#c2410c'
                : '#e11d48'
          const quat = normalToQuat(op.outwardNormal)
          const r = op.isDoor ? 0.32 : 0.21
          const p: [number, number, number] = [
            op.pos[0] + op.outwardNormal[0] * 0.16,
            op.pos[1],
            op.pos[2] + op.outwardNormal[2] * 0.16,
          ]
          return (
            <group key={`portal-${op.id}`} position={p} quaternion={quat}>
              {op.role === 'blocked' ? (
                <>
                  <mesh rotation={[0, 0, Math.PI / 4]}>
                    <boxGeometry args={[0.3, 0.036, 0.02]} />
                    <meshBasicMaterial color={color} transparent opacity={0.8} depthWrite={false} />
                  </mesh>
                  <mesh rotation={[0, 0, -Math.PI / 4]}>
                    <boxGeometry args={[0.3, 0.036, 0.02]} />
                    <meshBasicMaterial color={color} transparent opacity={0.8} depthWrite={false} />
                  </mesh>
                </>
              ) : (
                <mesh>
                  <ringGeometry args={[r * 0.83, r, 24]} />
                  <meshBasicMaterial
                    color={color}
                    side={THREE.DoubleSide}
                    transparent
                    opacity={0.82}
                    depthWrite={false}
                  />
                </mesh>
              )}
            </group>
          )
        })}
      </group>

      {/* Large windward ground arrow indicator */}
      <group ref={compassRef} position={arrowPos} quaternion={arrowQuat}>
        <mesh position={[0, 0, -0.7]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.1, 0.1, 1.35, 12]} />
          <meshStandardMaterial
            color={isDark ? '#38bdf8' : '#0055ff'}
            emissive={isDark ? '#0284c7' : '#0033aa'}
            emissiveIntensity={0.45}
          />
        </mesh>
        <mesh position={[0, 0, 0.25]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.3, 0.72, 16]} />
          <meshStandardMaterial
            color={isDark ? '#7dd3fc' : '#0284c7'}
            emissive={isDark ? '#0ea5e9' : '#0044cc'}
            emissiveIntensity={0.55}
          />
        </mesh>
      </group>
    </group>
  )
}
