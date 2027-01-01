import { useEffect, useState } from 'react'
import * as THREE from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CHARACTERS, type CharacterDef } from '@/lib/charactersRegistry'

const CACHE_PREFIX = 'meshy-hero-bust-v1:'
const memoryCache = new Map<string, string>()
let batchPromise: Promise<void> | null = null
const listeners = new Set<() => void>()

function readStored(id: string): string | null {
  if (memoryCache.has(id)) return memoryCache.get(id)!
  try {
    const raw = window.localStorage.getItem(CACHE_PREFIX + id)
    if (raw && raw.startsWith('data:image/')) {
      memoryCache.set(id, raw)
      return raw
    }
  } catch {
    // storage may be restricted
  }
  return null
}

function writeStored(id: string, dataUrl: string) {
  memoryCache.set(id, dataUrl)
  try {
    window.localStorage.setItem(CACHE_PREFIX + id, dataUrl)
  } catch {
    // quota exceeded or unavailable; memory cache still holds it
  }
}

/**
 * Renders a single hero GLB offscreen ONCE (head-to-chest 3/4 bust, relaxed idle pose — NEVER T-pose),
 * caches as WebP/PNG data URL in memory + localStorage, then disposes the offscreen renderer and resources.
 */
export async function renderHeroPortrait(hero: CharacterDef): Promise<string> {
  const cached = readStored(hero.id)
  if (cached) return cached

  const width = 192
  const height = 240
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(width, height, false)
  renderer.setPixelRatio(1)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(28, width / height, 0.05, 30)

  // Three-point esports portrait lighting: cool front-left key, #FF4655 back-right rim, soft fill
  const key = new THREE.DirectionalLight('#d8ecff', 2.4)
  key.position.set(-2.2, 2.6, 3.0)
  scene.add(key)

  const rim = new THREE.DirectionalLight('#FF4655', 2.8)
  rim.position.set(2.4, 2.2, -2.4)
  scene.add(rim)

  scene.add(new THREE.HemisphereLight('#c4dcff', '#1a2733', 0.95))

  const draco = new DRACOLoader()
  draco.setDecoderPath('/draco/')
  const loader = new GLTFLoader()
  loader.setDRACOLoader(draco)

  // Prefer the hero's idle.glb so we sample a relaxed idle pose (never T-pose)
  const idleUrl = hero.modelPath.replace(/\/(rigged|idle)\.glb$/i, '/idle.glb')
  try {
    const gltf = await loader.loadAsync(idleUrl)
    const root = gltf.scene
    scene.add(root)

    // Sample idle animation frame if available; otherwise lower upper-arm bones so never T-pose
    if (gltf.animations && gltf.animations.length > 0) {
      const mixer = new THREE.AnimationMixer(root)
      const action = mixer.clipAction(gltf.animations[0])
      action.play()
      mixer.update(0.25)
    } else {
      root.traverse((o) => {
        if ((o as THREE.Bone).isBone) {
          if (/left.*arm$/i.test(o.name) && !/fore/i.test(o.name)) o.rotation.z -= 1.05
          if (/right.*arm$/i.test(o.name) && !/fore/i.test(o.name)) o.rotation.z += 1.05
        }
      })
    }

    // Rotate ~20° toward 3/4 heroic view
    root.rotation.y = 0.35
    root.updateMatrixWorld(true)

    // Frame top ~35% (head-to-chest bust) uniformly via Box3 with slight headroom
    const box = new THREE.Box3().setFromObject(root)
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const h = Math.max(0.5, size.y)
    const bustCenterY = box.max.y - h * 0.175
    const bustHeight = h * 0.38
    const dist = (bustHeight / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.12

    camera.position.set(center.x, bustCenterY + h * 0.015, center.z + dist)
    camera.lookAt(center.x, bustCenterY, center.z)
    camera.updateProjectionMatrix()

    renderer.render(scene, camera)
    const webp = renderer.domElement.toDataURL('image/webp', 0.9)
    const dataUrl = webp.startsWith('data:image/webp') ? webp : renderer.domElement.toDataURL('image/png')
    writeStored(hero.id, dataUrl)

    // Dispose all GPU resources immediately
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) {
        m.geometry?.dispose()
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        for (const mat of mats) mat?.dispose()
      }
    })
    draco.dispose()
    renderer.dispose()
    return dataUrl
  } catch {
    draco.dispose()
    renderer.dispose()
    return `/images/heroes/${hero.id}.jpg`
  }
}

/** Pre-renders any uncached hero bust portraits sequentially offscreen without blocking UI. */
export function ensureAllHeroPortraits() {
  if (batchPromise) return batchPromise
  batchPromise = (async () => {
    for (const hero of CHARACTERS) {
      if (!readStored(hero.id)) {
        await renderHeroPortrait(hero)
        listeners.forEach((cb) => cb())
      }
    }
  })()
  return batchPromise
}

/** Returns a map of heroId -> cached offscreen bust portrait data URL (falls back to static jpg while rendering). */
export function useHeroPortraits(): Record<string, string> {
  const [, setTick] = useState(0)

  useEffect(() => {
    const onUpdate = () => setTick((t) => t + 1)
    listeners.add(onUpdate)
    void ensureAllHeroPortraits()
    return () => {
      listeners.delete(onUpdate)
    }
  }, [])

  const out: Record<string, string> = {}
  for (const h of CHARACTERS) {
    out[h.id] = readStored(h.id) ?? `/images/heroes/${h.id}.jpg`
  }
  return out
}
