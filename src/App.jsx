import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PointerLockControls, useGLTF, MeshTransmissionMaterial, useTexture } from '@react-three/drei'
import { Physics, RigidBody, CuboidCollider } from '@react-three/rapier'
import { Vector3 } from 'three'
import { RepeatWrapping, TextureLoader } from 'three'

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

function GlassWindow() {
  const [isShattered, setIsShattered] = useState(false)
  const [shards, setShards] = useState([])
  const glassBodyRef = useRef(null)
  const glassSoundRef = useRef(null)

  useEffect(() => {
    const audio = new Audio('/glass_break.mp3')
    audio.volume = 0.9
    glassSoundRef.current = audio
  }, [])

  const spawnShardExplosion = useCallback((worldPos) => {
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

      const outward = new Vector3(Math.random() - 0.5, Math.random() * 0.8, -1 - Math.random())
        .normalize()
        .multiplyScalar(3.0 + Math.random() * 4.0)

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

  const handleCollisionEnter = useCallback(
    (event) => {
      if (isShattered) return

      const body = glassBodyRef.current
      if (!body || !glassSoundRef.current) return

      const impact = event.totalForceMagnitude ?? 0
      const mediumThreshold = 0.8
      if (impact < mediumThreshold) return

      const audio = glassSoundRef.current
      audio.currentTime = 0
      audio.play().catch(() => {})

      const t = body.translation()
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
}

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

function Tv({ bodyRef, meshRef, crashSoundRef }) {
  const [isBroken, setIsBroken] = useState(false)
  const [debris, setDebris] = useState([])
  const [hasBeenThrown, setHasBeenThrown] = useState(false)
  const [collisionCount, setCollisionCount] = useState(0)

  const { scene: tvWhole } = useGLTF('/tv.glb')
  const { scene: tvBroken } = useGLTF('/tv_broken.glb')

  const camera = useThree((state) => state.camera)
  const throwStrength = 80

  const spawnDebris = useCallback((worldPos) => {
    const pieces = []
    for (let i = 0; i < 15; i++) {
      const kind = i < 10 ? 'plastic' : 'glass'
      const spread = 0.35
      const position = [
        worldPos.x + (Math.random() - 0.5) * spread,
        worldPos.y + 0.2 + Math.random() * 0.2,
        worldPos.z + (Math.random() - 0.5) * spread,
      ]

      const sizeBase = kind === 'glass' ? 0.08 : 0.11
      const size = [
        sizeBase * (0.6 + Math.random() * 1.2),
        sizeBase * (0.35 + Math.random() * 0.7),
        sizeBase * (0.6 + Math.random() * 1.2),
      ]

      const outward = new Vector3(Math.random() - 0.5, 0.8 + Math.random() * 0.8, Math.random() - 0.5)
        .normalize()
        .multiplyScalar(2.5 + Math.random() * 5.0)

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
  }, [])

  const spawnSingleDebrisPiece = useCallback((worldPos) => {
    const kind = 'plastic'
    const spread = 0.25
    const position = [
      worldPos.x + (Math.random() - 0.5) * spread,
      worldPos.y + 0.15 + Math.random() * 0.15,
      worldPos.z + (Math.random() - 0.5) * spread,
    ]

    const sizeBase = 0.09
    const size = [
      sizeBase * (0.7 + Math.random() * 0.8),
      sizeBase * (0.4 + Math.random() * 0.6),
      sizeBase * (0.7 + Math.random() * 0.8),
    ]

    const outward = new Vector3(Math.random() - 0.5, 0.7 + Math.random() * 0.6, Math.random() - 0.5)
      .normalize()
      .multiplyScalar(2.0 + Math.random() * 3.0)

    const piece = {
      id: `${Date.now()}-single-${Math.random()}`,
      kind,
      size,
      position,
      mass: 0.18,
      impulse: { x: outward.x, y: outward.y, z: outward.z },
      torqueImpulse: {
        x: (Math.random() - 0.5) * 0.4,
        y: (Math.random() - 0.5) * 0.4,
        z: (Math.random() - 0.5) * 0.4,
      },
    }

    setDebris((prev) => [...prev, piece])
  }, [])

  const handleCollisionEnter = useCallback(() => {
    const body = bodyRef.current
    if (!body || !crashSoundRef.current) return

    const audio = crashSoundRef.current
    audio.currentTime = 0
    audio.play().catch(() => {})

    if (!hasBeenThrown) {
      return
    }

    const t = body.translation()

    setCollisionCount((c) => {
      const next = c + 1
      // First real bounce: knock a single piece loose
      if (next === 1 && !isBroken) {
        spawnSingleDebrisPiece({ x: t.x, y: t.y, z: t.z })
      }
      // Second bounce (or later) and not yet broken: full shatter
      if (next >= 2 && !isBroken) {
        setIsBroken(true)
        spawnDebris({ x: t.x, y: t.y, z: t.z })
      }
      return next
    })
  }, [bodyRef, crashSoundRef, hasBeenThrown, isBroken, spawnDebris, spawnSingleDebrisPiece])

  const handlePointerDown = useCallback(
    (e) => {
      e.stopPropagation()
      const body = bodyRef.current
      if (!body || isBroken) return

      body.setBodyType('dynamic', true)

      const dir = new Vector3()
      camera.getWorldDirection(dir).normalize()

      body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      body.setAngvel({ x: 0, y: 0, z: 0 }, true)

      body.applyImpulse(
        {
          x: dir.x * throwStrength,
          y: dir.y * throwStrength + 5,
          z: dir.z * throwStrength,
        },
        true,
      )
      setHasBeenThrown(true)
    },
    [bodyRef, camera, isBroken],
  )

  const renderedModel = useMemo(() => {
    const model = isBroken ? tvBroken : tvWhole
    return <primitive ref={meshRef} object={model} castShadow receiveShadow onPointerDown={handlePointerDown} />
  }, [isBroken, tvBroken, tvWhole, meshRef, handlePointerDown])

  return (
    <>
      <RigidBody
        ref={bodyRef}
        colliders="hull"
        position={[0, 1, -3]}
        restitution={0.1}
        friction={0.8}
        linearDamping={0.05}
        angularDamping={0.05}
        onCollisionEnter={handleCollisionEnter}
      >
        {renderedModel}
      </RigidBody>

      {debris.map((piece) => (
        <DebrisPiece key={piece.id} piece={piece} />
      ))}
    </>
  )
}

function Scene() {
  const tvBodyRef = useRef(null)
  const tvMeshRef = useRef(null)
  const crashSoundRef = useRef(null)

  useEffect(() => {
    const audio = new Audio('/crash.mp3')
    audio.volume = 0.85
    crashSoundRef.current = audio
  }, [])

  return (
    <>
      <color attach="background" args={['#f7f4ee']} />

      <ambientLight intensity={1.8} />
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
          <GlassWindow />
        </Suspense>

        <Suspense
          fallback={
            <RigidBody colliders="cuboid" position={[0, 1, -3]}>
              <mesh castShadow>
                <boxGeometry args={[1, 0.6, 0.3]} />
                <meshStandardMaterial color="#444" roughness={0.6} />
              </mesh>
            </RigidBody>
          }
        >
          <Tv bodyRef={tvBodyRef} meshRef={tvMeshRef} crashSoundRef={crashSoundRef} />
        </Suspense>
      </Physics>

      <PointerLockControls />
    </>
  )
}

useGLTF.preload('/tv.glb')
useGLTF.preload('/tv_broken.glb')

export default function App() {
  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        position: 'relative',
        overflow: 'hidden',
        background: '#f7f4ee',
      }}
    >
      <Canvas
        shadows
        camera={{ position: [0, 1.65, 6], fov: 70, near: 0.1, far: 200 }}
        gl={{ antialias: true }}
      >
        <Scene />
      </Canvas>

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
    </div>
  )
}

