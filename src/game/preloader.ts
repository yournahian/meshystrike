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
let fullPreloadPromise: Promise<void> | null = null
let fullPreloadDone = false

export interface LoadProgress {
  pct: number
  label: string
  loadedCount: number
  totalCount: number
  loadedMB: number
}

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

export function isGameFullyPreloaded(): boolean {
  return fullPreloadDone
}

/** Streams a single URL into browser HTTP cache while reporting real downloaded bytes. */
async function fetchWithBytes(url: string, onBytes: (delta: number) => void): Promise<void> {
  if (warmedUrls.has(url)) return
  try {
    const res = await fetch(url, { cache: 'force-cache' })
    if (!res.ok) return
    if (res.body) {
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) onBytes(value.byteLength)
      }
    } else {
      const buf = await res.arrayBuffer()
      onBytes(buf.byteLength)
    }
    warmedUrls.add(url)
  } catch {
    // individual network error falls back gracefully at runtime
  }
}

/**
 * Real full-game preloader (ZERO fake timers):
 * Downloads & caches the Tech Outpost map GLB, all 5 heroes, all 5 weapons, all 20 arena props,
 * key-art & portrait assets, decodes all 56 Web Audio samples, and waits for engine.warmup()
 * (map parse + WebGL shader compileAsync + warm-up frames) before reaching 100%.
 */
export async function preloadEntireGame(
  onProgress: (p: LoadProgress) => void,
  warmupFn?: () => Promise<void>,
): Promise<void> {
  if (fullPreloadDone) {
    onProgress({ pct: 100, label: 'ALL ASSETS READY', loadedCount: 1, totalCount: 1, loadedMB: 0 })
    return
  }
  if (fullPreloadPromise) {
    await fullPreloadPromise
    onProgress({ pct: 100, label: 'ALL ASSETS READY', loadedCount: 1, totalCount: 1, loadedMB: 0 })
    return
  }

  fullPreloadPromise = (async () => {
    soundEngine.resume()

    const urls: string[] = [
      '/images/auth-squad-keyart.jpg',
      '/maps/tech-outpost-full-map.glb',
      ...CHARACTERS.map((c) => c.modelPath),
      ...WEAPON_ORDER.map((id) => WEAPONS[id].modelPath),
      ...Object.values(PROP_PATHS),
      ...CHARACTERS.map((c) => `/images/heroes/${c.id}.jpg`),
      ...WEAPON_ORDER.map((id) => `/images/weapons/${id}.jpg`),
    ]

    const totalCount = urls.length + 2 // +1 audio bank, +1 GPU shader warmup
    let loadedCount = 0
    let loadedBytes = 0
    let currentLabel = 'CONNECTING TO ASSET CDN...'

    const emit = () => {
      const pct = Math.min(96, Math.round((loadedCount / totalCount) * 96))
      onProgress({
        pct,
        label: currentLabel,
        loadedCount,
        totalCount,
        loadedMB: loadedBytes / (1024 * 1024),
      })
    }
    emit()

    // Download assets with controlled concurrency (6 at a time) so browser doesn't stall
    let cursor = 0
    const worker = async () => {
      while (cursor < urls.length) {
        const url = urls[cursor++]
        const shortName = (url.split('/').pop() || 'asset').replace(/\.(glb|jpg|png)$/i, '').toUpperCase()
        currentLabel = `LOADING ${shortName}`
        emit()
        await fetchWithBytes(url, (delta) => {
          loadedBytes += delta
          emit()
        })
        loadedCount += 1
        emit()
      }
    }

    const audioTask = soundEngine.preloadAll().then(() => {
      loadedCount += 1
      currentLabel = 'AUDIO BANK DECODED'
      emit()
    })

    await Promise.all([
      audioTask,
      worker(),
      worker(),
      worker(),
      worker(),
      worker(),
      worker(),
    ])

    // Warm hero GLTF cache for instant Lobby & Match switching
    for (const c of CHARACTERS) preloadSoldier(c.modelPath)

    currentLabel = 'COMPILING 3D ARENA & SHADERS...'
    onProgress({
      pct: 97,
      label: currentLabel,
      loadedCount,
      totalCount,
      loadedMB: loadedBytes / (1024 * 1024),
    })

    if (warmupFn) {
      try {
        await warmupFn()
      } catch {
        // safe fallback
      }
    }

    loadedCount = totalCount
    fullPreloadDone = true
    onProgress({
      pct: 100,
      label: 'ARENA READY',
      loadedCount,
      totalCount,
      loadedMB: loadedBytes / (1024 * 1024),
    })
  })()

  try {
    await fullPreloadPromise
  } finally {
    fullPreloadPromise = null
  }
}

/** Match-entry preloader (instant if BootLoadingScreen already finished, otherwise waits for real completion). */
export async function preloadMatchAssets(
  onProgress: (pct: number, label: string) => void,
  warmupFn?: () => Promise<void>,
): Promise<void> {
  if (fullPreloadDone) {
    onProgress(90, 'SYNCING ARENA PIPELINE')
    if (warmupFn) {
      try { await warmupFn() } catch { /* ignore */ }
    }
    onProgress(100, 'READY FOR DEPLOYMENT')
    return
  }
  await preloadEntireGame(
    (p) => onProgress(p.pct, `${p.label}${p.loadedMB > 0.1 ? ` (${p.loadedMB.toFixed(1)} MB)` : ''}`),
    warmupFn,
  )
}
