import { useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import type { PreviewRow } from '../m1_ahsp/Preview3DModal'
import { buildConfig, getFootprint, House, type StageId } from '../m1_ahsp/HouseScene3D'

export interface OverviewHeroCanvasProps {
  effectiveRows: PreviewRow[]
}

export default function OverviewHeroCanvas({ effectiveRows }: OverviewHeroCanvasProps) {
  const cfg = useMemo(() => buildConfig(effectiveRows), [effectiveRows])
  const stories = cfg.defaultStories
  const { W, D } = useMemo(() => getFootprint(cfg.floorArea, stories), [cfg.floorArea, stories])

  const allStagesVisible = (id: StageId) => cfg.stageCounts[id] > 0
  const maxSide = Math.max(W, D)
  const isTwoStory = stories === 2
  const camMult = isTwoStory ? 1.25 : 1.0
  const cameraPos: [number, number, number] = [
    (maxSide * 1.38 + 3.2) * camMult,
    (maxSide * 0.72 + 2.6) * (isTwoStory ? 1.28 : 1.0),
    (maxSide * 1.52 + 3.4) * camMult,
  ]
  const targetY = isTwoStory ? 2.6 : 1.35

  return (
    <Canvas
      key={`hero-${W.toFixed(1)}-${D.toFixed(1)}-${stories}`}
      shadows
      dpr={[1, 1.5]}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      camera={{ position: cameraPos, fov: 36 }}
    >
      <hemisphereLight args={['#ffffff', '#d4d4d8', 0.9]} />
      <directionalLight
        position={[12, 18, 10]}
        color="#fffdf8"
        intensity={1.55}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={15}
        shadow-camera-bottom={-15}
      />
      <directionalLight position={[-8, 6, -8]} color="#e0f2fe" intensity={0.35} />

      <House
        W={W}
        D={D}
        stories={stories}
        cfg={cfg}
        visible={allStagesVisible}
        viewLayer="full"
        sunset={false}
      />

      <ContactShadows
        key={`hero-cs-${stories}`}
        frames={1}
        resolution={256}
        position={[0, -0.34, 0.45]}
        opacity={0.26}
        scale={32}
        blur={2.5}
        far={12}
      />
      <OrbitControls
        makeDefault
        enableZoom={false}
        enablePan={false}
        autoRotate
        autoRotateSpeed={0.55}
        target={[0, targetY, 0.25]}
        maxPolarAngle={Math.PI / 2.08}
        minPolarAngle={Math.PI / 4.2}
      />
    </Canvas>
  )
}
