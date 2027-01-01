import * as THREE from 'three'

/**
 * Applies a GPU-light Valorant-style coral-red (#FF4655) Fresnel rim-glow to enemy meshes.
 * Injects directly into MeshStandardMaterial's fragment shader (zero extra draw calls).
 */
export function applyEnemyRimGlow(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh || !mesh.material) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const cloned = mats.map((raw) => {
      const mat = raw.clone() as THREE.MeshStandardMaterial
      if (!mat.isMeshStandardMaterial) return mat
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `
          vec3 _rimN = normalize( vNormal );
          vec3 _rimV = normalize( vViewPosition );
          float _rimF = pow( clamp( 1.0 - abs( dot( _rimN, _rimV ) ), 0.0, 1.0 ), 2.35 );
          gl_FragColor.rgb += vec3( 1.0, 0.275, 0.333 ) * _rimF * 1.15;
          #include <dithering_fragment>
          `,
        )
      }
      mat.customProgramCacheKey = () => 'meshy-enemy-rim-ff4655'
      mat.needsUpdate = true
      return mat
    })
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]
  })
}

/**
 * Creates a crisp Cyan (#00E5FF) floating chevron + callsign sprite for Blue teammates.
 * Uses depthTest: false so teammates are cleanly identifiable even through walls.
 */
export function createAllyTag(callsign: string): { sprite: THREE.Sprite; dispose: () => void } {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 96
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    // Callsign pill
    ctx.font = '700 28px "Barlow Condensed", "Rajdhani", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = 'rgba(15, 25, 35, 0.72)'
    const label = callsign.toUpperCase()
    const tw = Math.min(220, Math.max(88, ctx.measureText(label).width + 26))
    ctx.fillRect((256 - tw) / 2, 10, tw, 36)
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.85)'
    ctx.lineWidth = 2
    ctx.strokeRect((256 - tw) / 2, 10, tw, 36)
    ctx.fillStyle = '#00E5FF'
    ctx.fillText(label, 128, 29)

    // Sharp downward cyan chevron
    ctx.beginPath()
    ctx.moveTo(112, 58)
    ctx.lineTo(128, 76)
    ctx.lineTo(144, 58)
    ctx.lineWidth = 5
    ctx.strokeStyle = '#00E5FF'
    ctx.lineCap = 'square'
    ctx.lineJoin = 'miter'
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(1.25, 0.47, 1)
  sprite.position.set(0, 2.25, 0)
  sprite.renderOrder = 999

  return {
    sprite,
    dispose: () => {
      tex.dispose()
      mat.dispose()
    },
  }
}

/**
 * Creates a crisp #FF4655 floating enemy health bar sprite.
 * Uses depthTest: true so it NEVER renders through walls.
 */
export function createEnemyHealthBar(): {
  sprite: THREE.Sprite
  setRatio: (ratio: number) => void
  dispose: () => void
} {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 20
  const ctx = canvas.getContext('2d')
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace

  let lastPct = -1
  const draw = (ratio: number) => {
    const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)))
    if (pct === lastPct || !ctx) return
    lastPct = pct
    ctx.clearRect(0, 0, 128, 20)
    // Dark tactical frame
    ctx.fillStyle = 'rgba(15, 25, 35, 0.88)'
    ctx.fillRect(2, 4, 124, 12)
    // Coral-red HP fill
    const fillW = Math.round((120 * pct) / 100)
    ctx.fillStyle = '#FF4655'
    ctx.fillRect(4, 6, fillW, 8)
    // Crisp 1px border
    ctx.strokeStyle = 'rgba(236, 232, 225, 0.45)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(2, 4, 124, 12)
    tex.needsUpdate = true
  }
  draw(1)

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  })
  const sprite = new THREE.Sprite(mat)
  sprite.scale.set(0.95, 0.15, 1)
  sprite.position.set(0, 2.08, 0)
  sprite.visible = false

  return {
    sprite,
    setRatio: draw,
    dispose: () => {
      tex.dispose()
      mat.dispose()
    },
  }
}
