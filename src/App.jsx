import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState, forwardRef, useImperativeHandle } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PointerLockControls, useGLTF, MeshTransmissionMaterial, useTexture, Sparkles } from '@react-three/drei'
import { Physics, RigidBody, CuboidCollider } from '@react-three/rapier'
import { Vector3, Color, AdditiveBlending } from 'three'
import { RepeatWrapping, TextureLoader } from 'three'

const EXPLOSION_RADIUS = 12
const EXPLOSION_FORCE = 35

// Room: 20 (X) x 10 (Y) x 20 (Z). Window wall at Z=-10, back at Z=+10.
const ROOM_W = 20
const ROOM_H = 10
const ROOM_D = 20
const ROOM_HW = ROOM_W / 2   // 10
const ROOM_HH = ROOM_H / 2   // 5
const ROOM_HD = ROOM_D / 2   // 10
const WALL_REPEAT = [4, 2]
const FRAME_BORDER = 0.3  // border thickness for full-wall frame

const REPEAT = [8, 8]

function Floor() {
  const size = 20
  const [textures, setTextures] = useState({ map: null, normalMap: null, roughnessMap: null })
  const loader = useRef(null)

  useEffect(() => {
    if (!loader.current) loader.current = new TextureLoader()

    const urls = {
      map: '/floor_diffuse.jpg',
      normalMap: '/floor_normal.jpg',
      roughnessMap: '/floor_roughness.jpg',
    }

    let cancelled = false
    const loaded = { map: null, normalMap: null, roughnessMap: null }
    let pending = 3

    const maybeDone = () => {
      pending--
      if (pending === 0 && !cancelled) {
        setTextures({ ...loaded })
      }
    }

    Object.keys(urls).forEach((key) => {
      loader.current.load(
        urls[key],
        (tex) => {
          if (cancelled) return
          tex.wrapS = tex.wrapT = RepeatWrapping
          tex.repeat.set(REPEAT[0], REPEAT[1])
          loaded[key] = tex
          maybeDone()
        },
        undefined,
        (err) => {
          console.error(`Floor texture failed to load (${key}):`, urls[key], err)
          maybeDone()
        }
      )
    })

    return () => { cancelled = true }
  }, [])

  const { map, normalMap, roughnessMap } = textures

  return (
    <RigidBody type="fixed" friction={1}>
      <mesh receiveShadow rotation-x={-Math.PI / 2}>
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial
          map={map}
          normalMap={normalMap}
          roughnessMap={roughnessMap}
          color="white"
          metalness={0.02}
          roughness={0.4}
        />
      </mesh>
      <CuboidCollider args={[size / 2, 0.1, size / 2]} position={[0, -0.1, 0]} />
    </RigidBody>
  )
}

function WallPlane({ position, size, rotation, wallMap, wallNormal, wallRoughness, colliderHalfExtents, colliderPosition }) {
  return (
    <RigidBody type="fixed">
      <mesh position={position} rotation={rotation} receiveShadow castShadow>
        <planeGeometry args={size} />
        <meshStandardMaterial
          map={wallMap}
          normalMap={wallNormal}
          roughnessMap={wallRoughness}
          color="white"
          metalness={0.02}
        />
      </mesh>
      <CuboidCollider args={colliderHalfExtents} position={colliderPosition} />
    </RigidBody>
  )
}

function Room() {
  const [wallDiffuse, wallNormal, wallRoughness, skylineTexture] = useTexture([
    '/wall_diffuse.jpg',
    '/wall_normal.jpg',
    '/wall_roughness.jpg',
    '/skyline.jpg',
  ])

  useEffect(() => {
    ;[wallDiffuse, wallNormal, wallRoughness].forEach((tex) => {
      if (!tex) return
      tex.wrapS = tex.wrapT = RepeatWrapping
      tex.repeat.set(WALL_REPEAT[0], WALL_REPEAT[1])
    })
  }, [wallDiffuse, wallNormal, wallRoughness])

  return (
    <group>
      {/* Skyline image flush on the front wall, full width and height */}
      <mesh position={[0, ROOM_HH, -ROOM_HD - 0.01]} receiveShadow={false}>
        <planeGeometry args={[ROOM_W, ROOM_H]} />
        <meshBasicMaterial map={skylineTexture} toneMapped={false} />
      </mesh>

      {/* Left wall: X = -10, plane YZ, size 20 (Z) x 10 (Y) */}
      <WallPlane
        position={[-ROOM_HW, ROOM_HH, 0]}
        size={[ROOM_D, ROOM_H]}
        rotation={[0, Math.PI / 2, 0]}
        wallMap={wallDiffuse}
        wallNormal={wallNormal}
        wallRoughness={wallRoughness}
        colliderHalfExtents={[0.05, ROOM_HH, ROOM_HD]}
        colliderPosition={[0, 0, 0]}
      />

      {/* Right wall: X = +10 */}
      <WallPlane
        position={[ROOM_HW, ROOM_HH, 0]}
        size={[ROOM_D, ROOM_H]}
        rotation={[0, -Math.PI / 2, 0]}
        wallMap={wallDiffuse}
        wallNormal={wallNormal}
        wallRoughness={wallRoughness}
        colliderHalfExtents={[0.05, ROOM_HH, ROOM_HD]}
        colliderPosition={[0, 0, 0]}
      />

      {/* Back wall: Z = +10, plane XY, size 20 (X) x 10 (Y) */}
      <WallPlane
        position={[0, ROOM_HH, ROOM_HD]}
        size={[ROOM_W, ROOM_H]}
        rotation={[0, 0, 0]}
        wallMap={wallDiffuse}
        wallNormal={wallNormal}
        wallRoughness={wallRoughness}
        colliderHalfExtents={[ROOM_HW, ROOM_HH, 0.05]}
        colliderPosition={[0, 0, 0]}
      />

      {/* Full front wall: translucent glass overlay on top of the skyline */}
      <mesh position={[0, ROOM_HH, -ROOM_HD + 0.01]}>
        <planeGeometry args={[ROOM_W, ROOM_H]} />
        <meshPhysicalMaterial
          color="#dce8f2"
          transparent
          opacity={0.18}
          metalness={0.12}
          roughness={0.05}
          reflectivity={0.9}
          clearcoat={0.7}
          clearcoatRoughness={0.03}
        />
      </mesh>

      {/* Ceiling: solid opaque roof, extends slightly beyond walls to seal gaps */}
      <RigidBody type="fixed">
        <mesh position={[0, ROOM_H, 0]} rotation={[Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[ROOM_W + 0.2, ROOM_D + 0.2]} />
          <meshStandardMaterial
            map={wallDiffuse}
            normalMap={wallNormal}
            roughnessMap={wallRoughness}
            color="white"
            metalness={0.02}
            side={2}
          />
        </mesh>
        <CuboidCollider args={[ROOM_HW + 0.1, 0.1, ROOM_HD + 0.1]} position={[0, ROOM_H, 0]} />
      </RigidBody>
    </group>
  )
}

const GlassWindow = forwardRef(function GlassWindow(props, ref) {
  const [isShattered, setIsShattered] = useState(false)
  const [shards, setShards] = useState([])
  const glassBodyRef = useRef(null)
  const glassSoundRef = useRef(null)
  const shatteredRef = useRef(false)

  useEffect(() => {
    const audio = new Audio('/glass_break.mp3')
    audio.volume = 0.9
    glassSoundRef.current = audio
  }, [])

  const spawnShardExplosion = useCallback((worldPos, blastDir) => {
    const pieces = []
    for (let i = 0; i < 50; i++) {
      const spread = 0.6
      const position = [
        worldPos.x + (Math.random() - 0.5) * spread,
        worldPos.y + (Math.random() - 0.5) * spread,
        worldPos.z + (Math.random() - 0.2) * 0.4,
      ]

      const sizeBase = 0.07
      const size = [
        sizeBase * (0.4 + Math.random() * 1.2),
        sizeBase * (0.2 + Math.random() * 0.8),
        sizeBase * (0.02 + Math.random() * 0.25),
      ]

      const baseDir = blastDir
        ? new Vector3(blastDir.x, blastDir.y, blastDir.z).normalize()
        : new Vector3(Math.random() - 0.5, Math.random() * 0.8, -1 - Math.random()).normalize()
      const jitter = new Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6)
      const outward = baseDir.add(jitter).normalize().multiplyScalar(3.0 + Math.random() * 4.0)

      pieces.push({
        id: `${Date.now()}-glass-${i}-${Math.random()}`,
        size,
        position,
        impulse: { x: outward.x, y: outward.y, z: outward.z },
        torqueImpulse: {
          x: (Math.random() - 0.5) * 0.6,
          y: (Math.random() - 0.5) * 0.6,
          z: (Math.random() - 0.5) * 0.6,
        },
      })
    }
    setShards(pieces)
  }, [])

  useImperativeHandle(ref, () => ({
    applyBlast(epicenter, force) {
      if (shatteredRef.current) return
      const body = glassBodyRef.current
      if (!body) return
      const t = body.translation()
      const dir = new Vector3(t.x - epicenter.x, t.y - epicenter.y, t.z - epicenter.z)
      const dist = dir.length()
      if (dist > EXPLOSION_RADIUS) return
      dir.normalize()

      if (glassSoundRef.current) {
        const audio = glassSoundRef.current
        audio.currentTime = 0
        audio.play().catch(() => {})
      }

      shatteredRef.current = true
      setIsShattered(true)
      spawnShardExplosion({ x: t.x, y: t.y, z: t.z }, { x: dir.x, y: dir.y, z: dir.z })
    }
  }), [spawnShardExplosion])

  const handleCollisionEnter = useCallback(
    (event) => {
      if (isShattered || shatteredRef.current) return

      const body = glassBodyRef.current
      if (!body || !glassSoundRef.current) return

      const impact = event.totalForceMagnitude ?? 0
      const mediumThreshold = 0.8
      if (impact < mediumThreshold) return

      const audio = glassSoundRef.current
      audio.currentTime = 0
      audio.play().catch(() => {})

      const t = body.translation()
      shatteredRef.current = true
      setIsShattered(true)
      spawnShardExplosion({ x: t.x, y: t.y, z: t.z })
    },
    [isShattered, spawnShardExplosion],
  )

  return (
    <>
      {!isShattered && (
        <RigidBody
          ref={glassBodyRef}
          type="fixed"
          colliders="cuboid"
          position={[0, ROOM_HH, -ROOM_HD + 0.03]}
          onCollisionEnter={handleCollisionEnter}
        >
          <mesh castShadow receiveShadow>
            <boxGeometry args={[ROOM_W, ROOM_H, 0.05]} />
            <MeshTransmissionMaterial
              thickness={0.25}
              transmission={1}
              roughness={0.04}
              ior={1.45}
              chromaticAberration={0.015}
              anisotropicBlur={0.08}
              clearcoat={0.4}
              clearcoatRoughness={0.05}
              attenuationColor="#ffffff"
              attenuationDistance={20}
              envMapIntensity={0.35}
            />
          </mesh>
        </RigidBody>
      )}

      {shards.map((shard) => (
        <GlassShard key={shard.id} shard={shard} />
      ))}
    </>
  )
})

function GlassShard({ shard }) {
  const bodyRef = useRef(null)

  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    body.applyImpulse(shard.impulse, true)
    body.applyTorqueImpulse(shard.torqueImpulse, true)
  }, [shard.impulse, shard.torqueImpulse])

  return (
    <RigidBody
      ref={bodyRef}
      colliders="cuboid"
      position={shard.position}
      restitution={0.1}
      friction={0.6}
      linearDamping={0.15}
      angularDamping={0.15}
    >
      <mesh castShadow>
        <boxGeometry args={shard.size} />
        <meshStandardMaterial
          color="#e5f5ff"
          metalness={0.95}
          roughness={0.05}
          envMapIntensity={1.3}
          transparent
          opacity={0.65}
        />
      </mesh>
    </RigidBody>
  )
}

function DebrisPiece({ piece }) {
  const bodyRef = useRef(null)

  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    body.applyImpulse(piece.impulse, true)
    body.applyTorqueImpulse(piece.torqueImpulse, true)
  }, [piece.impulse, piece.torqueImpulse])

  return (
    <RigidBody
      ref={bodyRef}
      colliders="cuboid"
      position={piece.position}
      restitution={0.2}
      friction={0.9}
      linearDamping={0.2}
      angularDamping={0.2}
      mass={piece.mass}
    >
      <mesh castShadow>
        <boxGeometry args={piece.size} />
        <meshStandardMaterial
          color={piece.kind === 'glass' ? '#cfd8e3' : '#3a3f46'}
          roughness={piece.kind === 'glass' ? 0.15 : 0.9}
          metalness={0.0}
          transparent={piece.kind === 'glass'}
          opacity={piece.kind === 'glass' ? 0.35 : 1}
        />
      </mesh>
    </RigidBody>
  )
}

const BrokenModel = forwardRef(function BrokenModel({ model, position, rotation, scale, camera }, ref) {
  const brokenRef = useRef(null)

  useImperativeHandle(ref, () => ({
    translation: () => brokenRef.current?.translation(),
    applyImpulse: (...args) => brokenRef.current?.applyImpulse(...args),
    applyTorqueImpulse: (...args) => brokenRef.current?.applyTorqueImpulse(...args),
  }), [])

  const handleNudge = useCallback((e) => {
    e.stopPropagation()
    if (!document.pointerLockElement) return
    const body = brokenRef.current
    if (!body) return

    const dir = new Vector3()
    camera.getWorldDirection(dir).normalize()

    body.applyImpulse(
      { x: dir.x * 3, y: 1.5, z: dir.z * 3 },
      true,
    )
    body.applyTorqueImpulse(
      { x: (Math.random() - 0.5) * 0.5, y: (Math.random() - 0.5) * 0.5, z: (Math.random() - 0.5) * 0.5 },
      true,
    )
  }, [camera])

  return (
    <RigidBody ref={brokenRef} type="dynamic" colliders="hull" position={position} rotation={rotation} scale={scale}>
      <primitive object={model} castShadow receiveShadow onPointerDown={handleNudge} />
    </RigidBody>
  )
})

const Tv = forwardRef(function Tv({ bodyRef, meshRef, crashSoundRef }, ref) {
  const [isBroken, setIsBroken] = useState(false)
  const [breakPos, setBreakPos] = useState(null)
  const [debris, setDebris] = useState([])
  const hasBeenThrownRef = useRef(false)
  const startPosRef = useRef(null)
  const breakTriggeredRef = useRef(false)
  const brokenRef = useRef(null)

  const { scene: tvWhole } = useGLTF('/tv.glb')
  const { scene: tvBroken } = useGLTF('/tv_broken.glb')

  const camera = useThree((state) => state.camera)

  const doBreak = useCallback((pos, blastDir) => {
    if (breakTriggeredRef.current) return
    breakTriggeredRef.current = true

    if (crashSoundRef.current) {
      const audio = crashSoundRef.current
      audio.currentTime = 0
      audio.play().catch(() => {})
    }

    setBreakPos([pos.x, pos.y, pos.z])
    setIsBroken(true)

    const pieces = []
    for (let i = 0; i < 15; i++) {
      const kind = i < 10 ? 'plastic' : 'glass'
      const spread = 0.35
      const position = [
        pos.x + (Math.random() - 0.5) * spread,
        pos.y + 0.2 + Math.random() * 0.2,
        pos.z + (Math.random() - 0.5) * spread,
      ]
      const sizeBase = kind === 'glass' ? 0.08 : 0.11
      const size = [
        sizeBase * (0.6 + Math.random() * 1.2),
        sizeBase * (0.35 + Math.random() * 0.7),
        sizeBase * (0.6 + Math.random() * 1.2),
      ]
      const baseDir = blastDir
        ? new Vector3(blastDir.x, blastDir.y, blastDir.z).normalize()
        : new Vector3(Math.random() - 0.5, 0.8 + Math.random() * 0.8, Math.random() - 0.5).normalize()
      const jitter = new Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.5, (Math.random() - 0.5) * 0.6)
      const outward = baseDir.add(jitter).normalize().multiplyScalar(2.5 + Math.random() * 5.0)
      pieces.push({
        id: `${Date.now()}-${i}-${Math.random()}`,
        kind,
        size,
        position,
        mass: kind === 'glass' ? 0.12 : 0.2,
        impulse: { x: outward.x, y: outward.y, z: outward.z },
        torqueImpulse: {
          x: (Math.random() - 0.5) * 0.4,
          y: (Math.random() - 0.5) * 0.4,
          z: (Math.random() - 0.5) * 0.4,
        },
      })
    }
    setDebris((prev) => [...prev, ...pieces])
  }, [crashSoundRef])

  useImperativeHandle(ref, () => ({
    applyBlast(epicenter, force) {
      const body = bodyRef.current
      if (!body) return
      if (isBroken) {
        const broken = brokenRef.current
        if (!broken) return
        const t = broken.translation()
        const dir = new Vector3(t.x - epicenter.x, t.y - epicenter.y, t.z - epicenter.z)
        const dist = dir.length()
        if (dist > EXPLOSION_RADIUS || dist < 0.01) return
        dir.normalize()
        const falloff = 1 - dist / EXPLOSION_RADIUS
        const strength = force * falloff * falloff
        broken.applyImpulse({ x: dir.x * strength, y: (dir.y + 0.8) * strength, z: dir.z * strength }, true)
        broken.applyTorqueImpulse({ x: (Math.random() - 0.5) * strength * 0.3, y: (Math.random() - 0.5) * strength * 0.3, z: (Math.random() - 0.5) * strength * 0.3 }, true)
        return
      }
      const t = body.translation()
      const dir = new Vector3(t.x - epicenter.x, t.y - epicenter.y, t.z - epicenter.z)
      const dist = dir.length()
      if (dist > EXPLOSION_RADIUS || dist < 0.01) return
      dir.normalize()
      const falloff = 1 - dist / EXPLOSION_RADIUS
      const strength = force * falloff * falloff
      body.setBodyType(0, true)
      body.applyImpulse({ x: dir.x * strength, y: (dir.y + 0.8) * strength, z: dir.z * strength }, true)
      body.applyTorqueImpulse({ x: (Math.random() - 0.5) * strength * 0.3, y: (Math.random() - 0.5) * strength * 0.3, z: (Math.random() - 0.5) * strength * 0.3 }, true)
      doBreak({ x: t.x, y: t.y, z: t.z }, { x: dir.x, y: dir.y + 0.5, z: dir.z })
    }
  }), [bodyRef, isBroken, doBreak])

  useFrame(() => {
    const body = bodyRef.current
    const mesh = meshRef.current
    if (!body || !mesh || !hasBeenThrownRef.current || isBroken) return
    if (!startPosRef.current) return

    const t = body.translation()
    const traveled = Math.abs(t.z - startPosRef.current.z)
    const totalDist = 10
    const progress = Math.min(traveled / totalDist, 1)
    const s = 0.8 * (1 - progress * 0.01)
    mesh.scale.set(s, s, s)

    if (traveled >= 7) {
      doBreak({ x: t.x, y: t.y, z: t.z })
    }
  })

  const handlePointerDown = useCallback(
    (e) => {
      e.stopPropagation()
      if (!document.pointerLockElement) return
      const body = bodyRef.current
      if (!body || isBroken || hasBeenThrownRef.current) return

      body.setBodyType(0, true)

      const numColliders = body.numColliders()
      for (let i = 0; i < numColliders; i++) {
        body.collider(i).setEnabled(false)
      }

      const t = body.translation()
      startPosRef.current = { x: t.x, y: t.y, z: t.z }

      const dir = new Vector3()
      camera.getWorldDirection(dir).normalize()

      body.setLinvel(
        { x: dir.x * 18, y: dir.y * 18 + 6, z: dir.z * 18 },
        true,
      )
      body.setAngvel(
        { x: (Math.random() - 0.5) * 3, y: 0, z: (Math.random() - 0.5) * 2 },
        true,
      )

      hasBeenThrownRef.current = true
    },
    [bodyRef, camera, isBroken],
  )

  return (
    <>
      {!isBroken && (
        <RigidBody
          ref={bodyRef}
          type="fixed"
          colliders="hull"
          position={[0, 1, 2.8]}
          linearDamping={0.0}
          angularDamping={0.05}
        >
          <group ref={meshRef} scale={[0.8, 0.8, 0.8]}>
            <primitive object={tvWhole} castShadow receiveShadow onPointerDown={handlePointerDown} />
          </group>
        </RigidBody>
      )}

      {isBroken && breakPos && (
        <BrokenModel ref={brokenRef} model={tvBroken} position={breakPos} scale={[1.06, 1.06, 1.06]} camera={camera} />
      )}

      {debris.map((piece) => (
        <DebrisPiece key={piece.id} piece={piece} />
      ))}
    </>
  )
})

const TubeLight = forwardRef(function TubeLight({ bodyRef, meshRef, glassSoundRef }, ref) {
  const [isBroken, setIsBroken] = useState(false)
  const [breakPos, setBreakPos] = useState(null)
  const [debris, setDebris] = useState([])
  const hasBeenThrownRef = useRef(false)
  const startPosRef = useRef(null)
  const breakTriggeredRef = useRef(false)
  const brokenRef = useRef(null)

  const { scene: tubeWhole } = useGLTF('/tubelight.glb')
  const { scene: tubeBroken } = useGLTF('/tubelight_broken.glb')

  const camera = useThree((state) => state.camera)

  const doBreak = useCallback((pos, blastDir) => {
    if (breakTriggeredRef.current) return
    breakTriggeredRef.current = true

    if (glassSoundRef.current) {
      const audio = glassSoundRef.current
      audio.currentTime = 0
      audio.play().catch(() => {})
    }

    setBreakPos([pos.x, pos.y, pos.z])
    setIsBroken(true)

    const pieces = []
    for (let i = 0; i < 18; i++) {
      const kind = i < 14 ? 'glass' : 'plastic'
      const spread = 0.5
      const position = [
        pos.x + (Math.random() - 0.5) * spread,
        pos.y + 0.1 + Math.random() * 0.15,
        pos.z + (Math.random() - 0.5) * spread,
      ]
      const sizeBase = kind === 'glass' ? 0.06 : 0.08
      const size = [
        sizeBase * (0.5 + Math.random() * 1.4),
        sizeBase * (0.3 + Math.random() * 0.6),
        sizeBase * (0.5 + Math.random() * 1.0),
      ]
      const baseDir = blastDir
        ? new Vector3(blastDir.x, blastDir.y, blastDir.z).normalize()
        : new Vector3(Math.random() - 0.5, 0.6 + Math.random() * 0.9, Math.random() - 0.5).normalize()
      const jitter = new Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.4, (Math.random() - 0.5) * 0.6)
      const outward = baseDir.add(jitter).normalize().multiplyScalar(2.0 + Math.random() * 4.0)
      pieces.push({
        id: `${Date.now()}-tube-${i}-${Math.random()}`,
        kind,
        size,
        position,
        mass: kind === 'glass' ? 0.08 : 0.15,
        impulse: { x: outward.x, y: outward.y, z: outward.z },
        torqueImpulse: {
          x: (Math.random() - 0.5) * 0.5,
          y: (Math.random() - 0.5) * 0.5,
          z: (Math.random() - 0.5) * 0.5,
        },
      })
    }
    setDebris((prev) => [...prev, ...pieces])
  }, [glassSoundRef])

  useImperativeHandle(ref, () => ({
    applyBlast(epicenter, force) {
      const body = bodyRef.current
      if (!body) return
      if (isBroken) {
        const broken = brokenRef.current
        if (!broken) return
        const t = broken.translation()
        const dir = new Vector3(t.x - epicenter.x, t.y - epicenter.y, t.z - epicenter.z)
        const dist = dir.length()
        if (dist > EXPLOSION_RADIUS || dist < 0.01) return
        dir.normalize()
        const falloff = 1 - dist / EXPLOSION_RADIUS
        const strength = force * falloff * falloff
        broken.applyImpulse({ x: dir.x * strength, y: (dir.y + 0.8) * strength, z: dir.z * strength }, true)
        broken.applyTorqueImpulse({ x: (Math.random() - 0.5) * strength * 0.3, y: (Math.random() - 0.5) * strength * 0.3, z: (Math.random() - 0.5) * strength * 0.3 }, true)
        return
      }
      const t = body.translation()
      const dir = new Vector3(t.x - epicenter.x, t.y - epicenter.y, t.z - epicenter.z)
      const dist = dir.length()
      if (dist > EXPLOSION_RADIUS || dist < 0.01) return
      dir.normalize()
      const falloff = 1 - dist / EXPLOSION_RADIUS
      const strength = force * falloff * falloff
      body.setBodyType(0, true)
      body.applyImpulse({ x: dir.x * strength, y: (dir.y + 0.8) * strength, z: dir.z * strength }, true)
      body.applyTorqueImpulse({ x: (Math.random() - 0.5) * strength * 0.3, y: (Math.random() - 0.5) * strength * 0.3, z: (Math.random() - 0.5) * strength * 0.3 }, true)
      doBreak({ x: t.x, y: t.y, z: t.z }, { x: dir.x, y: dir.y + 0.5, z: dir.z })
    }
  }), [bodyRef, isBroken, doBreak])

  useFrame(() => {
    const body = bodyRef.current
    const mesh = meshRef.current
    if (!body || !mesh || !hasBeenThrownRef.current || isBroken) return
    if (!startPosRef.current) return

    const t = body.translation()
    const traveled = Math.abs(t.z - startPosRef.current.z)
    const totalDist = 10
    const progress = Math.min(traveled / totalDist, 1)
    const s = 1 - progress * 0.05
    mesh.scale.set(s, s, s)

    if (traveled >= 7) {
      doBreak({ x: t.x, y: t.y, z: t.z })
    }
  })

  const handlePointerDown = useCallback(
    (e) => {
      e.stopPropagation()
      if (!document.pointerLockElement) return
      const body = bodyRef.current
      if (!body || isBroken || hasBeenThrownRef.current) return

      body.setBodyType(0, true)

      const numColliders = body.numColliders()
      for (let i = 0; i < numColliders; i++) {
        body.collider(i).setEnabled(false)
      }

      const t = body.translation()
      startPosRef.current = { x: t.x, y: t.y, z: t.z }

      const dir = new Vector3()
      camera.getWorldDirection(dir).normalize()

      body.setLinvel(
        { x: dir.x * 16, y: dir.y * 16 + 8, z: dir.z * 16 },
        true,
      )
      body.setAngvel(
        { x: (Math.random() - 0.5) * 5, y: 0, z: (Math.random() - 0.5) * 3 },
        true,
      )

      hasBeenThrownRef.current = true
    },
    [bodyRef, camera, isBroken],
  )

  return (
    <>
      {!isBroken && (
        <RigidBody
          ref={bodyRef}
          type="fixed"
          colliders="hull"
          position={[2.5, 0.5, 3]}
          rotation={[0, 0, Math.PI / 2]}
          linearDamping={0.0}
          angularDamping={0.05}
        >
          <group ref={meshRef}>
            <primitive object={tubeWhole} castShadow receiveShadow onPointerDown={handlePointerDown} />
          </group>
        </RigidBody>
      )}

      {isBroken && breakPos && (
        <BrokenModel ref={brokenRef} model={tubeBroken} position={breakPos} rotation={[0, 0, Math.PI / 2]} scale={[0.95, 0.95, 0.95]} camera={camera} />
      )}

      {debris.map((piece) => (
        <DebrisPiece key={piece.id} piece={piece} />
      ))}
    </>
  )
})

function Dynamite({ bodyRef, meshRef, bombSoundRef, onExplode }) {
  const hasBeenThrownRef = useRef(false)
  const startPosRef = useRef(null)
  const explodedRef = useRef(false)
  const [visible, setVisible] = useState(true)
  const { scene: dynamiteModel } = useGLTF('/dynamite.glb')
  const camera = useThree((state) => state.camera)

  const doExplode = useCallback(() => {
    if (explodedRef.current) return
    explodedRef.current = true

    const body = bodyRef.current
    const pos = body ? body.translation() : startPosRef.current
    const epicenter = pos ? { x: pos.x, y: pos.y, z: pos.z } : { x: -2.5, y: 0.5, z: 3 }

    if (bombSoundRef?.current) {
      const audio = bombSoundRef.current
      audio.currentTime = 0
      audio.play().catch(() => {})
    }

    setVisible(false)
    onExplode?.(epicenter)
  }, [bombSoundRef, onExplode, bodyRef])

  useFrame(() => {
    const body = bodyRef.current
    if (!body || !hasBeenThrownRef.current || explodedRef.current) return
    if (!startPosRef.current) return

    const t = body.translation()
    const dx = t.x - startPosRef.current.x
    const dy = t.y - startPosRef.current.y
    const dz = t.z - startPosRef.current.z
    const traveled = Math.sqrt(dx * dx + dy * dy + dz * dz)

    if (traveled >= 6) {
      doExplode()
    }
  })

  const handlePointerDown = useCallback(
    (e) => {
      e.stopPropagation()
      if (!document.pointerLockElement) return
      const body = bodyRef.current
      if (!body || hasBeenThrownRef.current) return

      body.setBodyType(0, true)

      const numColliders = body.numColliders()
      for (let i = 0; i < numColliders; i++) {
        body.collider(i).setEnabled(false)
      }

      const t = body.translation()
      startPosRef.current = { x: t.x, y: t.y, z: t.z }

      const dir = new Vector3()
      camera.getWorldDirection(dir).normalize()

      body.setLinvel(
        { x: dir.x * 17, y: dir.y * 17 + 7, z: dir.z * 17 },
        true,
      )
      body.setAngvel(
        { x: (Math.random() - 0.5) * 6, y: 0, z: (Math.random() - 0.5) * 4 },
        true,
      )

      hasBeenThrownRef.current = true
    },
    [bodyRef, camera],
  )

  if (!visible) return null

  return (
    <RigidBody
      ref={bodyRef}
      type="fixed"
      colliders="hull"
      position={[-2.5, 0.5, 3]}
      linearDamping={0.0}
      angularDamping={0.05}
    >
      <group ref={meshRef} scale={[0.8, 0.8, 0.8]}>
        <primitive object={dynamiteModel} castShadow receiveShadow onPointerDown={handlePointerDown} />
        {/* Positions sparks at the wick on the right-end cap, near the floor */}
        <Sparkles
          position={[0.7, -0.1, -0.10]}
          count={80}
          scale={0.15}
          size={4}
          speed={3}
          noise={2}
          color="orange"
        />
      </group>
    </RigidBody>
  )
}

function ExplosionDebrisPiece({ piece }) {
  const bodyRef = useRef(null)

  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    body.applyImpulse(piece.impulse, true)
    body.applyTorqueImpulse(piece.torqueImpulse, true)
  }, [piece.impulse, piece.torqueImpulse])

  const colors = { wood: '#8B5E3C', metal: '#6B6B6B', charred: '#2A1A0A' }

  return (
    <RigidBody
      ref={bodyRef}
      colliders="cuboid"
      position={piece.position}
      restitution={0.3}
      friction={0.8}
      linearDamping={0.1}
      angularDamping={0.1}
      mass={piece.mass}
    >
      <mesh castShadow>
        <boxGeometry args={piece.size} />
        <meshStandardMaterial
          color={colors[piece.kind] || '#4A3728'}
          roughness={piece.kind === 'metal' ? 0.4 : 0.95}
          metalness={piece.kind === 'metal' ? 0.6 : 0.0}
        />
      </mesh>
    </RigidBody>
  )
}

function Fireball({ position }) {
  const meshRef = useRef(null)
  const lightRef = useRef(null)
  const startTime = useRef(null)
  const [done, setDone] = useState(false)

  useFrame((_, delta) => {
    if (done) return
    if (!startTime.current) startTime.current = 0
    startTime.current += delta

    const t = startTime.current
    const duration = 1.2

    if (t > duration) {
      setDone(true)
      return
    }

    const progress = t / duration

    if (meshRef.current) {
      const expandPhase = Math.min(progress / 0.15, 1)
      const scale = expandPhase * 3.5 * (1 - progress * 0.6)
      meshRef.current.scale.setScalar(Math.max(scale, 0.01))

      const mat = meshRef.current.material
      if (progress < 0.1) {
        mat.color.set('#FFFFFF')
      } else if (progress < 0.3) {
        mat.color.lerpColors(new Color('#FFFFFF'), new Color('#FF6600'), (progress - 0.1) / 0.2)
      } else {
        mat.color.lerpColors(new Color('#FF6600'), new Color('#331100'), (progress - 0.3) / 0.7)
      }
      mat.opacity = Math.max(1 - progress * 1.2, 0)
      mat.emissiveIntensity = Math.max(3 * (1 - progress), 0)
    }

    if (lightRef.current) {
      const intensity = progress < 0.08
        ? progress / 0.08 * 80
        : 80 * Math.max(1 - (progress - 0.08) / 0.5, 0)
      lightRef.current.intensity = intensity
    }
  })

  if (done) return null

  return (
    <group position={[position.x, position.y, position.z]}>
      <mesh ref={meshRef}>
        <sphereGeometry args={[1, 16, 16]} />
        <meshStandardMaterial
          color="#FF6600"
          emissive="#FF4400"
          emissiveIntensity={3}
          transparent
          opacity={1}
          blending={AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <pointLight ref={lightRef} color="#FF6633" intensity={0} distance={25} decay={2} />
    </group>
  )
}

function CameraShake({ active }) {
  const { camera } = useThree()
  const originalPos = useRef(null)
  const elapsed = useRef(0)

  useFrame((_, delta) => {
    if (!active) {
      if (originalPos.current) {
        camera.position.copy(originalPos.current)
        originalPos.current = null
        elapsed.current = 0
      }
      return
    }

    if (!originalPos.current) {
      originalPos.current = camera.position.clone()
    }

    elapsed.current += delta
    const duration = 0.8
    const t = elapsed.current

    if (t > duration) {
      camera.position.copy(originalPos.current)
      originalPos.current = null
      elapsed.current = 0
      return
    }

    const progress = t / duration
    const decay = 1 - progress
    const intensity = 0.35 * decay * decay

    camera.position.set(
      originalPos.current.x + (Math.random() - 0.5) * 2 * intensity,
      originalPos.current.y + (Math.random() - 0.5) * 2 * intensity,
      originalPos.current.z + (Math.random() - 0.5) * 2 * intensity,
    )
  })

  return null
}

function ExplosionEffect({ epicenter }) {
  const [debris] = useState(() => {
    const pieces = []
    for (let i = 0; i < 30; i++) {
      const kinds = ['wood', 'metal', 'charred']
      const kind = kinds[Math.floor(Math.random() * kinds.length)]
      const sizeBase = kind === 'metal' ? 0.12 : 0.1
      const size = [
        sizeBase * (0.4 + Math.random() * 1.5),
        sizeBase * (0.3 + Math.random() * 1.0),
        sizeBase * (0.4 + Math.random() * 1.5),
      ]

      const angle = Math.random() * Math.PI * 2
      const upAngle = Math.random() * Math.PI * 0.4 + 0.1
      const speed = 6 + Math.random() * 12
      const dir = new Vector3(
        Math.cos(angle) * Math.cos(upAngle),
        Math.sin(upAngle),
        Math.sin(angle) * Math.cos(upAngle),
      ).multiplyScalar(speed)

      pieces.push({
        id: `${Date.now()}-expl-${i}-${Math.random()}`,
        kind,
        size,
        position: [
          epicenter.x + (Math.random() - 0.5) * 0.4,
          epicenter.y + Math.random() * 0.3,
          epicenter.z + (Math.random() - 0.5) * 0.4,
        ],
        mass: kind === 'metal' ? 0.3 : 0.15,
        impulse: { x: dir.x, y: dir.y, z: dir.z },
        torqueImpulse: {
          x: (Math.random() - 0.5) * 2,
          y: (Math.random() - 0.5) * 2,
          z: (Math.random() - 0.5) * 2,
        },
      })
    }
    return pieces
  })

  return (
    <>
      <Fireball position={epicenter} />
      {debris.map((piece) => (
        <ExplosionDebrisPiece key={piece.id} piece={piece} />
      ))}
    </>
  )
}

function Scene({ onExplode }) {
  const tvBodyRef = useRef(null)
  const tvMeshRef = useRef(null)
  const crashSoundRef = useRef(null)
  const tvBlastRef = useRef(null)

  const tubeBodyRef = useRef(null)
  const tubeMeshRef = useRef(null)
  const glassSoundRef = useRef(null)
  const tubeBlastRef = useRef(null)

  const dynamiteBodyRef = useRef(null)
  const dynamiteMeshRef = useRef(null)
  const bombSoundRef = useRef(null)

  const glassWindowRef = useRef(null)

  const [explosionData, setExplosionData] = useState(null)
  const [shakeActive, setShakeActive] = useState(false)

  useEffect(() => {
    const crashAudio = new Audio('/crash.mp3')
    crashAudio.volume = 0.85
    crashSoundRef.current = crashAudio

    const glassAudio = new Audio('/glass_break.mp3')
    glassAudio.volume = 0.9
    glassSoundRef.current = glassAudio

    const bombAudio = new Audio('/bomb.mp3')
    bombAudio.volume = 1.0
    bombSoundRef.current = bombAudio
  }, [])

  const handleDynamiteExplode = useCallback((epicenter) => {
    setExplosionData(epicenter)
    setShakeActive(true)

    setTimeout(() => setShakeActive(false), 900)

    setTimeout(() => {
      tvBlastRef.current?.applyBlast(epicenter, EXPLOSION_FORCE)
      tubeBlastRef.current?.applyBlast(epicenter, EXPLOSION_FORCE)
      glassWindowRef.current?.applyBlast(epicenter, EXPLOSION_FORCE)
    }, 50)

    onExplode?.(epicenter)
  }, [onExplode])

  return (
    <>
      <color attach="background" args={['#f7f4ee']} />

      <ambientLight intensity={1.8} color="#fff5e6" />
      <directionalLight
        position={[6, 10, 4]}
        intensity={2.0}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={15}
        shadow-camera-bottom={-15}
      />

      <CameraShake active={shakeActive} />

      <Physics gravity={[0, -9.81, 0]}>
        <Floor />
        <Suspense fallback={null}>
          <Room />
        </Suspense>
        <Suspense
          fallback={
            <RigidBody type="fixed" position={[0, 3, -10.02]}>
              <mesh>
                <boxGeometry args={[ROOM_W, ROOM_H, 0.05]} />
                <meshStandardMaterial color="#cfe8ff" transparent opacity={0.15} />
              </mesh>
            </RigidBody>
          }
        >
          <GlassWindow ref={glassWindowRef} />
        </Suspense>

        <Suspense
          fallback={
            <RigidBody type="fixed" colliders="cuboid" position={[0, 1, 3]}>
              <mesh castShadow>
                <boxGeometry args={[1, 0.6, 0.3]} />
                <meshStandardMaterial color="#444" roughness={0.6} />
              </mesh>
            </RigidBody>
          }
        >
          <Tv ref={tvBlastRef} bodyRef={tvBodyRef} meshRef={tvMeshRef} crashSoundRef={crashSoundRef} />
        </Suspense>

        <Suspense
          fallback={
            <RigidBody type="fixed" colliders="cuboid" position={[2.5, 0.5, 3]}>
              <mesh castShadow>
                <boxGeometry args={[1.2, 0.06, 0.06]} />
                <meshStandardMaterial color="#e8e8e8" roughness={0.3} />
              </mesh>
            </RigidBody>
          }
        >
          <TubeLight ref={tubeBlastRef} bodyRef={tubeBodyRef} meshRef={tubeMeshRef} glassSoundRef={glassSoundRef} />
        </Suspense>

        <Suspense
          fallback={
            <RigidBody type="fixed" colliders="cuboid" position={[-2.5, 0.5, 3]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.06, 0.06, 0.6, 8]} />
                <meshStandardMaterial color="#8B0000" roughness={0.7} />
              </mesh>
            </RigidBody>
          }
        >
          <Dynamite bodyRef={dynamiteBodyRef} meshRef={dynamiteMeshRef} bombSoundRef={bombSoundRef} onExplode={handleDynamiteExplode} />
        </Suspense>

        {explosionData && <ExplosionEffect epicenter={explosionData} />}
      </Physics>

      <PointerLockControls />
    </>
  )
}

useGLTF.preload('/tv.glb')
useGLTF.preload('/tv_broken.glb')
useGLTF.preload('/tubelight.glb')
useGLTF.preload('/tubelight_broken.glb')
useGLTF.preload('/dynamite.glb')

const LOADING_MESSAGES = [
  { text: 'Setting up the room for you....', until: 3000 },
  { text: 'Get ready to break some stuff...', until: 6000 },
  { text: "Let's go!", until: 10000 },
]

const LOADING_KEYFRAMES = `
@keyframes loadingPulse {
  0%, 100% { opacity: 0.6; }
  50% { opacity: 1; }
}
@keyframes loadingFadeOut {
  0% { opacity: 1; }
  100% { opacity: 0; }
}
@keyframes loadingBarGrow {
  0% { width: 0%; }
  100% { width: 100%; }
}
`

function LoadingScreen({ onComplete }) {
  const isRetry = useRef(() => {
    const flag = sessionStorage.getItem('rageroom_retry')
    if (flag) { sessionStorage.removeItem('rageroom_retry'); return true }
    return false
  })
  const retryMode = useRef(isRetry.current())
  const [messageIndex, setMessageIndex] = useState(0)
  const [fadingOut, setFadingOut] = useState(false)
  const startTimeRef = useRef(Date.now())

  const totalDuration = retryMode.current ? 3000 : 10000

  useEffect(() => {
    if (retryMode.current) return
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTimeRef.current
      const idx = LOADING_MESSAGES.findIndex((m) => elapsed < m.until)
      if (idx >= 0) {
        setMessageIndex(idx)
      }
    }, 200)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const fadeTimer = setTimeout(() => setFadingOut(true), totalDuration - 1000)
    const doneTimer = setTimeout(() => onComplete(), totalDuration)
    return () => {
      clearTimeout(fadeTimer)
      clearTimeout(doneTimer)
    }
  }, [onComplete, totalDuration])

  return (
    <>
      <style>{LOADING_KEYFRAMES}</style>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 200,
          background: '#111',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          animation: fadingOut ? 'loadingFadeOut 1s ease-out forwards' : 'none',
          pointerEvents: fadingOut ? 'none' : 'auto',
        }}
      >
        <div
          style={{
            fontSize: 28,
            fontWeight: 700,
            color: '#fff',
            letterSpacing: 1.5,
            marginBottom: 48,
            fontFamily: "'Segoe UI', system-ui, sans-serif",
            textTransform: 'uppercase',
          }}
        >
          Rage Room
        </div>

        <div
          key={retryMode.current ? 'retry' : messageIndex}
          style={{
            fontSize: 20,
            color: '#e0e0e0',
            fontFamily: "'Segoe UI', system-ui, sans-serif",
            animation: 'loadingPulse 1.8s ease-in-out infinite',
            minHeight: 32,
            textAlign: 'center',
          }}
        >
          {retryMode.current ? 'Cleaning up & resetting it for you... 🧹' : LOADING_MESSAGES[messageIndex].text}
        </div>

        <div
          style={{
            marginTop: 40,
            width: 260,
            height: 4,
            background: 'rgba(255,255,255,0.15)',
            borderRadius: 2,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              background: '#e53935',
              borderRadius: 2,
              animation: `loadingBarGrow ${totalDuration / 1000}s linear forwards`,
            }}
          />
        </div>
      </div>
    </>
  )
}

const EXPLOSION_KEYFRAMES = `
@keyframes explosionFlicker {
  0%   { background: rgba(200, 0, 0, 0.0); }
  5%   { background: rgba(255, 30, 0, 0.85); }
  12%  { background: rgba(200, 0, 0, 0.4); }
  20%  { background: rgba(255, 50, 0, 0.9); }
  28%  { background: rgba(180, 0, 0, 0.35); }
  36%  { background: rgba(255, 20, 0, 0.95); }
  44%  { background: rgba(220, 0, 0, 0.5); }
  52%  { background: rgba(255, 40, 0, 0.88); }
  60%  { background: rgba(200, 0, 0, 0.6); }
  70%  { background: rgba(255, 10, 0, 0.92); }
  80%  { background: rgba(180, 0, 0, 0.7); }
  90%  { background: rgba(100, 0, 0, 0.85); }
  100% { background: rgba(0, 0, 0, 1.0); }
}
`

export default function App() {
  const [loading, setLoading] = useState(true)
  const [explosionPhase, setExplosionPhase] = useState(null)

  const handleLoadingComplete = useCallback(() => setLoading(false), [])

  const handleExplode = useCallback((epicenter) => {
    setExplosionPhase('active')
    setTimeout(() => {
      if (document.pointerLockElement) {
        document.exitPointerLock()
      }
    }, 2500)
  }, [])

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        position: 'relative',
        overflow: 'hidden',
        background: explosionPhase === 'done' ? '#000' : '#f7f4ee',
      }}
    >
      <Canvas
        shadows
        camera={{ position: [0, 1.65, 6], fov: 70, near: 0.1, far: 200 }}
        gl={{ antialias: true }}
      >
        <Scene onExplode={handleExplode} />
      </Canvas>

      {loading && <LoadingScreen onComplete={handleLoadingComplete} />}

      {!explosionPhase && (
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 20,
            height: 20,
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: '#ffffff',
              border: '2px solid rgba(0, 0, 0, 0.9)',
            }}
          />
        </div>
      )}

      {explosionPhase === 'active' && (
        <>
          <style>{EXPLOSION_KEYFRAMES}</style>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              zIndex: 100,
              animation: 'explosionFlicker 2.4s ease-in forwards',
            }}
            onAnimationEnd={() => setExplosionPhase('done')}
          />
        </>
      )}

      {explosionPhase === 'done' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: '#000',
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <button
            onClick={() => { sessionStorage.setItem('rageroom_retry', '1'); window.location.reload() }}
            style={{
              padding: '16px 48px',
              fontSize: 20,
              fontWeight: 700,
              fontFamily: "'Segoe UI', system-ui, sans-serif",
              color: '#fff',
              background: '#e53935',
              border: 'none',
              borderRadius: 8,
              cursor: 'pointer',
              letterSpacing: 1,
              textTransform: 'uppercase',
              transition: 'background 0.2s, transform 0.15s',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = '#ff5252'
              e.currentTarget.style.transform = 'scale(1.05)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = '#e53935'
              e.currentTarget.style.transform = 'scale(1)'
            }}
          >
            Go Again
          </button>
          <div
            style={{
              position: 'absolute',
              bottom: 32,
              fontSize: 13,
              color: 'rgba(255, 255, 255, 0.35)',
              fontFamily: "'Segoe UI', system-ui, sans-serif",
              letterSpacing: 0.5,
            }}
          >
            Designed and Built by Satvik Bansal 🤍
          </div>
        </div>
      )}
    </div>
  )
}

