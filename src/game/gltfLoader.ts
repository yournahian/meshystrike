import * as THREE from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { isMobileDevice } from '@/lib/mobile'

let sharedDraco: DRACOLoader | null = null
let sharedGltf: GLTFLoader | null = null

/**
 * Single shared DRACOLoader + GLTFLoader across the entire app.
 * Prevents spawning dozens of concurrent WASM Web Workers on mobile phones.
 */
export function getSharedGltfLoader(manager?: THREE.LoadingManager): GLTFLoader {
  if (!sharedDraco) {
    sharedDraco = new DRACOLoader()
    sharedDraco.setDecoderPath('/draco/')
    sharedDraco.setWorkerLimit(isMobileDevice() ? 2 : 4)
  }
  if (manager) {
    const loader = new GLTFLoader(manager)
    loader.setDRACOLoader(sharedDraco)
    loader.setMeshoptDecoder(MeshoptDecoder)
    return loader
  }
  if (!sharedGltf) {
    sharedGltf = new GLTFLoader()
    sharedGltf.setDRACOLoader(sharedDraco)
    sharedGltf.setMeshoptDecoder(MeshoptDecoder)
  }
  return sharedGltf
}
