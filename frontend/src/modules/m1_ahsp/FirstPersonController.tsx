import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import {
  BASE_Y,
  buildFloorColliders,
  type Collider2D,
  EYE_HEIGHT_CROUCH,
  EYE_HEIGHT_STAND,
  FLOOR1_Y,
  FLOOR2_Y,
  FPS_FOV,
  getHouseLayoutMetrics,
  getRoomPresets,
  getZoneName,
  PLAYER_RADIUS,
} from './houseLayout'

import type { InspectableElementId } from './costInspector'

export type DoorId = 'main' | 'backTerrace' | 'balcony' | 'backBalcony'

export interface FpsHudState {
  zone: string
  floor: 1 | 2
  crouched: boolean
  nearDoor: DoorId | null
  aimedElement: InspectableElementId | null
}

interface FirstPersonControllerProps {
  W: number
  D: number
  stories: 1 | 2
  hasWalls: boolean
  tiled: boolean
  mainDoorOpen: boolean
  backTerraceDoorOpen: boolean
  balconyDoorOpen: boolean
  backBalconyDoorOpen: boolean
  teleportTarget: { id: string; seq: number } | null
  touchMoveRef: MutableRefObject<{ forward: number; right: number }>
  onLockChange: (locked: boolean) => void
  onHudUpdate: (hud: FpsHudState) => void
  onToggleDoor: (door: DoorId) => void
  onInspectElement?: (el: InspectableElementId) => void
  inspectEnabled?: boolean
  mepOnlyInspect?: boolean
  onToggleXRay?: () => void
  onToggleRoomLight?: () => void
  onToggleAllLights?: () => void
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

function separateCircleColliders(
  px: number,
  pz: number,
  refX: number,
  refZ: number,
  radius: number,
  colliders: Collider2D[],
): [number, number] {
  let x = px
  let z = pz

  // Multiple relaxation passes ensure corners never pop the player across thin walls
  for (let iter = 0; iter < 4; iter++) {
    for (const c of colliders) {
      const closestX = clamp(x, c.minX, c.maxX)
      const closestZ = clamp(z, c.minZ, c.maxZ)
      const dx = x - closestX
      const dz = z - closestZ
      const distSq = dx * dx + dz * dz

      if (distSq >= radius * radius) continue

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq)
        const push = radius - dist
        x += (dx / dist) * push
        z += (dz / dist) * push
      } else {
        // Center is inside collider — push strictly toward previous safe side (never opposite!)
        const penLeft = Math.abs(x - c.minX)
        const penRight = Math.abs(c.maxX - x)
        const penTop = Math.abs(z - c.minZ)
        const penBot = Math.abs(c.maxZ - z)

        const preferX =
          refX < (c.minX + c.maxX) / 2 ? c.minX - radius : c.maxX + radius
        const preferZ =
          refZ < (c.minZ + c.maxZ) / 2 ? c.minZ - radius : c.maxZ + radius
        const minPenX = Math.min(penLeft, penRight)
        const minPenZ = Math.min(penTop, penBot)

        if (minPenX < minPenZ) {
          x = preferX
        } else {
          z = preferZ
        }
      }
    }
  }

  return [x, z]
}

function resolveMovementSubstepped(
  targetX: number,
  targetZ: number,
  prevX: number,
  prevZ: number,
  radius: number,
  colliders: Collider2D[],
): [number, number] {
  const totalDx = targetX - prevX
  const totalDz = targetZ - prevZ
  const totalDist = Math.hypot(totalDx, totalDz)
  const steps = Math.max(1, Math.ceil(totalDist / 0.045))

  let cx = prevX
  let cz = prevZ

  for (let s = 1; s <= steps; s++) {
    const stepPrevX = cx
    const stepPrevZ = cz
    const nextStepX = prevX + (totalDx * s) / steps
    const nextStepZ = prevZ + (totalDz * s) / steps
    ;[cx, cz] = separateCircleColliders(nextStepX, nextStepZ, stepPrevX, stepPrevZ, radius, colliders)
  }

  return [cx, cz]
}

export function FirstPersonController({
  W,
  D,
  stories,
  hasWalls,
  tiled,
  mainDoorOpen,
  backTerraceDoorOpen,
  balconyDoorOpen,
  backBalconyDoorOpen,
  teleportTarget,
  touchMoveRef,
  onLockChange,
  onHudUpdate,
  onToggleDoor,
  onInspectElement,
  inspectEnabled = false,
  mepOnlyInspect = false,
  onToggleXRay,
  onToggleRoomLight,
  onToggleAllLights,
}: FirstPersonControllerProps) {
  const { camera, gl, scene } = useThree()
  const metrics = useMemo(() => getHouseLayoutMetrics(W, D, stories), [W, D, stories])
  const presets = useMemo(() => getRoomPresets(W, D, stories), [W, D, stories])

  const playerRef = useRef({
    x: presets[0].x,
    z: presets[0].z,
    y: FLOOR1_Y + EYE_HEIGHT_STAND,
    yaw: presets[0].yaw,
    pitch: -0.02,
    floor: 1 as 1 | 2,
    crouched: false,
    onStairs: false,
    bobPhase: 0,
  })

  const keysRef = useRef<Set<string>>(new Set())
  const dragRef = useRef({ down: false, lastX: 0, lastY: 0, moved: 0, pointerType: 'mouse' })
  const lastHudRef = useRef<FpsHudState | null>(null)
  const nearDoorRef = useRef<DoorId | null>(null)
  const aimedElementRef = useRef<InspectableElementId | null>(null)
  const aimTimerRef = useRef(0)
  const raycasterRef = useRef<THREE.Raycaster | null>(null)
  const centerVecRef = useRef<THREE.Vector2 | null>(null)
  const toggleDoorCbRef = useRef(onToggleDoor)
  toggleDoorCbRef.current = onToggleDoor
  const inspectCbRef = useRef(onInspectElement)
  inspectCbRef.current = onInspectElement
  const inspectEnabledRef = useRef(inspectEnabled)
  inspectEnabledRef.current = inspectEnabled
  const mepOnlyRef = useRef(mepOnlyInspect)
  mepOnlyRef.current = mepOnlyInspect
  const toggleXRayCbRef = useRef(onToggleXRay)
  toggleXRayCbRef.current = onToggleXRay
  const toggleRoomLightCbRef = useRef(onToggleRoomLight)
  toggleRoomLightCbRef.current = onToggleRoomLight
  const toggleAllLightsCbRef = useRef(onToggleAllLights)
  toggleAllLightsCbRef.current = onToggleAllLights

  // Configure FPS perspective projection on mount
  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = FPS_FOV
      camera.near = 0.08
      camera.far = 160
      camera.updateProjectionMatrix()
    }
    camera.rotation.order = 'YXZ'
    const p = playerRef.current
    camera.position.set(p.x, p.y, p.z)
    camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ')

    return () => {
      if (document.pointerLockElement === gl.domElement) {
        try {
          document.exitPointerLock()
        } catch {
          // Ignore exit errors
        }
      }
      onLockChange(false)
    }
  }, [camera, gl, onLockChange])

  // Snap to Floor 1 if switching from 2-story to 1-story while upstairs
  useEffect(() => {
    const p = playerRef.current
    if (stories === 1 && p.floor === 2) {
      const target = presets.find((r) => r.id === 'living') ?? presets[0]
      p.x = target.x
      p.z = target.z
      p.yaw = target.yaw
      p.pitch = 0
      p.floor = 1
      p.onStairs = false
      p.y = FLOOR1_Y + (p.crouched ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND)
    }
  }, [stories, presets])

  // Handle explicit room teleport
  useEffect(() => {
    if (!teleportTarget) return
    const found = presets.find((r) => r.id === teleportTarget.id)
    if (!found) return
    const p = playerRef.current
    p.x = found.x
    p.z = found.z
    p.yaw = found.yaw
    p.pitch = -0.02
    p.floor = found.floor
    p.onStairs = false
    const base =
      found.floor === 2
        ? FLOOR2_Y
        : found.id === 'porch'
          ? BASE_Y - 0.04
          : found.id === 'backterrace'
            ? BASE_Y + 0.01
            : FLOOR1_Y
    p.y = base + (p.crouched ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND)
  }, [teleportTarget, presets])

  // Pointer Lock + drag-to-look + keyboard listeners
  useEffect(() => {
    const dom = gl.domElement

    const handleLockChange = () => {
      onLockChange(document.pointerLockElement === dom)
    }

    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== dom) return
      const sens = 0.0021
      const p = playerRef.current
      p.yaw -= e.movementX * sens
      p.pitch = clamp(p.pitch - e.movementY * sens, -1.35, 1.35)
    }

    const handlePointerDown = (e: PointerEvent) => {
      if (document.pointerLockElement === dom) {
        if (e.button === 0 && inspectEnabledRef.current && aimedElementRef.current && inspectCbRef.current) {
          inspectCbRef.current(aimedElementRef.current)
        }
        return
      }
      dragRef.current = {
        down: true,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: 0,
        pointerType: e.pointerType || 'mouse',
      }
    }

    const handlePointerMove = (e: PointerEvent) => {
      if (document.pointerLockElement === dom || !dragRef.current.down) return
      const dx = e.clientX - dragRef.current.lastX
      const dy = e.clientY - dragRef.current.lastY
      dragRef.current.lastX = e.clientX
      dragRef.current.lastY = e.clientY
      dragRef.current.moved += Math.hypot(dx, dy)
      const sens = 0.0042
      const p = playerRef.current
      p.yaw += dx * sens
      p.pitch = clamp(p.pitch + dy * sens, -1.35, 1.35)
    }

    const handlePointerUp = () => {
      if (!dragRef.current.down) return
      const wasClick = dragRef.current.moved <= 4 && dragRef.current.pointerType !== 'touch'
      dragRef.current.down = false
      if (wasClick && document.pointerLockElement !== dom) {
        try {
          const maybePromise = dom.requestPointerLock?.() as unknown as Promise<void> | undefined
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => {})
          }
        } catch {
          // Pointer lock unsupported — drag-to-look stays available
        }
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault()
      }
      keysRef.current.add(e.code)

      if (e.repeat) return
      if (e.code === 'KeyC') {
        playerRef.current.crouched = !playerRef.current.crouched
      } else if (e.code === 'KeyE' && nearDoorRef.current) {
        toggleDoorCbRef.current(nearDoorRef.current)
      } else if (e.code === 'KeyX' && toggleXRayCbRef.current) {
        toggleXRayCbRef.current()
      } else if (e.code === 'KeyL') {
        if (e.shiftKey) {
          toggleAllLightsCbRef.current?.()
        } else {
          toggleRoomLightCbRef.current?.()
        }
      } else if (e.code === 'KeyI' && inspectEnabledRef.current && aimedElementRef.current && inspectCbRef.current) {
        inspectCbRef.current(aimedElementRef.current)
      } else if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
        if (document.pointerLockElement === dom) {
          try {
            document.exitPointerLock()
          } catch {
            // Ignore
          }
        }
      } else if (e.code === 'Digit1') {
        const f1 = presets.find((r) => r.id === 'living')
        if (f1) {
          const p = playerRef.current
          p.x = f1.x
          p.z = f1.z
          p.yaw = f1.yaw
          p.floor = 1
          p.onStairs = false
          p.y = FLOOR1_Y + (p.crouched ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND)
        }
      } else if (e.code === 'Digit2' && stories === 2) {
        const f2 = presets.find((r) => r.id === 'lounge2')
        if (f2) {
          const p = playerRef.current
          p.x = f2.x
          p.z = f2.z
          p.yaw = f2.yaw
          p.floor = 2
          p.onStairs = false
          p.y = FLOOR2_Y + (p.crouched ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND)
        }
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code)
    }

    const handleBlur = () => {
      keysRef.current.clear()
      dragRef.current.down = false
    }

    document.addEventListener('pointerlockchange', handleLockChange)
    window.addEventListener('mousemove', handleMouseMove)
    dom.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)

    return () => {
      document.removeEventListener('pointerlockchange', handleLockChange)
      window.removeEventListener('mousemove', handleMouseMove)
      dom.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [gl, onLockChange, presets, stories])

  const f1Colliders = useMemo(
    () =>
      buildFloorColliders(W, D, stories, 1, {
        mainDoorOpen,
        backTerraceDoorOpen,
        balconyDoorOpen,
        backBalconyDoorOpen,
        hasWalls,
        tiled,
      }),
    [W, D, stories, mainDoorOpen, backTerraceDoorOpen, balconyDoorOpen, backBalconyDoorOpen, hasWalls, tiled],
  )

  const f2Colliders = useMemo(
    () =>
      stories === 2
        ? buildFloorColliders(W, D, stories, 2, {
            mainDoorOpen,
            backTerraceDoorOpen,
            balconyDoorOpen,
            backBalconyDoorOpen,
            hasWalls,
            tiled,
          })
        : [],
    [W, D, stories, mainDoorOpen, backTerraceDoorOpen, balconyDoorOpen, backBalconyDoorOpen, hasWalls, tiled],
  )

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const p = playerRef.current
    const keys = keysRef.current

    // Gather movement input (keyboard + touch D-pad)
    let moveFwd = touchMoveRef.current.forward
    let moveRight = touchMoveRef.current.right
    if (keys.has('KeyW') || keys.has('ArrowUp')) moveFwd += 1
    if (keys.has('KeyS') || keys.has('ArrowDown')) moveFwd -= 1
    if (keys.has('KeyD') || keys.has('ArrowRight')) moveRight += 1
    if (keys.has('KeyA') || keys.has('ArrowLeft')) moveRight -= 1

    const mag = Math.hypot(moveFwd, moveRight)
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight')
    const baseSpeed = p.crouched ? 1.25 : sprint ? 3.35 : 2.05

    const prevX = p.x
    const prevZ = p.z

    let nextX = prevX
    let nextZ = prevZ

    if (mag > 0.01) {
      const nf = moveFwd / mag
      const nr = moveRight / mag
      const sinY = Math.sin(p.yaw)
      const cosY = Math.cos(p.yaw)
      // Camera looks toward (-sinY, 0, -cosY); right vector is (cosY, 0, -sinY)
      const vx = (-sinY * nf + cosY * nr) * baseSpeed
      const vz = (-cosY * nf - sinY * nr) * baseSpeed
      nextX += vx * dt
      nextZ += vz * dt
    }

    // Stairwell state detection (2-story only, when interior stairs exist)
    const canClimbStairs = stories === 2 && tiled && hasWalls
    if (canClimbStairs) {
      const st = metrics.stair
      const inStairX = Math.abs(nextX - st.x) <= st.width / 2 + 0.04
      if (!p.onStairs && inStairX) {
        if (p.floor === 1 && nextZ >= st.bottomZ - 0.34 && nextZ <= st.bottomZ + 0.14) {
          p.onStairs = true
        } else if (p.floor === 2 && nextZ >= st.topZ - 0.16 && nextZ <= st.topZ + 0.32) {
          p.onStairs = true
        }
      }
      if (p.onStairs) {
        if (!inStairX || nextZ > st.bottomZ + 0.16 || nextZ < st.topZ - 0.16) {
          p.onStairs = false
          if (nextZ <= st.topZ) p.floor = 2
          else if (nextZ >= st.bottomZ) p.floor = 1
        }
      }
    } else {
      p.onStairs = false
    }

    // Build active collider list & run sub-stepped circle-vs-AABB resolution
    if (p.onStairs && canClimbStairs) {
      const st = metrics.stair
      const minAllowX = Math.max(st.x - st.width / 2 + 0.17, -metrics.halfW + 0.1 + PLAYER_RADIUS)
      const maxAllowX = st.x + st.width / 2 - 0.17
      nextX = clamp(nextX, minAllowX, maxAllowX)
      const active = (p.floor === 2 ? f2Colliders : f1Colliders).filter((c) => c.tag !== 'stair-rail')
      ;[nextX, nextZ] = resolveMovementSubstepped(nextX, nextZ, prevX, prevZ, PLAYER_RADIUS, active)
    } else {
      const active = [...(p.floor === 2 ? f2Colliders : f1Colliders)]
      if (canClimbStairs && p.floor === 1) {
        // Under-stair solid block so Floor 1 players walk around rather than clipping through stair body
        const st = metrics.stair
        active.push({
          minX: st.x - st.width / 2,
          maxX: st.x + st.width / 2,
          minZ: st.topZ,
          maxZ: st.bottomZ - 0.36,
        })
      }
      ;[nextX, nextZ] = resolveMovementSubstepped(nextX, nextZ, prevX, prevZ, PLAYER_RADIUS, active)
    }

    // Clamp to playable site perimeter (and Floor 2 slab bounds so players never slip off upper level)
    if (p.floor === 2 && !p.onStairs) {
      const wallMargin = 0.09 + PLAYER_RADIUS
      const inBalconyStrip = nextZ > metrics.halfD - 0.1 && nextX >= metrics.leftRoomX - 0.1
      nextX = clamp(
        nextX,
        inBalconyStrip ? metrics.leftRoomX + 0.08 + PLAYER_RADIUS : -metrics.halfW + wallMargin,
        metrics.halfW - wallMargin,
      )
      nextZ = clamp(
        nextZ,
        -metrics.halfD + wallMargin,
        nextX >= metrics.leftRoomX ? metrics.halfD + metrics.porch.d - 0.08 - PLAYER_RADIUS : metrics.halfD - wallMargin,
      )
    } else {
      p.x = clamp(nextX, metrics.siteBounds.minX, metrics.siteBounds.maxX)
      p.z = clamp(nextZ, metrics.siteBounds.minZ, metrics.siteBounds.maxZ)
    }
    if (p.floor === 2 && !p.onStairs) {
      p.x = nextX
      p.z = nextZ
    }

    // Compute ground/floor elevation
    let targetSurfaceY = FLOOR1_Y
    let onRamp = false

    if (p.onStairs && canClimbStairs) {
      const st = metrics.stair
      const t = clamp((st.bottomZ - p.z) / st.runD, 0, 1)
      targetSurfaceY = FLOOR1_Y + t * (FLOOR2_Y - FLOOR1_Y)
      p.floor = t >= 0.55 ? 2 : 1
      onRamp = t > 0.04 && t < 0.96
    } else if (p.floor === 2) {
      targetSurfaceY = FLOOR2_Y
    } else {
      const inFootprint = Math.abs(p.x) <= metrics.halfW + 0.08 && Math.abs(p.z) <= metrics.halfD + 0.08
      const onBackTerrace = inFootprint && p.x < metrics.rightRoomX && p.z < metrics.zBackTerraceFront
      const onPorch =
        p.x >= metrics.leftRoomX - 0.04 &&
        p.x <= metrics.halfW + 0.06 &&
        p.z > metrics.halfD &&
        p.z <= metrics.halfD + metrics.porch.d + 0.05
      const onStep =
        Math.abs(p.x - metrics.porch.stepX) <= metrics.porch.stepW / 2 + 0.1 &&
        p.z > metrics.halfD + metrics.porch.d + 0.05 &&
        p.z <= metrics.halfD + metrics.porch.d + 0.44

      if (onBackTerrace) targetSurfaceY = BASE_Y + 0.01
      else if (inFootprint) targetSurfaceY = FLOOR1_Y
      else if (onPorch) targetSurfaceY = BASE_Y - 0.04
      else if (onStep) targetSurfaceY = 0.22
      else targetSurfaceY = 0.06
    }

    const eye = p.crouched ? EYE_HEIGHT_CROUCH : EYE_HEIGHT_STAND
    const targetY = targetSurfaceY + eye
    p.y = THREE.MathUtils.lerp(p.y, targetY, Math.min(1, dt * 12))

    // Subtle walk head-bob on flat surfaces
    const movedDist = Math.hypot(p.x - prevX, p.z - prevZ)
    if (movedDist > 0.002 && !onRamp) {
      p.bobPhase += movedDist * 5.2
    } else {
      p.bobPhase = 0
    }
    const bobOffset = movedDist > 0.002 && !onRamp ? Math.sin(p.bobPhase) * 0.018 : 0

    camera.position.set(p.x, p.y + bobOffset, p.z)
    camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ')

    // Nearest door detection for [E] prompt
    let nearDoor: DoorId | null = null
    if (hasWalls) {
      if (p.floor === 1) {
        const distMain = Math.hypot(p.x - metrics.mainDoor.cx, p.z - metrics.halfD)
        const distBack = Math.hypot(p.x - metrics.backTerraceDoor.cx, p.z - metrics.zBackTerraceFront)
        if (distMain <= 2.15 && distMain <= distBack) nearDoor = 'main'
        else if (distBack <= 2.15) nearDoor = 'backTerrace'
      } else if (stories === 2) {
        const distBalc = Math.hypot(p.x - metrics.balconyDoor.cx, p.z - metrics.halfD)
        const distBackBalc = Math.hypot(p.x - metrics.backBalconyDoor.cx, p.z - metrics.zBackTerraceFront)
        if (distBalc <= 2.15 && distBalc <= distBackBalc) nearDoor = 'balcony'
        else if (distBackBalc <= 2.15) nearDoor = 'backBalcony'
      }
    }
    nearDoorRef.current = nearDoor

    // Throttled center-screen raycast for 3D Cost Inspector (only when inspect mode is enabled)
    if (!inspectEnabledRef.current) {
      aimedElementRef.current = null
    } else {
      aimTimerRef.current += dt
      if (aimTimerRef.current >= 0.12) {
        aimTimerRef.current = 0
      if (!raycasterRef.current) {
        raycasterRef.current = new THREE.Raycaster()
        raycasterRef.current.far = 16
      }
      if (!centerVecRef.current) {
        centerVecRef.current = new THREE.Vector2(0, 0)
      }

      const mepOnly = mepOnlyRef.current
      const findInspectId = (hits: THREE.Intersection[]): InspectableElementId | null => {
        for (const hit of hits) {
          let cur: THREE.Object3D | null = hit.object
          let hitInspectId: InspectableElementId | null = null
          while (cur) {
            if (cur.userData && typeof cur.userData.inspectId === 'string') {
              hitInspectId = cur.userData.inspectId as InspectableElementId
              break
            }
            cur = cur.parent
          }
          if (!hitInspectId) continue
          if (mepOnly && hitInspectId !== 'plumbing' && hitInspectId !== 'elektrikal') {
            continue
          }
          return hitInspectId
        }
        return null
      }

      centerVecRef.current.set(0, 0)
      raycasterRef.current.setFromCamera(centerVecRef.current, camera)
      let foundInspectId = findInspectId(raycasterRef.current.intersectObjects(scene.children, true))

      // Slight reticle tolerance when aiming at thin MEP pipes/wires in X-Ray mode
      if (!foundInspectId && mepOnly) {
        const offsets: Array<[number, number]> = [
          [0.025, 0],
          [-0.025, 0],
          [0, 0.025],
          [0, -0.025],
        ]
        for (const [ox, oy] of offsets) {
          centerVecRef.current.set(ox, oy)
          raycasterRef.current.setFromCamera(centerVecRef.current, camera)
          foundInspectId = findInspectId(raycasterRef.current.intersectObjects(scene.children, true))
          if (foundInspectId) break
        }
      }

        aimedElementRef.current = foundInspectId
      }
    }

    const zone = getZoneName(p.x, p.z, p.floor, W, D, stories)
    const aimedElement = aimedElementRef.current
    const prevHud = lastHudRef.current
    if (
      !prevHud ||
      prevHud.zone !== zone ||
      prevHud.floor !== p.floor ||
      prevHud.crouched !== p.crouched ||
      prevHud.nearDoor !== nearDoor ||
      prevHud.aimedElement !== aimedElement
    ) {
      const nextHud: FpsHudState = {
        zone,
        floor: p.floor,
        crouched: p.crouched,
        nearDoor,
        aimedElement,
      }
      lastHudRef.current = nextHud
      onHudUpdate(nextHud)
    }
  })

  return null
}
