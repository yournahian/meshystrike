import * as THREE from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { AABB, JumpPad } from './collision'

export const ARENA_HALF = 46

export interface World {
  group: THREE.Group
  colliders: AABB[]
  /** Solid walkable floors, stairs, ramps, and 2nd-floor walkways for smooth vertical navigation. */
  walkableMeshes: THREE.Object3D[]
  /** All solid opaque map meshes for accurate bullet raycasting. */
  hitMeshes: THREE.Object3D[]
  /** Working upward-launch jump pads extracted from Hero_Props. */
  jumpPads: JumpPad[]
  playerSpawn: THREE.Vector3
  /** Initial yaw (radians) facing Mid_Courtyard from Spawn_Blue. */
  playerYaw: number
  /** 5v5 Blue Team spawn points (West side, facing East toward Mid_Courtyard). */
  blueSpawns: THREE.Vector3[]
  /** 5v5 Red Team spawn points (East side, facing West toward Mid_Courtyard). */
  redSpawns: THREE.Vector3[]
  botSpawns: THREE.Vector3[]
  waypoints: THREE.Vector3[]
  /** Points where ambient haze drifts from. */
  hazeSources: THREE.Vector3[]
  /** Named group anchors extracted from `/maps/tech-outpost-full-map.glb`. */
  anchors: Record<string, THREE.Vector3>
  /** Resolves once `/maps/tech-outpost-full-map.glb` has loaded and collisions are built. */
  ready: Promise<void>
  dispose: () => void
}

const NON_SOLID_NAME = /gate_blue|gate_red|holo_barrier|water|ocean|sky|jumppad/i

function ancestorNames(obj: THREE.Object3D): string[] {
  const names: string[] = []
  let cur: THREE.Object3D | null = obj
  while (cur) {
    if (cur.name) names.push(cur.name)
    cur = cur.parent
  }
  return names
}

function createArchitecturalMicroMap(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, 128, 128)
    // Subtle architectural panel grid + fine concrete grain
    ctx.strokeStyle = 'rgba(40,40,40,0.22)'
    ctx.lineWidth = 1
    ctx.strokeRect(0.5, 0.5, 63, 63)
    ctx.strokeRect(64.5, 64.5, 63, 63)
    for (let i = 0; i < 650; i++) {
      const v = 112 + Math.floor(Math.random() * 32)
      ctx.fillStyle = `rgb(${v},${v},${v})`
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(6, 6)
  return tex
}

function isMaterialTransparent(mat: THREE.Material | THREE.Material[]): boolean {
  const list = Array.isArray(mat) ? mat : [mat]
  return list.every((m) => Boolean(m.transparent && m.opacity < 0.85))
}

export function buildWorld(scene: THREE.Scene, onReady?: () => void, maxAnisotropy = 8): World {
  const group = new THREE.Group()
  const colliders: AABB[] = []
  const walkableMeshes: THREE.Object3D[] = []
  const hitMeshes: THREE.Object3D[] = []
  const anchors: Record<string, THREE.Vector3> = {
    Spawn_Blue: new THREE.Vector3(-36, 0, 0),
    Spawn_Red: new THREE.Vector3(36, 0, 0),
    Mid_Courtyard: new THREE.Vector3(0, 0, 0),
    Left_Lane: new THREE.Vector3(0, 0, -24),
    Right_Lane: new THREE.Vector3(6, 0, 24),
  }
  const jumpPads: JumpPad[] = [
    // Immediate fallback coordinates matching Prop_jumppad in the GLB (refreshed from live nodes on load)
    { pos: new THREE.Vector3(-5.6, 0.2, 6.2), radius: 1.85, launchY: 16.5 },
    { pos: new THREE.Vector3(5.6, 0.2, 6.2), radius: 1.85, launchY: 16.5 },
    { pos: new THREE.Vector3(-5.6, 0.2, -6.4), radius: 1.85, launchY: 16.5 },
    { pos: new THREE.Vector3(5.6, 0.2, -6.4), radius: 1.85, launchY: 16.5 },
  ]

  // 5v5 Blue Team spawns inside Spawn_Blue (West, x ≈ -36, facing East toward Mid_Courtyard)
  const blueSpawns = [
    new THREE.Vector3(-38, 0.25, 0),
    new THREE.Vector3(-36, 0.25, -4),
    new THREE.Vector3(-36, 0.25, 4),
    new THREE.Vector3(-33, 0.25, -2.5),
    new THREE.Vector3(-33, 0.25, 2.5),
  ]

  // 5v5 Red Team spawns inside Spawn_Red (East, x ≈ +36, facing West toward Mid_Courtyard)
  const redSpawns = [
    new THREE.Vector3(38, 0.25, 0),
    new THREE.Vector3(36, 0.25, -4),
    new THREE.Vector3(36, 0.25, 4),
    new THREE.Vector3(33, 0.25, -2.5),
    new THREE.Vector3(33, 0.25, 2.5),
  ]

  const playerSpawn = blueSpawns[0].clone()
  const playerYaw = -Math.PI / 2 // Facing +X (East) toward Mid_Courtyard

  const botSpawns = [
    ...redSpawns.map((v) => v.clone()),
    new THREE.Vector3(20, 0.25, 0),
    new THREE.Vector3(10, 0.25, -16),
    new THREE.Vector3(0, 0.25, -26),
    new THREE.Vector3(10, 0.25, 20),
    new THREE.Vector3(-6, 0.25, 24),
  ]

  const waypoints = [
    [-22, 0], [22, 0], [0, -10], [0, 10], [-11, 0], [11, 0],
    [-10, -16], [10, -16], [0, -25], [-8, -26], [8, -26],
    [-10, 18], [10, 18], [4, 24], [-14, 14], [14, -14],
  ].map(([x, z]) => new THREE.Vector3(x, 0.25, z))

  // Floating red/grey haze removed for crisp competitive readability
  const hazeSources: THREE.Vector3[] = []

  scene.add(group)

  let disposed = false
  let loadedScene: THREE.Group | null = null
  const microBump = createArchitecturalMicroMap()

  const draco = new DRACOLoader()
  draco.setDecoderPath('/draco/')
  const loader = new GLTFLoader()
  loader.setDRACOLoader(draco)

  const ready = loader
    .loadAsync('/maps/tech-outpost-full-map.glb')
    .then((gltf) => {
      if (disposed) return
      const mapRoot = gltf.scene
      mapRoot.position.set(0, 0, 0)
      mapRoot.scale.setScalar(1)
      mapRoot.updateMatrixWorld(true)
      loadedScene = mapRoot
      group.add(mapRoot)

      const foundPads: JumpPad[] = []
      const box = new THREE.Box3()
      const size = new THREE.Vector3()
      const center = new THREE.Vector3()

      // Extract named group anchors (Spawn_Blue, Spawn_Red, Mid_Courtyard, Left_Lane, Right_Lane, Hero_Props)
      mapRoot.traverse((obj) => {
        if (/^(Spawn_Blue|Spawn_Red|Mid_Courtyard|Left_Lane|Right_Lane|Hero_Props)/i.test(obj.name)) {
          box.setFromObject(obj)
          if (!box.isEmpty()) {
            box.getCenter(center)
            const key = obj.name.startsWith('Left_Lane')
              ? 'Left_Lane'
              : obj.name.startsWith('Right_Lane')
                ? 'Right_Lane'
                : obj.name
            anchors[key] = new THREE.Vector3(center.x, box.min.y, center.z)
          }
        }
        if (/^Prop_jumppad/i.test(obj.name)) {
          box.setFromObject(obj)
          if (!box.isEmpty()) {
            box.getCenter(center)
            foundPads.push({
              pos: new THREE.Vector3(center.x, box.min.y, center.z),
              radius: 1.85,
              launchY: 16.5,
            })
          }
          // Hide the map's flat placeholder octagon so our high-detail Meshy jumppad.glb replaces it cleanly
          obj.visible = false
        }
      })
      if (foundPads.length > 0) {
        jumpPads.length = 0
        jumpPads.push(...foundPads)
      }

      // Traverse every mesh to enable shadows and build clean hybrid collisions
      mapRoot.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh) return

        const chain = ancestorNames(mesh)
        const inWalkableGroup = chain.some((n) => n === 'Walkable_Floors')
        const isNonSolidName = chain.some((n) => NON_SOLID_NAME.test(n))
        const isTransparent = isMaterialTransparent(mesh.material)

        mesh.castShadow = !isTransparent && !inWalkableGroup
        mesh.receiveShadow = true

        // Calibrate large map surfaces: crisp anisotropy, SRGB color maps, soft off-white/grey albedo, zero surface bloom
        if (!isTransparent && !isNonSolidName) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          for (const raw of mats) {
            const m = raw as THREE.MeshStandardMaterial
            if (!m?.isMeshStandardMaterial) continue
            if (m.map) {
              m.map.anisotropy = maxAnisotropy
              m.map.colorSpace = THREE.SRGBColorSpace
              m.map.needsUpdate = true
            } else if (!m.bumpMap) {
              m.bumpMap = microBump
              m.bumpScale = 0.016
            }
            // Prevent large walls/floors from glowing or blowing out under ACES + Bloom
            box.setFromObject(mesh)
            box.getSize(size)
            const isLargeSurface = inWalkableGroup || size.x > 2.2 || size.y > 2.0 || size.z > 2.2
            if (isLargeSurface) {
              const hsl = { h: 0, s: 0, l: 0 }
              m.color.getHSL(hsl)
              if (hsl.l > 0.83 && hsl.s < 0.15) {
                m.color.set('#C8CCD2')
              }
              m.roughness = Math.max(0.76, Math.min(0.92, m.roughness || 0.82))
              m.metalness = Math.min(0.1, m.metalness || 0.05)
              m.emissiveIntensity = 0
            }
            m.needsUpdate = true
          }
        }

        // Only explicit non-solid triggers/water/sky/gates are passable — glass windows & building walls MUST collide!
        if (isNonSolidName) return

        hitMeshes.push(mesh)

        box.setFromObject(mesh)
        if (box.isEmpty()) return
        box.getSize(size)

        // All Walkable_Floors meshes (floors, stairs, ramps, terraces, 2nd-floor roofs) are traversed via downward raycast
        if (inWalkableGroup) {
          walkableMeshes.push(mesh)
          return
        }

        // Also allow standing on elevated horizontal ledges, balconies, crates, and platforms
        if (!isTransparent && size.x >= 0.7 && size.z >= 0.7 && box.max.y > 0.25) {
          walkableMeshes.push(mesh)
        }

        // Skip very flat floor trims/plates so they never snag movement
        if (box.max.y <= 0.35 || size.y < 0.28) return

        // Pad paper-thin wall planes to at least 0.24m thickness so fast movement can never tunnel through them
        const padX = size.x < 0.24 ? (0.24 - size.x) * 0.5 : 0
        const padZ = size.z < 0.24 ? (0.24 - size.z) * 0.5 : 0

        colliders.push({
          minX: box.min.x - padX,
          maxX: box.max.x + padX,
          minY: box.min.y,
          maxY: box.max.y,
          minZ: box.min.z - padZ,
          maxZ: box.max.z + padZ,
        })
      })

      onReady?.()
    })
    .catch((err) => {
      console.error('[MeshyStrike] Failed to load Tech Outpost map GLB:', err)
    })

  return {
    group,
    colliders,
    walkableMeshes,
    hitMeshes,
    jumpPads,
    playerSpawn,
    playerYaw,
    blueSpawns,
    redSpawns,
    botSpawns,
    waypoints,
    hazeSources,
    anchors,
    ready,
    dispose: () => {
      disposed = true
      scene.remove(group)
      microBump.dispose()
      if (loadedScene) {
        loadedScene.traverse((o) => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          m.geometry?.dispose()
          const mats = Array.isArray(m.material) ? m.material : [m.material]
          mats.forEach((mat) => mat.dispose())
        })
      }
      draco.dispose()
    },
  }
}
