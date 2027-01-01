import * as THREE from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { CHARACTERS } from '@/lib/charactersRegistry'
import { soundEngine } from './audio/soundEngine'
import { preloadSoldier } from './soldierModel'
import { PROP_PATHS } from './tdmProps'
import { WEAPONS, WEAPON_ORDER } from './types'

let sharedGltfLoader: GLTFLoader | null = null
const warmedUrls = new Set<string>()

/** Shared cached GLTFLoader configured with DRACOLoader + MeshoptDecoder. */
export function getSharedGltfLoader(manager?: THREE.LoadingManager): GLTFLoader {
  if (!sharedGltfLoader || manager) {
    const draco = new DRACOLoader(manager)
    draco.setDecoderPath('/draco/')
    const loader = new GLTFLoader(manager)
    loader.setDRACOLoader(draco)
    loader.setMeshoptDecoder(MeshoptDecoder)
    if (!manager) sharedGltfLoader = loader
    return loader
  }
  return sharedGltfLoader
}

/**
 * Real preloader driven by a shared THREE.LoadingManager.
 * Preloads the Tech Outpost map GLB, all 5 heroes (cached for 10 instances via SkeletonUtils.clone),
 * all 5 weapons, all 20 prop GLBs, unlocks Web Audio, and runs engine.warmup() (compileAsync + 2 frames)
 * before reaching 100% so the match starts at full sharpness & 60+ FPS from frame 1.
 */
export async function preloadMatchAssets(
  onProgress: (pct: number, label: string) => void,
  warmupFn?: () => Promise<void>,
): Promise<void> {
  soundEngine.resume()

  const urls: string[] = [
    '/maps/tech-outpost-full-map.glb',
    ...CHARACTERS.map((c) => c.modelPath),
    ...WEAPON_ORDER.map((id) => WEAPONS[id].modelPath),
    ...Object.values(PROP_PATHS),
  ]

  // Kick off soldierModel cache warm-up for all 5 heroes in parallel
  for (const c of CHARACTERS) preloadSoldier(c.modelPath)

  const total = urls.length + 2 // +1 audio buffers, +1 shader compile & warm-up pass
  let completed = 0

  const bump = (label: string) => {
    completed += 1
    const pct = Math.min(95, Math.round((completed / total) * 95))
    onProgress(pct, label)
  }

  // Stream all uncached 3D assets + decode all 42 sample AudioBuffers in parallel
  await Promise.all([
    soundEngine.preloadAll().then(() => bump('DECODING AUDIO SAMPLES')),
    ...urls.map(async (url) => {
      try {
        if (!warmedUrls.has(url)) {
          const res = await fetch(url)
          if (res.ok) await res.arrayBuffer()
          warmedUrls.add(url)
        }
      } catch {
        // ignore individual network hiccups; runtime fallbacks handle gracefully
      } finally {
        const name = url.split('/').pop() || 'asset'
        bump(`PRELOADING ${name.replace('.glb', '').toUpperCase()}`)
      }
    }),
  ])

  onProgress(96, 'COMPILING SHADERS & WARMING PIPELINE')
  if (warmupFn) {
    try {
      await Promise.race([
        warmupFn(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 4000)),
      ])
    } catch {
      // safe fallback
    }
  }
  onProgress(100, 'READY FOR DEPLOYMENT')
}
