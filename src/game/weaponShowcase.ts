import * as THREE from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { WEAPONS, WEAPON_ORDER, type WeaponId } from './types'

export type ArmoryWeaponId = WeaponId

export const ARMORY_WEAPONS: { id: ArmoryWeaponId; label: string; path: string; title: string; text: string }[] = [
  {
    id: 'voidcore',
    label: 'Void-Core',
    path: WEAPONS.voidcore.modelPath,
    title: 'Void-Core Cannon',
    text: 'Black-and-gold open magnetic chamber suspending a miniature black-hole singularity. Fires purple gravity vortex blasts that pull enemies inward.',
  },
  {
    id: 'subzero',
    label: 'Sub-Zero Wub',
    path: WEAPONS.subzero.modelPath,
    title: 'Sub-Zero Wub',
    text: 'Heavy sonic bass shotgun with an oversized subwoofer barrel and live cyan waveform meter. Blasts close-range shockwaves with knockback.',
  },
  {
    id: 'prismarc',
    label: 'Prism Arc',
    path: WEAPONS.prismarc.modelPath,
    title: 'Prism Arc',
    text: 'Futuristic hard-light solar crossbow strung with a laser beam and blazing golden-orange plasma bolts for precision one-shot picks.',
  },
  {
    id: 'voltfang',
    label: 'Volt Fang',
    path: WEAPONS.voltfang.modelPath,
    title: 'Volt Fang',
    text: 'Six floating crimson-black blade segments linked by crackling neon-green plasma for lightning-fast slashes and mid-range energy lashes.',
  },
  {
    id: 'frostbite',
    label: 'Frostbite',
    path: WEAPONS.frostbite.modelPath,
    title: 'Frostbite Needle',
    text: 'High-RPM cryo-shard SMG topped with a glowing crystal tank and jagged ice barrel. Fires rapid ice-cyan shards that chill and slow targets.',
  },
]

const cache = new Map<string, Promise<GLTF>>()

function loadWeaponGltf(path: string): Promise<GLTF> {
  let p = cache.get(path)
  if (!p) {
    const draco = new DRACOLoader()
    draco.setDecoderPath('/draco/')
    const loader = new GLTFLoader()
    loader.setDRACOLoader(draco)
    p = loader.loadAsync(path).catch((err) => {
      cache.delete(path)
      throw err
    })
    cache.set(path, p)
  }
  return p
}

export function preloadArmoryWeapons() {
  for (const id of WEAPON_ORDER) {
    void loadWeaponGltf(WEAPONS[id].modelPath).catch(() => undefined)
  }
}

export async function loadArmoryWeaponMesh(id: ArmoryWeaponId): Promise<THREE.Group> {
  const def = WEAPONS[id] ?? WEAPONS.frostbite
  const gltf = await loadWeaponGltf(def.modelPath)
  const clone = gltf.scene.clone(true)
  clone.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) {
      m.castShadow = true
      m.receiveShadow = true
      const mats = Array.isArray(m.material) ? m.material : [m.material]
      const nextMats = mats.map((mat) => {
        const std = mat as THREE.MeshStandardMaterial
        if (!std.isMeshStandardMaterial) return mat
        const copy = std.clone()
        copy.envMapIntensity = 0.9
        copy.needsUpdate = true
        return copy
      })
      m.material = Array.isArray(m.material) ? nextMats : nextMats[0]
    }
  })
  // Normalize longest horizontal axis so every weapon sits cleanly on the gunsmith cradles
  const box = new THREE.Box3().setFromObject(clone)
  const size = box.getSize(new THREE.Vector3())
  const maxDim = Math.max(0.01, size.x, size.y, size.z)
  const targetLen = id === 'frostbite' ? 1.18 : id === 'prismarc' ? 1.56 : id === 'voltfang' ? 1.38 : 1.42
  clone.scale.setScalar(targetLen / maxDim)
  clone.updateMatrixWorld(true)
  const scaled = new THREE.Box3().setFromObject(clone)
  const center = scaled.getCenter(new THREE.Vector3())
  clone.position.set(-center.x, -scaled.min.y + 0.1, -center.z)
  const wrap = new THREE.Group()
  wrap.add(clone)
  return wrap
}
