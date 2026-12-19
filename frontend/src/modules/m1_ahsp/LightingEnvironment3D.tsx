import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { Stars } from '@react-three/drei'
import * as THREE from 'three'
import type { EnvironmentSnapshot } from './lightingSimulation'

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  varying vec3 vWorldPos;
  void main() {
    float h = normalize(vWorldPos).y;
    vec3 col = h >= 0.0
      ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.58))
      : mix(uHorizon, uGround, pow(clamp(-h, 0.0, 1.0), 0.72));
    gl_FragColor = vec4(col, 1.0);
  }
`

interface LightingEnvironment3DProps {
  env: EnvironmentSnapshot
}

export function LightingEnvironment3D({ env }: LightingEnvironment3DProps) {
  const { gl } = useThree()

  const skyMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uZenith: { value: new THREE.Color(env.skyZenith) },
          uHorizon: { value: new THREE.Color(env.skyHorizon) },
          uGround: { value: new THREE.Color(env.skyGround) },
        },
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useEffect(() => {
    skyMaterial.uniforms.uZenith.value.set(env.skyZenith)
    skyMaterial.uniforms.uHorizon.value.set(env.skyHorizon)
    skyMaterial.uniforms.uGround.value.set(env.skyGround)
  }, [skyMaterial, env.skyZenith, env.skyHorizon, env.skyGround])

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = env.exposure
  }, [gl, env.exposure])

  useEffect(() => {
    return () => {
      skyMaterial.dispose()
    }
  }, [skyMaterial])

  const sunSkyPos: [number, number, number] = [
    env.sunPos[0] * 2.5,
    env.sunPos[1] * 2.5,
    env.sunPos[2] * 2.5,
  ]
  const moonSkyPos: [number, number, number] = [
    env.moonPos[0] * 2.5,
    env.moonPos[1] * 2.5,
    env.moonPos[2] * 2.5,
  ]

  return (
    <group>
      {/* Smooth 3-stop procedural sky dome */}
      <mesh material={skyMaterial} renderOrder={-10}>
        <sphereGeometry args={[95, 32, 20]} />
      </mesh>

      {/* Atmospheric fog blended seamlessly with sky horizon */}
      <fog attach="fog" args={[env.fogColor, env.fogNear, env.fogFar]} />

      {/* Sun visual orb + soft halo */}
      {env.sunVisible && (
        <group position={sunSkyPos}>
          <mesh>
            <sphereGeometry args={[2.8, 20, 20]} />
            <meshBasicMaterial color={env.sunColor} fog={false} />
          </mesh>
          <mesh>
            <sphereGeometry args={[6.2, 20, 20]} />
            <meshBasicMaterial
              color={env.sunColor}
              transparent
              opacity={0.18 + env.duskFactor * 0.14}
              depthWrite={false}
              fog={false}
            />
          </mesh>
        </group>
      )}

      {/* Moon visual orb + cool night halo */}
      {env.moonVisible && (
        <group position={moonSkyPos}>
          <mesh>
            <sphereGeometry args={[2.0, 20, 20]} />
            <meshBasicMaterial color="#e2e8f0" fog={false} />
          </mesh>
          <mesh>
            <sphereGeometry args={[4.4, 20, 20]} />
            <meshBasicMaterial
              color="#93c5fd"
              transparent
              opacity={0.16 * env.nightFactor}
              depthWrite={false}
              fog={false}
            />
          </mesh>
        </group>
      )}

      {/* Night starfield */}
      {env.starsOpacity > 0.05 && (
        <Stars
          radius={78}
          depth={25}
          count={1400}
          factor={3.2}
          saturation={0.1}
          fade
          speed={0.4}
        />
      )}

      {/* Physically balanced Light Rig */}
      <ambientLight intensity={env.ambientIntensity} color={env.hemiSky} />
      <hemisphereLight args={[env.hemiSky, env.hemiGround, env.hemiIntensity]} />
      <directionalLight
        position={env.keyPos}
        color={env.keyColor}
        intensity={env.keyIntensity}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-camera-near={1}
        shadow-camera-far={72}
      />
      <directionalLight
        position={env.fillPos}
        color={env.fillColor}
        intensity={env.fillIntensity}
      />
    </group>
  )
}
