import * as THREE from 'three'
import { isMobileDevice } from '@/lib/mobile'

function radialTexture(inner: string, outer: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2d canvas unavailable')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, inner)
  g.addColorStop(1, outer)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function starTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2d canvas unavailable')
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.18, 'rgba(255,236,190,0.95)')
  g.addColorStop(0.5, 'rgba(255,160,60,0.25)')
  g.addColorStop(1, 'rgba(255,120,30,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 256)
  ctx.translate(128, 128)
  ctx.globalCompositeOperation = 'lighter'
  const points = 8
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2 + 0.2
    const len = i % 2 === 0 ? 124 : 74
    const grad = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len)
    grad.addColorStop(0, 'rgba(255,250,230,0.95)')
    grad.addColorStop(1, 'rgba(255,170,60,0)')
    ctx.strokeStyle = grad
    ctx.lineWidth = i % 2 === 0 ? 7 : 4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len)
    ctx.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function puffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2d canvas unavailable')
  for (let i = 0; i < 9; i++) {
    const x = 64 + (Math.random() - 0.5) * 36
    const y = 64 + (Math.random() - 0.5) * 36
    const r = 26 + Math.random() * 22
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(255,255,255,0.55)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

interface Puff {
  sprite: THREE.Sprite
  vel: THREE.Vector3
  life: number
  max: number
  s0: number
  s1: number
  o: number
  spin: number
}

interface Shell {
  mesh: THREE.Mesh
  vel: THREE.Vector3
  spin: THREE.Vector3
  life: number
}

interface Wave {
  group: THREE.Group
  ring: THREE.Mesh
  lines: THREE.LineSegments
  life: number
  max: number
  delay: number
  size: number
}

const MAX_VOX = 360
const MAX_BLOOD_DECALS = 48
const MAX_WAVES = 12
const MAX_PUFFS = 160
const MAX_SHELLS = 24

interface Tracer {
  mesh: THREE.Mesh
  life: number
}

const MAX_PARTICLES = 500
const MAX_DECALS = 56

/** Tracers, impact sparks, bullet decals and muzzle flashes. */
export class Effects {
  private tracers: Tracer[] = []
  private tracerGeo = new THREE.BoxGeometry(0.012, 0.012, 1)
  private tracerMat = new THREE.MeshBasicMaterial({ color: '#ffe7b0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })

  private pPos = new Float32Array(MAX_PARTICLES * 3)
  private pCol = new Float32Array(MAX_PARTICLES * 3)
  private pVel = new Float32Array(MAX_PARTICLES * 3)
  private pLife = new Float32Array(MAX_PARTICLES)
  private pCursor = 0
  private points: THREE.Points

  private decals: THREE.Mesh[] = []
  private decalCursor = 0
  private decalGeo = new THREE.PlaneGeometry(0.2, 0.2)
  private decalMat: THREE.MeshBasicMaterial

  readonly flash: THREE.Group
  private flashMats: THREE.MeshBasicMaterial[] = []
  readonly flashLight = new THREE.PointLight('#ffcf8a', 0, 9, 2)
  private flashTime = 0
  private flashTex = starTexture()
  private puffTex = puffTexture()
  private puffs: Puff[] = []
  private puffCursor = 0
  private shells: Shell[] = []
  private shellCursor = 0
  private shellGeo = new THREE.CylinderGeometry(0.0065, 0.0075, 0.034, 10)
  private shellMat = new THREE.MeshStandardMaterial({ color: '#d9a441', metalness: 1, roughness: 0.28, envMapIntensity: 1.6 })
  // voxel particles: blocky blood, dust and debris drawn as one instanced mesh
  private vox: THREE.InstancedMesh
  private voxPos = new Float32Array(MAX_VOX * 3)
  private voxVel = new Float32Array(MAX_VOX * 3)
  private voxSpin = new Float32Array(MAX_VOX * 3)
  private voxRot = new Float32Array(MAX_VOX * 3)
  private voxLife = new Float32Array(MAX_VOX)
  private voxMax = new Float32Array(MAX_VOX)
  private voxSize = new Float32Array(MAX_VOX)
  private voxGrav = new Float32Array(MAX_VOX)
  private voxBlood = new Uint8Array(MAX_VOX)
  private voxCursor = 0
  private voxDummy = new THREE.Object3D()
  private voxColor = new THREE.Color()
  private bloodDecals: THREE.Mesh[] = []
  private bloodDecalCursor = 0
  private bloodDecalGeo = new THREE.PlaneGeometry(1, 1)
  private bloodDecalMat = new THREE.MeshBasicMaterial({ color: '#7a0000', polygonOffset: true, polygonOffsetFactor: -3, depthWrite: false })
  private impactLight = new THREE.PointLight('#3df2ff', 0, 8, 2)
  private impactT = 0
  /** Camera position; smoke fades out as it gets close so it never fogs the screen. */
  viewer: THREE.Vector3 | null = null
  private waves: Wave[] = []
  private waveCursor = 0
  private waveRingGeo = new THREE.RingGeometry(0.86, 1, 8)
  private waveLineGeo: THREE.BufferGeometry
  private botLights: THREE.PointLight[] = []
  private botLightT: number[] = []
  private botLightCursor = 0
  private botFlashSprites: THREE.Sprite[] = []
  private botFlashT: number[] = []
  private dotTex = radialTexture('rgba(0,0,0,0.85)', 'rgba(0,0,0,0)')
  private dmgNumbers: { sprite: THREE.Sprite; tex: THREE.CanvasTexture; mat: THREE.SpriteMaterial; life: number; max: number }[] = []

  constructor(private scene: THREE.Scene) {
    this.vox = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: true }), MAX_VOX)
    this.vox.frustumCulled = false
    this.vox.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.voxDummy.scale.setScalar(0)
    this.voxDummy.updateMatrix()
    for (let i = 0; i < MAX_VOX; i++) {
      this.vox.setMatrixAt(i, this.voxDummy.matrix)
      this.vox.setColorAt(i, this.voxColor.set('#ffffff'))
    }
    scene.add(this.vox)
    for (let i = 0; i < MAX_BLOOD_DECALS; i++) {
      const d = new THREE.Mesh(this.bloodDecalGeo, this.bloodDecalMat)
      d.visible = false
      scene.add(d)
      this.bloodDecals.push(d)
    }
    scene.add(this.impactLight)

    // Sharp acoustic vibration lines: short radial spokes of uneven length.
    const spokes: number[] = []
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (i % 2) * 0.08
      const r0 = 0.5 + (i % 3) * 0.06
      const r1 = 0.82 + (i % 4) * 0.05
      spokes.push(Math.cos(a) * r0, Math.sin(a) * r0, 0, Math.cos(a) * r1, Math.sin(a) * r1, 0)
    }
    this.waveLineGeo = new THREE.BufferGeometry()
    this.waveLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(spokes, 3))
    for (let i = 0; i < MAX_WAVES; i++) {
      const group = new THREE.Group()
      const ring = new THREE.Mesh(
        this.waveRingGeo,
        new THREE.MeshBasicMaterial({ color: '#bfe0ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }),
      )
      const lines = new THREE.LineSegments(
        this.waveLineGeo,
        new THREE.LineBasicMaterial({ color: '#e6f3ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }),
      )
      group.add(ring, lines)
      group.visible = false
      scene.add(group)
      this.waves.push({ group, ring, lines, life: 0, max: 0.4, delay: 0, size: 1 })
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3))
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    )
    this.points.frustumCulled = false
    scene.add(this.points)
    this.pLife.fill(0)
    this.pPos.fill(9999)

    this.decalMat = new THREE.MeshBasicMaterial({
      map: this.dotTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
    })
    for (let i = 0; i < MAX_DECALS; i++) {
      const d = new THREE.Mesh(this.decalGeo, this.decalMat)
      d.visible = false
      scene.add(d)
      this.decals.push(d)
    }

    this.flash = new THREE.Group()
    for (let i = 0; i < 2; i++) {
      const m = new THREE.MeshBasicMaterial({
        map: this.flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      })
      this.flashMats.push(m)
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), m)
      p.rotation.z = i * (Math.PI / 2)
      this.flash.add(p)
    }
    this.flash.visible = false
    this.flash.add(this.flashLight)

    for (let i = 0; i < MAX_PUFFS; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.puffTex, transparent: true, depthWrite: false, opacity: 0, fog: true })
      const sprite = new THREE.Sprite(mat)
      sprite.visible = false
      scene.add(sprite)
      this.puffs.push({ sprite, vel: new THREE.Vector3(), life: 0, max: 1, s0: 0.1, s1: 1, o: 0.5, spin: 0 })
    }
    for (let i = 0; i < MAX_SHELLS; i++) {
      const mesh = new THREE.Mesh(this.shellGeo, this.shellMat)
      mesh.visible = false
      mesh.castShadow = true
      scene.add(mesh)
      this.shells.push({ mesh, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0 })
    }
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight('#ffb060', 0, 14, 2)
      scene.add(l)
      this.botLights.push(l)
      this.botLightT.push(0)
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      )
      sp.visible = false
      scene.add(sp)
      this.botFlashSprites.push(sp)
      this.botFlashT.push(0)
    }
  }

  /** Crisp floating damage number rising from an enemy hit point (white body / #FF4655 headshot or crit). */
  damageNumber(pos: THREE.Vector3, amount: number, crit = false) {
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 64
    const ctx = c.getContext('2d')
    if (ctx) {
      ctx.font = `800 ${crit ? 42 : 34}px "Barlow Condensed", "Rajdhani", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const text = `${Math.max(1, Math.round(amount))}${crit ? '!' : ''}`
      ctx.lineWidth = 5
      ctx.strokeStyle = 'rgba(15, 25, 35, 0.92)'
      ctx.strokeText(text, 64, 34)
      ctx.fillStyle = crit ? '#FF4655' : '#ECE8E1'
      ctx.fillText(text, 64, 34)
    }
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })
    const sprite = new THREE.Sprite(mat)
    sprite.position.set(
      pos.x + (Math.random() - 0.5) * 0.28,
      pos.y + 0.22,
      pos.z + (Math.random() - 0.5) * 0.28,
    )
    const sc = crit ? 0.78 : 0.62
    sprite.scale.set(sc, sc * 0.5, 1)
    sprite.renderOrder = 1000
    this.scene.add(sprite)
    this.dmgNumbers.push({ sprite, tex, mat, life: 0.68, max: 0.68 })
  }

  /** Expanding crystalline sound rings and vibration lines travelling along the shot direction. */
  soundWave(pos: THREE.Vector3, dir: THREE.Vector3, size = 1, color = '#bfe0ff') {
    for (let n = 0; n < 2; n++) {
      const w = this.waves[this.waveCursor]
      this.waveCursor = (this.waveCursor + 1) % MAX_WAVES
      w.group.position.copy(pos).addScaledVector(dir, 0.05 + n * 0.08)
      w.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir)
      ;(w.ring.material as THREE.MeshBasicMaterial).color.set(color)
      ;(w.lines.material as THREE.LineBasicMaterial).color.set(color)
      w.life = w.max = 0.34 + n * 0.1
      w.delay = n * 0.05
      w.size = size * (n === 0 ? 1 : 1.35)
      w.group.visible = false
    }
  }

  /**
   * Burst of small tumbling cubes. Defaults match a blocky blood spray: tight cone,
   * fast out of the body, heavy gravity, short life.
   */
  voxels(
    pos: THREE.Vector3,
    dir: THREE.Vector3,
    colors: string[],
    count: number,
    o: { speed?: [number, number]; size?: [number, number]; life?: [number, number]; gravity?: number; coneDeg?: number; blood?: boolean } = {},
  ) {
    const [s0, s1] = o.speed ?? [4, 8]
    const [z0, z1] = o.size ?? [0.1, 0.25]
    const [l0, l1] = o.life ?? [0.4, 0.8]
    const cone = ((o.coneDeg ?? 25) * Math.PI) / 180
    const grav = o.gravity ?? 2.5
    const axis = dir.clone().normalize()
    const up = Math.abs(axis.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
    const t1 = new THREE.Vector3().crossVectors(axis, up).normalize()
    const t2 = new THREE.Vector3().crossVectors(axis, t1)
    for (let n = 0; n < count; n++) {
      const i = this.voxCursor
      this.voxCursor = (this.voxCursor + 1) % MAX_VOX
      const a = Math.random() * Math.PI * 2
      const r = Math.tan(Math.random() * cone)
      const v = axis.clone().addScaledVector(t1, Math.cos(a) * r).addScaledVector(t2, Math.sin(a) * r).normalize()
      const speed = s0 + Math.random() * (s1 - s0)
      this.voxPos.set([pos.x, pos.y, pos.z], i * 3)
      this.voxVel.set([v.x * speed, v.y * speed, v.z * speed], i * 3)
      this.voxSpin.set([(Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18], i * 3)
      this.voxRot.set([Math.random() * 6, Math.random() * 6, Math.random() * 6], i * 3)
      this.voxLife[i] = this.voxMax[i] = l0 + Math.random() * (l1 - l0)
      this.voxSize[i] = z0 + Math.random() * (z1 - z0)
      this.voxGrav[i] = grav
      this.voxBlood[i] = o.blood ? 1 : 0
      this.vox.setColorAt(i, this.voxColor.set(colors[Math.floor(Math.random() * colors.length)]))
    }
    if (this.vox.instanceColor) this.vox.instanceColor.needsUpdate = true
  }

  /** Dark red voxel spray in a tight cone, plus a few blocky red marks where drops land. */
  blood(pos: THREE.Vector3, dir: THREE.Vector3, headshot = false) {
    this.voxels(pos, dir, ['#8B0000', '#A30000', '#6e0000'], headshot ? 25 : 18, { blood: true })
  }

  bloodDecal(pos: THREE.Vector3, normal: THREE.Vector3, size = 0.2) {
    const d = this.bloodDecals[this.bloodDecalCursor]
    this.bloodDecalCursor = (this.bloodDecalCursor + 1) % MAX_BLOOD_DECALS
    d.visible = true
    d.position.copy(pos).addScaledVector(normal, 0.015)
    d.lookAt(pos.clone().add(normal))
    d.rotateZ(Math.floor(Math.random() * 4) * (Math.PI / 4))
    d.scale.set(size * (0.7 + Math.random() * 0.8), size * (0.7 + Math.random() * 0.8), 1)
  }

  /** Bullet impact: angular elemental sparks, voxel debris, and a short light flash. */
  impact(pos: THREE.Vector3, normal: THREE.Vector3, debris: string[] = ['#c9c2b2', '#a79f8e', '#8d8677'], color = '#8ff8ff') {
    this.burst(pos, normal, color, 10, 4.8)
    this.voxels(pos, normal, debris, 7, { speed: [1.5, 4.5], size: [0.04, 0.1], life: [0.35, 0.7], gravity: 1.6, coneDeg: 55 })
    this.impactLight.color.set(color)
    this.impactLight.position.copy(pos).addScaledVector(normal, 0.2)
    this.impactLight.intensity = 11
    this.impactT = 0.09
  }

  /** Soft billboard puff used for gun smoke, dust and ambient haze. */
  puff(pos: THREE.Vector3, vel: THREE.Vector3, size0: number, size1: number, life: number, color: THREE.ColorRepresentation, opacity: number) {
    const p = this.puffs[this.puffCursor]
    this.puffCursor = (this.puffCursor + 1) % MAX_PUFFS
    p.sprite.position.copy(pos)
    p.vel.copy(vel)
    p.life = p.max = life
    p.s0 = size0
    p.s1 = size1
    p.o = opacity
    p.spin = (Math.random() - 0.5) * 1.4
    const m = p.sprite.material
    m.color.set(color)
    m.rotation = Math.random() * Math.PI * 2
    p.sprite.scale.setScalar(size0)
    p.sprite.visible = true
  }

  /** Dust kicked up by boots. */
  dust(pos: THREE.Vector3, count: number, strength = 1) {
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 1.6 * strength, 0.4 + Math.random() * 0.9 * strength, (Math.random() - 0.5) * 1.6 * strength)
      this.puff(pos, v, 0.12, 0.7 + Math.random() * 0.5, 0.8 + Math.random() * 0.6, '#cdbb98', 0.38)
    }
    this.burst(pos.clone().setY(pos.y + 0.03), new THREE.Vector3(0, 1, 0), '#b9a57f', Math.round(6 * strength), 2.2)
  }

  gunSmoke(pos: THREE.Vector3, dir: THREE.Vector3) {
    // drift forward and up, away from the shooter
    const v = dir.clone().multiplyScalar(1.4 + Math.random() * 0.8).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.3 + Math.random() * 0.25, (Math.random() - 0.5) * 0.3))
    this.puff(pos, v, 0.04, 0.26 + Math.random() * 0.14, 0.8 + Math.random() * 0.5, '#cfd6e0', 0.22)
  }

  ejectShell(pos: THREE.Vector3, vel: THREE.Vector3) {
    const sh = this.shells[this.shellCursor]
    this.shellCursor = (this.shellCursor + 1) % MAX_SHELLS
    sh.mesh.position.copy(pos)
    sh.mesh.scale.setScalar(1)
    sh.mesh.visible = true
    sh.vel.copy(vel)
    sh.spin.set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30)
    sh.life = 4
  }

  /** Muzzle flash on an enemy: flash sprite plus one of three shared lights. */
  botFlash(pos: THREE.Vector3) {
    const i = this.botLightCursor
    this.botLightCursor = (this.botLightCursor + 1) % this.botLights.length
    this.botLights[i].position.copy(pos)
    this.botLights[i].intensity = 18
    this.botLightT[i] = 0.07
    const sp = this.botFlashSprites[i]
    sp.position.copy(pos)
    sp.scale.setScalar(0.55 + Math.random() * 0.3)
    sp.material.rotation = Math.random() * Math.PI
    sp.visible = true
    this.botFlashT[i] = 0.06
  }

  /** @param showSprite false while aiming down sights, so the flash never covers the target */
  muzzleFlash(scale = 1, showSprite = true, color = '#ffcf8a') {
    this.flash.visible = showSprite
    this.flash.scale.setScalar(scale * (0.8 + Math.random() * 0.5))
    this.flash.rotation.z = Math.random() * Math.PI
    this.flashLight.color.set(color)
    this.flashMats.forEach((m) => m.color.set(color))
    this.flashLight.intensity = (showSprite ? 16 : 4) * scale
    this.flashTime = 0.06
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3, color = '#3df2ff', thickness = 1) {
    const len = from.distanceTo(to)
    if (len < 0.5) return
    const mat = this.tracerMat.clone()
    mat.color.set(color)
    const mesh = new THREE.Mesh(this.tracerGeo, mat)
    mesh.position.copy(from).lerp(to, 0.5)
    mesh.lookAt(to)
    mesh.scale.set(thickness, thickness, len)
    this.scene.add(mesh)
    this.tracers.push({ mesh, life: 0.09 })
  }

  burst(pos: THREE.Vector3, normal: THREE.Vector3, color: THREE.ColorRepresentation, count: number, speed = 4) {
    const scaledCount = isMobileDevice() ? Math.max(2, Math.round(count * 0.4)) : count
    const c = new THREE.Color(color)
    for (let n = 0; n < scaledCount; n++) {
      const i = this.pCursor
      this.pCursor = (this.pCursor + 1) % MAX_PARTICLES
      this.pPos[i * 3] = pos.x
      this.pPos[i * 3 + 1] = pos.y
      this.pPos[i * 3 + 2] = pos.z
      const s = speed * (0.35 + Math.random())
      this.pVel[i * 3] = normal.x * s + (Math.random() - 0.5) * speed * 0.7
      this.pVel[i * 3 + 1] = normal.y * s + Math.random() * speed * 0.5
      this.pVel[i * 3 + 2] = normal.z * s + (Math.random() - 0.5) * speed * 0.7
      this.pCol[i * 3] = c.r
      this.pCol[i * 3 + 1] = c.g
      this.pCol[i * 3 + 2] = c.b
      this.pLife[i] = 0.35 + Math.random() * 0.45
    }
  }

  decal(pos: THREE.Vector3, normal: THREE.Vector3) {
    const d = this.decals[this.decalCursor]
    this.decalCursor = (this.decalCursor + 1) % MAX_DECALS
    d.visible = true
    d.position.copy(pos).addScaledVector(normal, 0.012)
    d.lookAt(pos.clone().add(normal))
    d.rotateZ(Math.random() * Math.PI)
    d.scale.setScalar(0.7 + Math.random() * 0.7)
  }

  update(dt: number) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]
      t.life -= dt
      const mat = t.mesh.material as THREE.MeshBasicMaterial
      mat.opacity = Math.max(0, t.life / 0.07)
      if (t.life <= 0) {
        this.scene.remove(t.mesh)
        mat.dispose()
        this.tracers.splice(i, 1)
      }
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pLife[i] <= 0) {
        this.pPos[i * 3 + 1] = -999
        continue
      }
      this.pLife[i] -= dt
      this.pVel[i * 3 + 1] -= 11 * dt
      this.pPos[i * 3] += this.pVel[i * 3] * dt
      this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt
      this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt
      if (this.pPos[i * 3 + 1] < 0.02) {
        this.pPos[i * 3 + 1] = 0.02
        this.pVel[i * 3 + 1] *= -0.3
        this.pVel[i * 3] *= 0.6
        this.pVel[i * 3 + 2] *= 0.6
      }
    }
    ;(this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true
    ;(this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true

    for (let i = 0; i < MAX_VOX; i++) {
      if (this.voxLife[i] <= 0) continue
      this.voxLife[i] -= dt
      const o = i * 3
      if (this.voxLife[i] <= 0) {
        this.voxDummy.scale.setScalar(0)
        this.voxDummy.updateMatrix()
        this.vox.setMatrixAt(i, this.voxDummy.matrix)
        continue
      }
      const landed = this.voxPos[o + 1] <= this.voxSize[i] / 2 + 0.001
      if (!landed) {
        this.voxVel[o + 1] -= 9.8 * this.voxGrav[i] * dt
        this.voxPos[o] += this.voxVel[o] * dt
        this.voxPos[o + 1] += this.voxVel[o + 1] * dt
        this.voxPos[o + 2] += this.voxVel[o + 2] * dt
        this.voxRot[o] += this.voxSpin[o] * dt
        this.voxRot[o + 1] += this.voxSpin[o + 1] * dt
        this.voxRot[o + 2] += this.voxSpin[o + 2] * dt
        if (this.voxPos[o + 1] <= this.voxSize[i] / 2) {
          this.voxPos[o + 1] = this.voxSize[i] / 2
          if (this.voxBlood[i]) {
            this.voxBlood[i] = 0
            if (Math.random() < 0.55) this.bloodDecal(new THREE.Vector3(this.voxPos[o], 0, this.voxPos[o + 2]), new THREE.Vector3(0, 1, 0), 0.12 + this.voxSize[i])
          }
          this.voxRot[o] = Math.round(this.voxRot[o] / (Math.PI / 2)) * (Math.PI / 2)
          this.voxRot[o + 2] = Math.round(this.voxRot[o + 2] / (Math.PI / 2)) * (Math.PI / 2)
        }
      }
      const fadeStart = this.voxMax[i] * 0.25
      const sc = this.voxSize[i] * Math.min(1, this.voxLife[i] / fadeStart)
      this.voxDummy.position.set(this.voxPos[o], this.voxPos[o + 1], this.voxPos[o + 2])
      this.voxDummy.rotation.set(this.voxRot[o], this.voxRot[o + 1], this.voxRot[o + 2])
      this.voxDummy.scale.setScalar(sc)
      this.voxDummy.updateMatrix()
      this.vox.setMatrixAt(i, this.voxDummy.matrix)
    }
    this.vox.instanceMatrix.needsUpdate = true
    if (this.impactT > 0) {
      this.impactT -= dt
      if (this.impactT <= 0) this.impactLight.intensity = 0
    }
    for (const w of this.waves) {
      if (w.life <= 0) continue
      if (w.delay > 0) {
        w.delay -= dt
        continue
      }
      w.life -= dt
      if (w.life <= 0) {
        w.group.visible = false
        continue
      }
      const k = 1 - w.life / w.max
      w.group.visible = true
      w.group.scale.setScalar(w.size * (0.06 + k * 1.1))
      // rings that pass close to the camera fade out instead of filling the screen
      const nearW = this.viewer ? Math.min(1, Math.max(0, (w.group.position.distanceTo(this.viewer) - 2.5) / 5)) : 1
      const fade = Math.pow(1 - k, 1.6) * nearW
      ;(w.ring.material as THREE.MeshBasicMaterial).opacity = 0.5 * fade
      ;(w.lines.material as THREE.LineBasicMaterial).opacity = 0.85 * fade
    }
    for (const p of this.puffs) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) {
        p.sprite.visible = false
        continue
      }
      const k = 1 - p.life / p.max
      p.sprite.position.addScaledVector(p.vel, dt)
      p.vel.multiplyScalar(Math.max(0, 1 - 1.6 * dt))
      p.sprite.scale.setScalar(p.s0 + (p.s1 - p.s0) * Math.sqrt(k))
      const near = this.viewer ? Math.min(1, Math.max(0, (p.sprite.position.distanceTo(this.viewer) - 0.9) / 1.6)) : 1
      p.sprite.material.opacity = p.o * near * near * Math.sin(Math.min(1, k * 6) * Math.PI * 0.5) * (1 - k)
      p.sprite.material.rotation += p.spin * dt
    }
    for (const sh of this.shells) {
      if (sh.life <= 0) continue
      sh.life -= dt
      if (sh.life <= 0) {
        sh.mesh.visible = false
        continue
      }
      sh.vel.y -= 9.8 * dt
      sh.mesh.position.addScaledVector(sh.vel, dt)
      sh.mesh.rotation.x += sh.spin.x * dt
      sh.mesh.rotation.y += sh.spin.y * dt
      sh.mesh.rotation.z += sh.spin.z * dt
      if (sh.mesh.position.y < 0.012) {
        sh.mesh.position.y = 0.012
        sh.vel.y *= -0.35
        sh.vel.x *= 0.55
        sh.vel.z *= 0.55
        sh.spin.multiplyScalar(0.5)
      }
      if (sh.life < 0.5) sh.mesh.scale.setScalar(sh.life / 0.5)
    }
    for (let i = 0; i < this.botLights.length; i++) {
      if (this.botLightT[i] > 0) {
        this.botLightT[i] -= dt
        if (this.botLightT[i] <= 0) this.botLights[i].intensity = 0
      }
      if (this.botFlashT[i] > 0) {
        this.botFlashT[i] -= dt
        if (this.botFlashT[i] <= 0) this.botFlashSprites[i].visible = false
      }
    }

    if (this.flashTime > 0) {
      this.flashTime -= dt
      if (this.flashTime <= 0) {
        this.flash.visible = false
        this.flashLight.intensity = 0
      }
    }

    for (let i = this.dmgNumbers.length - 1; i >= 0; i--) {
      const d = this.dmgNumbers[i]
      d.life -= dt
      d.sprite.position.y += dt * 1.15
      d.mat.opacity = Math.max(0, Math.min(1, (d.life / d.max) * 1.5))
      if (d.life <= 0) {
        this.scene.remove(d.sprite)
        d.tex.dispose()
        d.mat.dispose()
        this.dmgNumbers.splice(i, 1)
      }
    }
  }

  dispose() {
    this.tracers.forEach((t) => {
      this.scene.remove(t.mesh)
      ;(t.mesh.material as THREE.Material).dispose()
    })
    this.scene.remove(this.points)
    this.points.geometry.dispose()
    ;(this.points.material as THREE.Material).dispose()
    this.decals.forEach((d) => this.scene.remove(d))
    this.decalGeo.dispose()
    this.decalMat.dispose()
    this.tracerGeo.dispose()
    this.tracerMat.dispose()
    this.flashMats.forEach((m) => m.dispose())
    this.flashTex.dispose()
    this.dotTex.dispose()
    this.puffTex.dispose()
    this.scene.remove(this.vox)
    this.vox.geometry.dispose()
    ;(this.vox.material as THREE.Material).dispose()
    this.vox.dispose()
    this.bloodDecals.forEach((d) => this.scene.remove(d))
    this.bloodDecalGeo.dispose()
    this.bloodDecalMat.dispose()
    this.scene.remove(this.impactLight)
    this.waves.forEach((w) => {
      this.scene.remove(w.group)
      ;(w.ring.material as THREE.Material).dispose()
      ;(w.lines.material as THREE.Material).dispose()
    })
    this.waveRingGeo.dispose()
    this.waveLineGeo.dispose()
    this.puffs.forEach((p) => {
      this.scene.remove(p.sprite)
      p.sprite.material.dispose()
    })
    this.shells.forEach((sh) => this.scene.remove(sh.mesh))
    this.shellGeo.dispose()
    this.shellMat.dispose()
    this.botLights.forEach((l) => this.scene.remove(l))
    this.botFlashSprites.forEach((sp) => {
      this.scene.remove(sp)
      sp.material.dispose()
    })
    this.dmgNumbers.forEach((d) => {
      this.scene.remove(d.sprite)
      d.tex.dispose()
      d.mat.dispose()
    })
    this.dmgNumbers = []
  }
}
