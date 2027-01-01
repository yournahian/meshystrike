import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { buildSky } from './textures'
import { isMobileDevice } from '@/lib/mobile'
import type { GraphicsPreset } from '@/lib/settings'

export type Quality = 'high' | 'balanced'

/** Clean finish pass: zero chromatic aberration, zero intro blur, max 0.20 subtle vignette + damage edge. */
const FinishShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uDamage: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uDamage, uAspect;
    varying vec2 vUv;
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      vec2 c = (vUv - 0.5) * vec2(uAspect, 1.0);
      float r = length(c);
      float vig = smoothstep(0.95, 0.35, r);
      col *= mix(0.82, 1.0, vig);
      col = mix(col, vec3(col.r * 1.25 + 0.16, col.g * 0.45, col.b * 0.45), uDamage * (1.0 - vig) * 0.85);
      gl_FragColor = vec4(col, 1.0);
    }`,
}

export interface RenderRig {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  /** Separate depth-cleared scene + FOV 70 camera so FPS weapon & hands NEVER clip into walls. */
  vmScene: THREE.Scene
  vmCamera: THREE.PerspectiveCamera
  sun: THREE.DirectionalLight
  renderScale: number
  setDamage: (v: number) => void
  setFov: (fov: number) => void
  setBlur: (motion: number, gun: number) => void
  setGraphicsPreset: (preset: GraphicsPreset) => void
  warmup: () => Promise<void>
  render: (time: number) => void
  resize: () => void
  dispose: () => void
}

export function createRig(container: HTMLElement, quality: Quality): RenderRig {
  const mobile = isMobileDevice()
  const renderer = new THREE.WebGLRenderer({
    // MSAA on tile-based mobile GPUs cuts FPS in half; DPR scaling gives sharp edges at 60 FPS
    antialias: !mobile,
    powerPreference: 'high-performance',
  })
  let baseDpr = mobile
    ? Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.45 : 1.1)
    : Math.min(window.devicePixelRatio || 1, 2)
  let currentScale = 1.0
  let contextLost = false
  renderer.setPixelRatio(baseDpr * currentScale)
  // On mobile, shadows only on HIGH so LOW/MEDIUM run at smooth 50-60 FPS (avoids 2x geometry pass)
  renderer.shadowMap.enabled = mobile ? quality === 'high' : true
  renderer.shadowMap.type = mobile ? THREE.BasicShadowMap : THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = mobile ? 1.0 : 0.9
  renderer.outputColorSpace = THREE.SRGBColorSpace
  container.appendChild(renderer.domElement)
  renderer.domElement.classList.add('game-canvas-touch')
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'

  // Recover gracefully from iOS Safari / mobile WebGL context loss instead of staying black
  const onCtxLost = (e: Event) => {
    e.preventDefault()
    contextLost = true
  }
  const onCtxRestored = () => {
    contextLost = false
    resize()
  }
  renderer.domElement.addEventListener('webglcontextlost', onCtxLost, false)
  renderer.domElement.addEventListener('webglcontextrestored', onCtxRestored, false)

  const scene = new THREE.Scene()
  scene.fog = mobile ? new THREE.Fog('#C9D6E3', 42, 150) : new THREE.Fog('#C9D6E3', 60, 220)

  const camera = new THREE.PerspectiveCamera(90, 1, 0.05, mobile ? 260 : 450)
  camera.rotation.order = 'YXZ'
  scene.add(camera)

  // Separate First-Person Viewmodel overlay scene & FOV 70 camera (zero wall clipping)
  const vmScene = new THREE.Scene()
  const vmCamera = new THREE.PerspectiveCamera(70, 1, 0.02, 10)
  vmScene.add(vmCamera)
  const vmKey = new THREE.DirectionalLight('#fff2df', 1.9)
  vmKey.position.set(1.5, 2.5, 2.0)
  vmScene.add(vmKey)
  vmScene.add(new THREE.HemisphereLight('#BFD6FF', '#3A3F47', 0.85))

  // Lower-angle slightly warm directional sun so walls have natural directional shading (not flat head-on)
  const sunDir = new THREE.Vector3(-0.62, 0.48, -0.62).normalize()
  const sky = buildSky(sunDir)
  scene.add(sky)

  const pmrem = new THREE.PMREMGenerator(renderer)
  const envScene = new THREE.Scene()
  envScene.add(buildSky(sunDir))
  const envRT = pmrem.fromScene(envScene, 0.04, 0.1, 1000)
  scene.environment = envRT.texture
  scene.environmentIntensity = 0.55
  vmScene.environment = envRT.texture
  vmScene.environmentIntensity = 0.65

  const sun = new THREE.DirectionalLight('#fff1d6', 2.2)
  sun.position.copy(sunDir).multiplyScalar(85)
  sun.castShadow = mobile ? quality === 'high' : true
  const sm = mobile ? 512 : quality === 'high' ? 2048 : 1024
  sun.shadow.mapSize.set(sm, sm)
  sun.shadow.camera.left = -56
  sun.shadow.camera.right = 56
  sun.shadow.camera.top = 56
  sun.shadow.camera.bottom = -56
  sun.shadow.camera.near = 5
  sun.shadow.camera.far = 210
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.03
  scene.add(sun)
  scene.add(new THREE.HemisphereLight('#BFD6FF', '#3A3F47', 0.6))

  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  // Selective bloom on desktop high only (disabled on mobile for 60 FPS & low GPU memory)
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.4, 0.9)
  if (!mobile && quality === 'high') composer.addPass(bloom)
  composer.addPass(new OutputPass())
  const finish = new ShaderPass(FinishShader)
  composer.addPass(finish)

  const resize = () => {
    const w = Math.max(1, container.clientWidth)
    const h = Math.max(1, container.clientHeight)
    renderer.setPixelRatio(baseDpr * currentScale)
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    vmCamera.aspect = w / h
    vmCamera.updateProjectionMatrix()
    finish.uniforms.uAspect.value = w / h
  }
  resize()

  const warmup = async () => {
    try {
      const r = renderer as THREE.WebGLRenderer & {
        compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<void>
      }
      if (typeof r.compileAsync === 'function' && !mobile) {
        await Promise.race([
          Promise.all([r.compileAsync(scene, camera), r.compileAsync(vmScene, vmCamera)]),
          new Promise<void>((resolve) => window.setTimeout(resolve, 4000)),
        ])
      } else {
        renderer.compile(scene, camera)
        renderer.compile(vmScene, vmCamera)
      }
    } catch {
      renderer.compile(scene, camera)
      renderer.compile(vmScene, vmCamera)
    }
    // Render 2 warm-up frames before gameplay starts so pipelines are 100% hot
    for (let i = 0; i < 2; i++) {
      sky.position.copy(camera.position)
      composer.render()
      renderer.autoClear = false
      renderer.clearDepth()
      renderer.render(vmScene, vmCamera)
      renderer.autoClear = true
    }
  }

  return {
    renderer,
    scene,
    camera,
    vmScene,
    vmCamera,
    sun,
    get renderScale() {
      return currentScale
    },
    setDamage: (v) => {
      finish.uniforms.uDamage.value = v
    },
    setBlur: () => {
      // Intro/chromatic blur removed for razor-sharp competitive visibility
    },
    setFov: (fov) => {
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
    },
    setGraphicsPreset: (preset) => {
      const dpr = window.devicePixelRatio || 1
      if (mobile) {
        baseDpr = preset === 'low' ? 0.85 : preset === 'medium' ? Math.min(dpr, 1.15) : Math.min(dpr, 1.5)
        const wantShadows = preset === 'high'
        renderer.shadowMap.enabled = wantShadows
        sun.castShadow = wantShadows
        scene.fog =
          preset === 'low'
            ? new THREE.Fog('#C9D6E3', 36, 125)
            : preset === 'medium'
              ? new THREE.Fog('#C9D6E3', 48, 165)
              : new THREE.Fog('#C9D6E3', 60, 220)
        camera.far = preset === 'low' ? 200 : preset === 'medium' ? 260 : 400
      } else {
        baseDpr = preset === 'low' ? 1.0 : preset === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 2)
        renderer.shadowMap.enabled = preset !== 'low'
        sun.castShadow = preset !== 'low'
      }
      camera.updateProjectionMatrix()
      resize()
    },
    warmup,
    render: (_time) => {
      if (contextLost) return
      sky.position.copy(camera.position)
      if (mobile) {
        renderer.render(scene, camera)
      } else {
        composer.render()
      }
      // Draw first-person viewmodel in its own depth-cleared pass so gun & hands never clip walls
      renderer.autoClear = false
      renderer.clearDepth()
      renderer.render(vmScene, vmCamera)
      renderer.autoClear = true
    },
    resize,
    dispose: () => {
      renderer.domElement.removeEventListener('webglcontextlost', onCtxLost)
      renderer.domElement.removeEventListener('webglcontextrestored', onCtxRestored)
      composer.dispose()
      envRT.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
