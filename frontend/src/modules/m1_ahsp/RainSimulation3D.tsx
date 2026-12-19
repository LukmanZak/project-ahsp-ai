import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import {
  createSurfaceCollisionBox,
  getRoofGeometryParams,
  getSurfaceImpactYFast,
  RAIN_INTENSITY_META,
  type RainAnalyticsResult,
  type RainControlState,
  type WetZonePatch,
} from './rainSimulation'

export interface RainSimulation3DProps {
  W: number
  D: number
  stories: 1 | 2
  showUpperFloor: boolean
  showRoof: boolean
  hasPorch: boolean
  nightFactor: number
  rainState: RainControlState
  windAngleDeg: number
  analytics: RainAnalyticsResult
}

interface DropBuf {
  x: Float32Array
  y: Float32Array
  z: Float32Array
  speedMult: Float32Array
}

interface EaveBuf {
  x: Float32Array
  y: Float32Array
  z: Float32Array
  vy: Float32Array
  side: Int8Array
}

interface SplashBuf {
  x: Float32Array
  y: Float32Array
  z: Float32Array
  vx: Float32Array
  vy: Float32Array
  vz: Float32Array
  age: Float32Array
  maxAge: Float32Array
  cursor: number
}

interface RippleBuf {
  x: Float32Array
  y: Float32Array
  z: Float32Array
  age: Float32Array
  maxAge: Float32Array
  scale: Float32Array
  cursor: number
}

const HEATMAP_STYLE: Record<WetZonePatch['kind'], { color: string; opacity: number }> = {
  direct: { color: '#1d4ed8', opacity: 0.56 },
  tampias: { color: '#06b6d4', opacity: 0.5 },
  intrusion: { color: '#ef4444', opacity: 0.68 },
  dry: { color: '#10b981', opacity: 0.36 },
}

export function RainSimulation3D({
  W,
  D,
  stories,
  showUpperFloor,
  showRoof,
  hasPorch,
  nightFactor,
  rainState,
  windAngleDeg,
  analytics,
}: RainSimulation3DProps) {
  const meta = RAIN_INTENSITY_META[rainState.intensity]
  const roof = useMemo(
    () => getRoofGeometryParams(W, D, stories, showUpperFloor),
    [W, D, stories, showUpperFloor],
  )
  const collisionBox = useMemo(
    () => createSurfaceCollisionBox(W, D, stories, showUpperFloor, showRoof, hasPorch),
    [W, D, stories, showUpperFloor, showRoof, hasPorch],
  )
  const eavePorchBox = useMemo(
    () => createSurfaceCollisionBox(W, D, stories, showUpperFloor, false, true),
    [W, D, stories, showUpperFloor],
  )

  const spanX = W / 2 + 8.5
  const spanZ = D / 2 + 8.5
  const spawnTopMin = roof.baseY + roof.rise + 3.2
  const spawnTopSpan = 6.5

  // Velocity vector oriented with windAngleDeg (0° = wind FROM +Z toward -Z)
  const vel = useMemo(() => {
    const rad = (windAngleDeg * Math.PI) / 180
    const slantRad = (meta.slantDeg * Math.PI) / 180
    const horizSpeed = meta.fallSpeed * Math.tan(slantRad)
    const vx = -Math.sin(rad) * horizSpeed
    const vy = -meta.fallSpeed
    const vz = -Math.cos(rad) * horizSpeed
    const dir = new THREE.Vector3(vx, vy, vz).normalize()
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir)
    return { vx, vy, vz, quat }
  }, [windAngleDeg, meta.slantDeg, meta.fallSpeed])

  // Adaptive high-contrast colors so rain is clearly legible in Pagi/Siang AND Malam
  const colors = useMemo(() => {
    const nf = Math.max(0, Math.min(1, nightFactor))
    const dropColor = new THREE.Color('#3b5575').lerp(new THREE.Color('#bae6fd'), nf)
    const eaveColor = new THREE.Color('#365273').lerp(new THREE.Color('#e0f2fe'), nf)
    const splashColor = new THREE.Color('#335070').lerp(new THREE.Color('#e0f2fe'), nf)
    const rippleColor = new THREE.Color('#476b8f').lerp(new THREE.Color('#bae6fd'), nf)
    return {
      dropHex: `#${dropColor.getHexString()}`,
      eaveHex: `#${eaveColor.getHexString()}`,
      splashHex: `#${splashColor.getHexString()}`,
      rippleHex: `#${rippleColor.getHexString()}`,
      dropOpacity: 0.52 + nf * 0.14,
      eaveOpacity: rainState.hasGutters ? 0.36 : 0.68 + nf * 0.12,
    }
  }, [nightFactor, rainState.hasGutters])

  // Geometries & materials with clean unmount disposal
  const dropGeo = useMemo(
    () => new THREE.CylinderGeometry(meta.dropRadius * 0.55, meta.dropRadius, meta.dropLength, 4, 1),
    [meta.dropRadius, meta.dropLength],
  )
  const eaveGeo = useMemo(
    () => new THREE.CylinderGeometry(0.012, 0.018, 0.42, 4, 1),
    [],
  )
  const splashGeo = useMemo(() => new THREE.OctahedronGeometry(0.025, 0), [])
  const rippleGeo = useMemo(() => {
    const g = new THREE.RingGeometry(0.055, 0.088, 16)
    g.rotateX(-Math.PI / 2)
    return g
  }, [])

  useEffect(() => {
    return () => {
      dropGeo.dispose()
    }
  }, [dropGeo])

  useEffect(() => {
    return () => {
      eaveGeo.dispose()
      splashGeo.dispose()
      rippleGeo.dispose()
    }
  }, [eaveGeo, splashGeo, rippleGeo])

  // Particle buffers
  const dropsRef = useRef<DropBuf | null>(null)
  const eaveRef = useRef<EaveBuf | null>(null)
  const splashRef = useRef<SplashBuf | null>(null)
  const rippleRef = useRef<RippleBuf | null>(null)

  const dropMeshRef = useRef<THREE.InstancedMesh | null>(null)
  const eaveMeshRef = useRef<THREE.InstancedMesh | null>(null)
  const splashMeshRef = useRef<THREE.InstancedMesh | null>(null)
  const rippleMeshRef = useRef<THREE.InstancedMesh | null>(null)
  const lightningRef = useRef<THREE.DirectionalLight | null>(null)
  const lightningStateRef = useRef({ nextAt: 5.5, timer: 0, phase: 0 })
  const intrusionMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([])

  const dummy = useMemo(() => new THREE.Object3D(), [])
  const hiddenMatrix = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), [])

  // Initialize / re-initialize buffers whenever particle counts change
  useEffect(() => {
    const dc = meta.dropCount
    const dBuf: DropBuf = {
      x: new Float32Array(dc),
      y: new Float32Array(dc),
      z: new Float32Array(dc),
      speedMult: new Float32Array(dc),
    }
    for (let i = 0; i < dc; i++) {
      dBuf.x[i] = (Math.random() * 2 - 1) * spanX
      dBuf.z[i] = (Math.random() * 2 - 1) * spanZ
      dBuf.y[i] = Math.random() * (spawnTopMin + spawnTopSpan)
      dBuf.speedMult[i] = 0.85 + Math.random() * 0.35
    }
    dropsRef.current = dBuf

    const ec = meta.eaveCount
    const eBuf: EaveBuf = {
      x: new Float32Array(ec),
      y: new Float32Array(ec),
      z: new Float32Array(ec),
      vy: new Float32Array(ec),
      side: new Int8Array(ec),
    }
    for (let i = 0; i < ec; i++) {
      const side = i % 2 === 0 ? 1 : -1
      eBuf.side[i] = side
      eBuf.x[i] = (Math.random() - 0.5) * (roof.len - 0.15)
      eBuf.z[i] = side * (roof.half + 0.04)
      eBuf.y[i] = Math.random() * roof.baseY
      eBuf.vy[i] = 2.4 + Math.random() * 3.8
    }
    eaveRef.current = eBuf

    const sc = meta.splashCount
    const sBuf: SplashBuf = {
      x: new Float32Array(sc),
      y: new Float32Array(sc),
      z: new Float32Array(sc),
      vx: new Float32Array(sc),
      vy: new Float32Array(sc),
      vz: new Float32Array(sc),
      age: new Float32Array(sc),
      maxAge: new Float32Array(sc),
      cursor: 0,
    }
    for (let i = 0; i < sc; i++) {
      sBuf.age[i] = 1
      sBuf.maxAge[i] = 0.3
    }
    splashRef.current = sBuf

    const rc = meta.rippleCount
    const rBuf: RippleBuf = {
      x: new Float32Array(rc),
      y: new Float32Array(rc),
      z: new Float32Array(rc),
      age: new Float32Array(rc),
      maxAge: new Float32Array(rc),
      scale: new Float32Array(rc),
      cursor: 0,
    }
    for (let i = 0; i < rc; i++) {
      rBuf.age[i] = 1
      rBuf.maxAge[i] = 0.55
      rBuf.scale[i] = 1
    }
    rippleRef.current = rBuf
  }, [meta.dropCount, meta.eaveCount, meta.splashCount, meta.rippleCount, roof.half, roof.len, roof.baseY, spanX, spanZ, spawnTopMin, spawnTopSpan])

  const spawnSplash = (x: number, y: number, z: number, boost = 1) => {
    const sBuf = splashRef.current
    if (!sBuf) return
    const idx = sBuf.cursor
    sBuf.cursor = (idx + 1) % sBuf.x.length
    const ang = Math.random() * Math.PI * 2
    const horiz = (0.45 + Math.random() * 0.95) * boost
    sBuf.x[idx] = x
    sBuf.y[idx] = y + 0.02
    sBuf.z[idx] = z
    sBuf.vx[idx] = Math.cos(ang) * horiz
    sBuf.vy[idx] = (1.35 + Math.random() * 1.45) * boost
    sBuf.vz[idx] = Math.sin(ang) * horiz
    sBuf.age[idx] = 0
    sBuf.maxAge[idx] = 0.22 + Math.random() * 0.16
  }

  const spawnRipple = (x: number, y: number, z: number, big = false) => {
    const rBuf = rippleRef.current
    if (!rBuf) return
    const idx = rBuf.cursor
    rBuf.cursor = (idx + 1) % rBuf.x.length
    rBuf.x[idx] = x
    rBuf.y[idx] = y + 0.024
    rBuf.z[idx] = z
    rBuf.age[idx] = 0
    rBuf.maxAge[idx] = 0.42 + Math.random() * 0.34
    rBuf.scale[idx] = big ? 1.35 : 0.85 + Math.random() * 0.45
  }

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05)
    const elapsed = state.clock.elapsedTime

    // 1. Falling slanted rain streaks
    const dBuf = dropsRef.current
    const dMesh = dropMeshRef.current
    if (dBuf && dMesh) {
      const dc = dBuf.x.length
      for (let i = 0; i < dc; i++) {
        const sm = dBuf.speedMult[i]
        let x = dBuf.x[i] + vel.vx * sm * dt
        let y = dBuf.y[i] + vel.vy * sm * dt
        let z = dBuf.z[i] + vel.vz * sm * dt

        // Wrap horizontally to keep rain dense around house regardless of wind direction
        if (x > spanX) x -= spanX * 2
        else if (x < -spanX) x += spanX * 2
        if (z > spanZ) z -= spanZ * 2
        else if (z < -spanZ) z += spanZ * 2

        const impactY = getSurfaceImpactYFast(x, z, collisionBox)
        if (y <= impactY) {
          if (Math.abs(x) <= W / 2 + 5.2 && Math.abs(z) <= D / 2 + 6.2) {
            if (Math.random() < 0.42) spawnSplash(x, impactY, z, 0.9)
            if (impactY <= 0.6 && Math.random() < 0.32) spawnRipple(x, impactY, z, false)
          }
          x = (Math.random() * 2 - 1) * spanX
          z = (Math.random() * 2 - 1) * spanZ
          y = spawnTopMin + Math.random() * spawnTopSpan
        }

        dBuf.x[i] = x
        dBuf.y[i] = y
        dBuf.z[i] = z

        dummy.position.set(x, y, z)
        dummy.quaternion.copy(vel.quat)
        dummy.scale.set(1, sm * 0.95, 1)
        dummy.updateMatrix()
        dMesh.setMatrixAt(i, dummy.matrix)
      }
      dMesh.instanceMatrix.needsUpdate = true
    }

    // 2. Roof eave runoff curtains (tritisan) — suppressed sharply when gutters are ON
    const eBuf = eaveRef.current
    const eMesh = eaveMeshRef.current
    if (eBuf && eMesh) {
      const ec = eBuf.x.length
      const activeCount = showRoof
        ? rainState.hasGutters
          ? Math.max(12, Math.floor(ec * 0.12))
          : ec
        : 0
      const windDriftX = vel.vx * 0.22
      const windDriftZ = vel.vz * 0.22
      for (let i = 0; i < ec; i++) {
        if (i >= activeCount) {
          eMesh.setMatrixAt(i, hiddenMatrix)
          continue
        }
        let vy = eBuf.vy[i] + 9.2 * dt
        let y = eBuf.y[i] - vy * dt
        let x = eBuf.x[i] + windDriftX * dt
        let z = eBuf.z[i] + windDriftZ * dt
        const impactY =
          hasPorch &&
          eBuf.side[i] === 1 &&
          x >= -W / 2 &&
          x <= W / 2 &&
          z >= D / 2 &&
          z <= D / 2 + 2.4 &&
          (!showUpperFloor || stories === 1)
            ? getSurfaceImpactYFast(x, z, eavePorchBox)
            : 0.02

        if (y <= impactY) {
          if (Math.random() < (rainState.hasGutters ? 0.25 : 0.72)) {
            spawnSplash(x, impactY, z, rainState.hasGutters ? 0.6 : 1.15)
          }
          if (Math.random() < (rainState.hasGutters ? 0.22 : 0.55)) {
            spawnRipple(x, impactY, z, !rainState.hasGutters)
          }
          x = (Math.random() - 0.5) * (roof.len - 0.15)
          z = eBuf.side[i] * (roof.half + 0.04)
          y = roof.baseY - 0.05 - Math.random() * 0.35
          vy = 1.8 + Math.random() * 2.2
        }

        eBuf.x[i] = x
        eBuf.y[i] = y
        eBuf.z[i] = z
        eBuf.vy[i] = vy

        dummy.position.set(x, y, z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(rainState.hasGutters ? 0.7 : 1.0, Math.min(1.8, 0.75 + vy * 0.08), rainState.hasGutters ? 0.7 : 1.0)
        dummy.updateMatrix()
        eMesh.setMatrixAt(i, dummy.matrix)
      }
      eMesh.instanceMatrix.needsUpdate = true
    }

    // 3. Bouncing splash micro-droplets
    const sBuf = splashRef.current
    const sMesh = splashMeshRef.current
    if (sBuf && sMesh) {
      const sc = sBuf.x.length
      for (let i = 0; i < sc; i++) {
        const age = sBuf.age[i] + dt
        if (age >= sBuf.maxAge[i]) {
          sBuf.age[i] = sBuf.maxAge[i]
          sMesh.setMatrixAt(i, hiddenMatrix)
          continue
        }
        sBuf.age[i] = age
        sBuf.vy[i] -= 9.8 * dt
        sBuf.x[i] += sBuf.vx[i] * dt
        sBuf.y[i] += sBuf.vy[i] * dt
        sBuf.z[i] += sBuf.vz[i] * dt
        const life = 1 - age / sBuf.maxAge[i]
        dummy.position.set(sBuf.x[i], sBuf.y[i], sBuf.z[i])
        dummy.rotation.set(0, 0, 0)
        const s = 0.55 + life * 1.15
        dummy.scale.set(s, s, s)
        dummy.updateMatrix()
        sMesh.setMatrixAt(i, dummy.matrix)
      }
      sMesh.instanceMatrix.needsUpdate = true
    }

    // 4. Expanding ground/terrace/balcony puddle ripples
    const rBuf = rippleRef.current
    const rMesh = rippleMeshRef.current
    if (rBuf && rMesh) {
      const rc = rBuf.x.length
      for (let i = 0; i < rc; i++) {
        const age = rBuf.age[i] + dt
        if (age >= rBuf.maxAge[i]) {
          rBuf.age[i] = rBuf.maxAge[i]
          rMesh.setMatrixAt(i, hiddenMatrix)
          continue
        }
        rBuf.age[i] = age
        const p = age / rBuf.maxAge[i]
        const s = (0.35 + p * 2.5) * rBuf.scale[i]
        dummy.position.set(rBuf.x[i], rBuf.y[i], rBuf.z[i])
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(s, 1, s)
        dummy.updateMatrix()
        rMesh.setMatrixAt(i, dummy.matrix)
      }
      rMesh.instanceMatrix.needsUpdate = true
    }

    // 5. Pulse heatmap intrusion risk patches softly
    if (rainState.wetMode === 'heatmap') {
      const pulse = 0.52 + Math.sin(elapsed * 4.2) * 0.2
      for (const mat of intrusionMatRefs.current) {
        if (mat) mat.opacity = pulse
      }
    }

    // 6. Subtle storm lightning double-flicker
    const lLight = lightningRef.current
    if (lLight) {
      if (!meta.hasLightning) {
        lLight.intensity = 0
      } else {
        const ls = lightningStateRef.current
        if (ls.phase === 0) {
          ls.nextAt -= dt
          lLight.intensity = 0
          if (ls.nextAt <= 0) {
            ls.phase = 1
            ls.timer = 0
          }
        } else {
          ls.timer += dt
          if (ls.timer < 0.085) lLight.intensity = 2.6
          else if (ls.timer < 0.145) lLight.intensity = 0.15
          else if (ls.timer < 0.215) lLight.intensity = 1.45
          else {
            lLight.intensity = 0
            ls.phase = 0
            ls.nextAt = 6.5 + Math.random() * 4.5
          }
        }
      }
    }
  })

  // Reset intrusion material refs array cleanly before render
  intrusionMatRefs.current = []

  const gutterY = roof.baseY - 0.05
  const gutterZ = roof.half + 0.04
  const downspoutH = Math.max(0.5, gutterY)

  return (
    <group name="rain-simulation-3d">
      {/* Storm lightning directional flash */}
      <directionalLight
        ref={lightningRef}
        position={[12, 24, 10]}
        color="#e0f2fe"
        intensity={0}
      />

      {/* Falling slanted raindrops */}
      <instancedMesh
        ref={dropMeshRef}
        args={[dropGeo, undefined, meta.dropCount]}
        frustumCulled={false}
      >
        <meshBasicMaterial
          color={colors.dropHex}
          transparent
          opacity={colors.dropOpacity}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Roof eave runoff curtains (tritisan) */}
      <instancedMesh
        ref={eaveMeshRef}
        args={[eaveGeo, undefined, meta.eaveCount]}
        frustumCulled={false}
      >
        <meshBasicMaterial
          color={colors.eaveHex}
          transparent
          opacity={colors.eaveOpacity}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Bouncing splash micro-droplets */}
      <instancedMesh
        ref={splashMeshRef}
        args={[splashGeo, undefined, meta.splashCount]}
        frustumCulled={false}
      >
        <meshBasicMaterial
          color={colors.splashHex}
          transparent
          opacity={0.78}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Expanding ground & balcony puddle ripples */}
      <instancedMesh
        ref={rippleMeshRef}
        args={[rippleGeo, undefined, meta.rippleCount]}
        frustumCulled={false}
      >
        <meshBasicMaterial
          color={colors.rippleHex}
          transparent
          opacity={0.55}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </instancedMesh>

      {/* Visible minimalist Roof Gutters & Downspouts when hasGutters is ON */}
      {showRoof && rainState.hasGutters && (
        <group name="rain-gutters">
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[0, gutterY, side * gutterZ]}
              rotation={[0, 0, Math.PI / 2]}
            >
              <cylinderGeometry args={[0.075, 0.075, roof.len + 0.08, 12, 1, false, 0, Math.PI]} />
              <meshStandardMaterial color="#334155" roughness={0.42} metalness={0.55} />
            </mesh>
          ))}
          {(
            [
              [-roof.len / 2 + 0.14, gutterZ - 0.08],
              [roof.len / 2 - 0.14, gutterZ - 0.08],
              [-roof.len / 2 + 0.14, -gutterZ + 0.08],
              [roof.len / 2 - 0.14, -gutterZ + 0.08],
            ] as Array<[number, number]>
          ).map(([dx, dz], idx) => (
            <group key={idx} position={[dx, downspoutH / 2, dz]}>
              <mesh>
                <cylinderGeometry args={[0.042, 0.042, downspoutH, 10]} />
                <meshStandardMaterial color="#475569" roughness={0.38} metalness={0.45} />
              </mesh>
              <mesh position={[0, -downspoutH / 2 + 0.04, 0]}>
                <boxGeometry args={[0.18, 0.05, 0.18]} />
                <meshStandardMaterial color="#1e293b" roughness={0.5} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* Wet Surfaces & Tampias Overlay */}
      <group name="rain-wet-zones">
        {analytics.patches.map((patch) => {
          const isHoriz = patch.orientation === 'horizontal'
          const rotation: [number, number, number] = isHoriz
            ? [-Math.PI / 2, 0, 0]
            : patch.orientation === 'wall-x'
              ? [0, Math.PI / 2, 0]
              : [0, 0, 0]

          if (rainState.wetMode === 'realistic') {
            if (patch.kind === 'dry') return null

            if (patch.kind === 'intrusion') {
              return (
                <group key={patch.id} position={patch.pos}>
                  <mesh rotation={[-Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[patch.size[0], patch.size[1]]} />
                    <meshStandardMaterial
                      color="#0f172a"
                      roughness={0.05}
                      metalness={0.45}
                      transparent
                      opacity={0.48}
                      depthWrite={false}
                      polygonOffset
                      polygonOffsetFactor={-2}
                    />
                  </mesh>
                  {/* Subtle amber-red warning edge for water entering open doorway/window */}
                  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
                    <ringGeometry args={[Math.min(patch.size[0], patch.size[1]) * 0.46, Math.min(patch.size[0], patch.size[1]) * 0.54, 24]} />
                    <meshBasicMaterial
                      color="#ef4444"
                      transparent
                      opacity={0.72}
                      depthWrite={false}
                    />
                  </mesh>
                </group>
              )
            }

            if (!isHoriz) {
              return (
                <mesh key={patch.id} position={patch.pos} rotation={rotation}>
                  <planeGeometry args={[patch.size[0], patch.size[1]]} />
                  <meshStandardMaterial
                    color="#1e293b"
                    roughness={0.28}
                    metalness={0.12}
                    transparent
                    opacity={0.14 + patch.wetness * 0.16}
                    side={THREE.DoubleSide}
                    depthWrite={false}
                    polygonOffset
                    polygonOffsetFactor={-1}
                  />
                </mesh>
              )
            }

            return (
              <mesh key={patch.id} position={patch.pos} rotation={rotation}>
                <planeGeometry args={[patch.size[0], patch.size[1]]} />
                <meshStandardMaterial
                  color={patch.kind === 'direct' ? '#0f172a' : '#1e293b'}
                  roughness={patch.kind === 'direct' ? 0.06 : 0.14}
                  metalness={patch.kind === 'direct' ? 0.38 : 0.24}
                  transparent
                  opacity={
                    patch.kind === 'direct'
                      ? 0.26 + patch.wetness * 0.24
                      : 0.18 + patch.wetness * 0.2
                  }
                  depthWrite={false}
                  polygonOffset
                  polygonOffsetFactor={-2}
                />
              </mesh>
            )
          }

          // Heatmap Analysis Mode (Peta Basah)
          const style = HEATMAP_STYLE[patch.kind]
          return (
            <mesh key={patch.id} position={patch.pos} rotation={rotation}>
              <planeGeometry args={[patch.size[0], patch.size[1]]} />
              <meshBasicMaterial
                ref={
                  patch.kind === 'intrusion'
                    ? (mat) => {
                        intrusionMatRefs.current.push(mat)
                      }
                    : undefined
                }
                color={style.color}
                transparent
                opacity={
                  isHoriz
                    ? style.opacity * (patch.kind === 'dry' ? 1 : 0.72 + patch.wetness * 0.28)
                    : 0.26 + patch.wetness * 0.24
                }
                side={THREE.DoubleSide}
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={-2}
              />
            </mesh>
          )
        })}
      </group>
    </group>
  )
}
