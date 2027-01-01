import * as THREE from 'three'
import { buildCharacter, holdRifleAcrossChest } from './characters'
import { attachSoldier, type EmoteId } from './soldierModel'
import type { Effects } from './effects'
import { buildTextures } from './textures'
import { buildDetailedRifle } from './weaponModels'
import { loadArmoryWeaponMesh, type ArmoryWeaponId } from './weaponShowcase'

export type ShowMode = 'armory' | 'operator' | 'movement' | 'threat' | 'sound' | 'hangar' | 'sheet' | 'palette' | 'pose'

export interface ShowScene {
  group: THREE.Group
  /** Rotated by the viewer's drag and the turntable. */
  subject: THREE.Object3D | null
  camera: { pos: [number, number, number]; target: [number, number, number]; fov: number }
  env: 'studio' | 'sky' | 'none'
  background: string
  fog?: { color: string; density: number }
  exposure: number
  /** Fraction of the screen width the picture is shifted right, to leave room for UI on the left. */
  viewShift?: number
  /** Resting yaw of the subject and how far the idle turntable sways it. */
  baseYaw?: number
  sway?: number
  bokeh?: { focus: number; aperture: number; maxblur: number }
  afterimage?: number
  setCharacter?: (modelPath: string, fallbackTint?: string | null) => void
  setWeapon?: (weaponId: ArmoryWeaponId) => void
  playEmote?: (emoteId: EmoteId | null) => void
  update: (t: number, dt: number, fx: Effects) => void
  dispose: () => void
}

const noop = () => undefined

function track<T extends { dispose: () => void }>(list: { dispose: () => void }[], o: T): T {
  list.push(o)
  return o
}

function spot(color: string, intensity: number, pos: [number, number, number], target: THREE.Object3D, angle = 0.4, shadow = true) {
  const l = new THREE.SpotLight(color, intensity, 0, angle, 0.55, 1.4)
  l.position.set(...pos)
  l.target = target
  l.castShadow = shadow
  l.shadow.mapSize.set(2048, 2048)
  l.shadow.bias = -0.0002
  return l
}

/** Prompt 3: rifle presentation on a dark gunsmith bench with out-of-focus tools. */
export function buildArmory(): ShowScene {
  const g = new THREE.Group()
  const owned: { dispose: () => void }[] = []
  const tex = buildTextures()
  owned.push(tex.metal.map, tex.metal.bump)
  const benchMat = track(owned, new THREE.MeshStandardMaterial({ map: tex.metal.map, bumpMap: tex.metal.bump, color: '#6b7380', roughness: 0.55, metalness: 0.7 }))
  const dark = track(owned, new THREE.MeshStandardMaterial({ color: '#15181d', roughness: 0.6, metalness: 0.5 }))
  const steel = track(owned, new THREE.MeshStandardMaterial({ color: '#8b95a3', roughness: 0.3, metalness: 0.95 }))
  const orange = track(owned, new THREE.MeshStandardMaterial({ color: '#c8581e', roughness: 0.5, metalness: 0.2 }))

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    track(owned, geo)
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
    return m
  }
  add(new THREE.BoxGeometry(9, 0.12, 3.4), benchMat, 0, -0.06, -0.4)
  add(new THREE.BoxGeometry(12, 5, 0.2), dark, 0, 2.4, -2.4)
  // out-of-focus tools
  add(new THREE.BoxGeometry(0.5, 0.42, 0.42), dark, -2.2, 0.21, -1.3)
  add(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 14), steel, -2.2, 0.67, -1.3)
  add(new THREE.BoxGeometry(0.9, 0.04, 0.12), steel, 1.9, 0.02, -0.9, 0, 0.6, 0)
  add(new THREE.BoxGeometry(0.7, 0.5, 0.5), orange, 2.5, 0.25, -1.5)
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 16), steel, 1.3, 0.15, -1.7)
  for (let i = 0; i < 9; i++) add(new THREE.BoxGeometry(0.05, 0.6 + (i % 3) * 0.2, 0.05), steel, -3.2 + i * 0.5, 1.9, -2.25)
  add(new THREE.BoxGeometry(1.4, 0.04, 0.3), dark, 0.6, 2.7, -2.2)
  // V-block cradles
  for (const x of [-0.45, 0.35]) {
    add(new THREE.BoxGeometry(0.12, 0.22, 0.26), dark, x, 0.11, 0)
    add(new THREE.BoxGeometry(0.14, 0.02, 0.08), orange, x, 0.23, 0)
  }

  const subject = new THREE.Group()
  const rifle = buildDetailedRifle({ suppressor: true, holo: false })
  rifle.group.scale.setScalar(1.15)
  rifle.group.rotation.set(0.05, 0, -0.04)
  rifle.group.position.set(0.1, 0.36, 0)
  subject.add(rifle.group)
  g.add(subject)

  let activeMeshyWeapon: THREE.Group | null = null
  let weaponReq = 0
  const setWeapon = (weaponId: ArmoryWeaponId) => {
    const req = ++weaponReq
    loadArmoryWeaponMesh(weaponId)
      .then((mesh) => {
        if (req !== weaponReq) return
        rifle.group.visible = false
        if (activeMeshyWeapon) {
          subject.remove(activeMeshyWeapon)
          activeMeshyWeapon = null
        }
        activeMeshyWeapon = mesh
        subject.add(mesh)
      })
      .catch((err) => {
        console.error('[ArcStrike] Failed to load 3D weapon:', weaponId, err)
        if (req !== weaponReq) return
        rifle.group.visible = true
      })
  }
  setWeapon('voidcore')

  // Realistic balanced gunsmith studio lighting (preserves real dark metal, polymer & carbon-fiber textures with zero white blowout)
  g.add(new THREE.AmbientLight('#c7d2e0', 0.38))
  g.add(new THREE.HemisphereLight('#dce6f2', '#2b3038', 0.5))
  g.add(spot('#fff4e0', 55, [2.2, 3.0, 2.6], subject, 0.55, false))
  g.add(spot('#9bc0ff', 38, [-2.8, 2.2, -1.8], subject, 0.6, false))
  g.add(spot('#ffe8c8', 24, [-1.4, 1.3, 2.8], subject, 0.6, false))

  return {
    group: g, subject, camera: { pos: [0.05, 0.72, 2.35], target: [0.05, 0.38, 0], fov: 32 }, env: 'studio', background: '#141922', exposure: 0.78,
    sway: 0.1,
    setWeapon,
    update: noop,
    dispose: () => {
      weaponReq++
      owned.forEach((o) => o.dispose())
      rifle.dispose()
    },
  }
}

/** Prompt 4: full-body operator concept sheet under strong side lighting. */
export function buildOperator(): ShowScene {
  const g = new THREE.Group()
  const owned: { dispose: () => void }[] = []
  const floorMat = track(owned, new THREE.MeshStandardMaterial({ color: '#0d1420', roughness: 0.35, metalness: 0.6 }))
  const floor = new THREE.Mesh(track(owned, new THREE.CircleGeometry(3.4, 64)), floorMat)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  g.add(floor)
  const ring = new THREE.Mesh(
    track(owned, new THREE.RingGeometry(1.05, 1.08, 96)),
    track(owned, new THREE.MeshBasicMaterial({ color: '#acc6e9', transparent: true, opacity: 0.6, toneMapped: false })),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.005
  g.add(ring)

  const subject = new THREE.Group()
  g.add(subject)
  let attach = attachSoldier(subject, 'ready', undefined, (sol) => sol.root.scale.setScalar(1.06))

  const setCharacter = (modelPath: string) => {
    attach.dispose()
    attach = attachSoldier(subject, 'ready', undefined, (sol) => sol.root.scale.setScalar(1.06), modelPath)
  }

  g.add(new THREE.AmbientLight('#26324a', 0.5))
  const key = new THREE.DirectionalLight('#fff3de', 4.6)
  key.position.set(4, 3, 0.6)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.left = -3
  key.shadow.camera.right = 3
  key.shadow.camera.top = 3
  key.shadow.camera.bottom = -1
  key.shadow.bias = -0.0003
  g.add(key)
  const rim = new THREE.DirectionalLight('#7aa2ff', 1.4)
  rim.position.set(-3, 2.5, -3)
  g.add(rim)

  return {
    group: g, subject, camera: { pos: [0, 1.15, 4.6], target: [0, 1.0, 0], fov: 32 }, env: 'studio', background: '#080d16', exposure: 0.95, sway: 0,
    setCharacter,
    update: (t) => {
      if (attach.active) attach.update(t)
    },
    dispose: () => {
      attach.dispose()
      owned.forEach((o) => o.dispose())
    },
  }
}

/** Prompt 1: waist-down counter-strafe on sunlit pavement with yellow lane markings. */
export function buildMovement(): ShowScene {
  const g = new THREE.Group()
  const owned: { dispose: () => void }[] = []
  const tex = buildTextures()
  tex.concrete.map.repeat.set(10, 5)
  tex.concrete.bump.repeat.set(10, 5)
  owned.push(tex.concrete.map, tex.concrete.bump)
  const road = new THREE.Mesh(
    track(owned, new THREE.PlaneGeometry(40, 20)),
    track(owned, new THREE.MeshStandardMaterial({ map: tex.concrete.map, bumpMap: tex.concrete.bump, bumpScale: 2.2, roughness: 0.95 })),
  )
  road.rotation.x = -Math.PI / 2
  road.receiveShadow = true
  g.add(road)
  const paint = track(owned, new THREE.MeshStandardMaterial({ color: '#e9b83a', roughness: 0.6 }))
  const strip = (x: number, z: number, w: number, d: number) => {
    const m = new THREE.Mesh(track(owned, new THREE.BoxGeometry(w, 0.01, d)), paint)
    m.position.set(x, 0.006, z)
    m.receiveShadow = true
    g.add(m)
  }
  strip(0, -0.9, 40, 0.16)
  strip(0, 1.4, 40, 0.16)
  for (let x = -18; x < 18; x += 2.2) strip(x, 0.25, 1.2, 0.12)

  const subject = new THREE.Group()
  const op = buildCharacter('ct')
  op.root.rotation.y = 0.3 // three-quarter to camera, strafing sideways along +X
  subject.add(op.root)
  g.add(subject)

  g.add(new THREE.AmbientLight('#8fb0e0', 0.5))
  const sun = new THREE.DirectionalLight('#fff0cf', 6.5)
  sun.position.set(-3, 3.2, 4)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = -4
  sun.shadow.camera.right = 4
  sun.shadow.camera.top = 3
  sun.shadow.camera.bottom = -3
  sun.shadow.bias = -0.0002
  g.add(sun)

  const T = 3.4
  let lastDust = 0
  return {
    group: g, subject: null, camera: { pos: [0.1, 0.72, 3.0], target: [0.1, 0.62, 0], fov: 36 }, env: 'sky', background: '#9db8d8',
    fog: { color: '#d9c9ac', density: 0.015 }, exposure: 1.1,
    update: (time, _dt, fx) => {
      const t = time % T
      const run = 2.4
      const stopAt = 0.9
      const brake = 0.1
      const x0 = 0.1 - (run * stopAt + (run * brake) / 2)
      let x: number
      if (t < stopAt) x = x0 + run * t
      else if (t < stopAt + brake) {
        const u = t - stopAt
        x = x0 + run * stopAt + run * (u - (u * u) / (2 * brake))
      } else x = x0 + run * stopAt + (run * brake) / 2
      subject.position.x = x
      const moving = t < stopAt + brake
      const amp = t < stopAt ? 0.5 : moving ? 0.5 * (1 - (t - stopAt) / brake) : 0
      const swing = Math.sin(time * 11) * amp
      const settle = Math.max(0, t - (stopAt + brake))
      const shift = 1 - Math.exp(-settle * 6)
      // lead boot plants and braces while the trailing leg shifts weight sideways
      op.legL.rotation.z = moving ? 0.14 + swing : 0.14 - 0.18 * shift
      op.legR.rotation.z = moving ? 0.14 - swing : 0.14 + 0.16 * shift
      op.legL.rotation.x = moving ? Math.abs(swing) * 0.3 : -0.05 * shift
      op.legR.rotation.x = moving ? -Math.abs(swing) * 0.3 : 0.18 * shift
      op.body.rotation.z = moving ? -0.1 : -0.1 + 0.18 * shift
      if (t > stopAt && t < stopAt + 0.28 && time - lastDust > 0.035) {
        lastDust = time
        fx.dust(new THREE.Vector3(subject.position.x + 0.12, 0.03, 0.12), 3, 1.7)
      }
      if (t < stopAt && time - lastDust > 0.2) {
        lastDust = time
        fx.dust(new THREE.Vector3(subject.position.x - 0.2, 0.03, 0.1), 1, 0.7)
      }
    },
    dispose: () => {
      owned.forEach((o) => o.dispose())
      op.dispose()
    },
  }
}

/** Prompt 5: hostile leaning out from a pillar, lit by his own muzzle flash in an orange-lit warehouse. */
export function buildThreat(): ShowScene {
  const g = new THREE.Group()
  const owned: { dispose: () => void }[] = []
  const concrete = track(owned, new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.9, metalness: 0.05 }))
  const floor = new THREE.Mesh(track(owned, new THREE.PlaneGeometry(40, 30)), track(owned, new THREE.MeshStandardMaterial({ color: '#16191f', roughness: 0.7, metalness: 0.3 })))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  g.add(floor)
  const pillar = new THREE.Mesh(track(owned, new THREE.BoxGeometry(1.1, 6, 1.1)), concrete)
  pillar.position.set(-0.75, 3, 0)
  pillar.castShadow = true
  pillar.receiveShadow = true
  g.add(pillar)
  for (const x of [-7, 6]) {
    const p = new THREE.Mesh(pillar.geometry, concrete)
    p.position.set(x, 3, -4)
    g.add(p)
  }
  const wall = new THREE.Mesh(track(owned, new THREE.BoxGeometry(30, 8, 0.3)), concrete)
  wall.position.set(0, 4, -8)
  g.add(wall)

  const subject = new THREE.Group()
  const foe = buildCharacter('hostile')
  foe.root.position.set(0.15, 0, 0.2)
  foe.root.rotation.y = -0.4
  foe.body.rotation.z = -0.22
  foe.armR.rotation.x = -1.3
  subject.add(foe.root)
  g.add(subject)

  g.add(new THREE.AmbientLight('#4a5c7a', 0.85))
  const lampMat = track(owned, new THREE.MeshBasicMaterial({ color: '#ff8a3d', toneMapped: false }))
  const lights: THREE.PointLight[] = []
  for (const [x, y, z] of [[-5, 4.5, -5], [5, 4.5, -5], [0.5, 5, -6.5]] as const) {
    const l = new THREE.PointLight('#ff9a4d', 120, 26, 2)
    l.position.set(x, y, z)
    g.add(l)
    lights.push(l)
    const bulb = new THREE.Mesh(track(owned, new THREE.SphereGeometry(0.22, 12, 10)), lampMat)
    bulb.position.set(x, y, z)
    g.add(bulb)
  }
  const flash = new THREE.Vector3()
  let nextFlash = 0
  let smokeT = 0
  return {
    group: g, subject, camera: { pos: [0.1, 1.45, 3.4], target: [0.2, 1.25, 0], fov: 34 }, env: 'studio', background: '#161a24',
    fog: { color: '#2a1b12', density: 0.028 }, exposure: 1.15, sway: 0,
    update: (t, dt, fx) => {
      lights.forEach((l, i) => (l.intensity = 80 + Math.sin(t * 2.2 + i * 2) * 25))
      if (t > nextFlash) {
        nextFlash = t + 0.16
        foe.muzzle.getWorldPosition(flash)
        fx.botFlash(flash)
        fx.gunSmoke(flash, new THREE.Vector3(0.2, 0.1, 0.5))
      }
      smokeT -= dt
      if (smokeT <= 0) {
        smokeT = 0.35
        fx.puff(new THREE.Vector3((Math.random() - 0.5) * 6, 0.3 + Math.random(), 1 + Math.random() * 2), new THREE.Vector3(0.2, 0.1, -0.05), 1.2, 4, 5, '#7b6a5c', 0.22)
      }
    },
    dispose: () => {
      owned.forEach((o) => o.dispose())
      foe.dispose()
    },
  }
}

/** Gunshot acoustics: a muzzle flash and crystalline sound rings racing down a blocky concrete corridor. */
export function buildSound(): ShowScene {
  const g = new THREE.Group()
  const owned: { dispose: () => void }[] = []
  const tex = buildTextures()
  owned.push(tex.concrete.map, tex.concrete.bump)
  const wallMat = track(owned, new THREE.MeshStandardMaterial({ map: tex.concrete.map, bumpMap: tex.concrete.bump, color: '#9aa4b2', roughness: 0.9 }))
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(track(owned, new THREE.BoxGeometry(w, h, d)), wallMat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
  }
  box(24, 0.3, 6, 0, -0.15, 0) // floor
  box(24, 0.3, 6, 0, 4.15, 0) // ceiling
  box(24, 4.4, 0.3, 0, 2, -2.9) // back wall
  for (const x of [-4, 1.5, 7]) {
    box(0.7, 4.3, 0.7, x, 2, -2.4) // blocky pillars
    box(0.7, 4.3, 0.7, x, 2, 2.4)
  }
  box(0.4, 1.4, 5.2, 10.5, 0.7, 0) // end-of-corridor block

  const subject = new THREE.Group()
  const rifle = buildDetailedRifle({ suppressor: false, holo: false })
  rifle.group.scale.setScalar(1.2)
  rifle.group.rotation.set(0, -Math.PI / 2, 0)
  rifle.group.position.set(-1.6, 1.3, 0)
  subject.add(rifle.group)
  g.add(subject)

  g.add(new THREE.AmbientLight('#5b6f8f', 1.15))
  const key = new THREE.PointLight('#dceaff', 75, 22, 2)
  key.position.set(-1, 3.6, 2)
  g.add(key)
  const rim = new THREE.PointLight('#ff9a4d', 45, 18, 2)
  rim.position.set(6, 2, -1.5)
  g.add(rim)

  const muzzle = new THREE.Vector3()
  const along = new THREE.Vector3(1, 0, 0)
  let next = 0.4
  return {
    group: g, subject: null, camera: { pos: [1.8, 1.55, 6.2], target: [2.6, 1.4, 0], fov: 38 }, env: 'studio', background: '#141a24',
    fog: { color: '#141a24', density: 0.015 }, exposure: 1.15, sway: 0,
    update: (t, _dt, fx) => {
      rifle.group.position.x = -1.6 - Math.max(0, 1 - (t % 1.1) * 8) * 0.06 // recoil shove
      if (t > next) {
        next = t + 1.1
        rifle.muzzle.getWorldPosition(muzzle)
        fx.botFlash(muzzle)
        fx.soundWave(muzzle, along, 2.2)
        fx.gunSmoke(muzzle, along)
        fx.burst(muzzle, along, '#ffe2b0', 12, 5)
      }
    },
    dispose: () => {
      owned.forEach((o) => o.dispose())
      rifle.dispose()
    },
  }
}

/**
 * Lobby: a sun-drenched sandy training hangar. Sunlight breaks through skylights as visible beams
 * and a CT operator stands in a breathing idle, rifle held across his chest.
 */
export function buildHangar(): ShowScene {
  const g = new THREE.Group()
  const owned: { dispose: () => void }[] = []

  // Sleek dark matte slate-navy Tech Outpost minimalist showcase stage (#0F1923)
  const floorMat = track(owned, new THREE.MeshStandardMaterial({ color: '#0f1923', roughness: 0.82, metalness: 0.22 }))
  const deckMat = track(owned, new THREE.MeshStandardMaterial({ color: '#162331', roughness: 0.52, metalness: 0.55 }))
  const wallMat = track(owned, new THREE.MeshStandardMaterial({ color: '#131f2c', roughness: 0.85, metalness: 0.2 }))
  const trimMat = track(owned, new THREE.MeshBasicMaterial({ color: '#ff4655', toneMapped: false }))
  const lineMat = track(owned, new THREE.MeshBasicMaterial({ color: '#ece8e1', transparent: true, opacity: 0.16, toneMapped: false }))

  const floor = new THREE.Mesh(track(owned, new THREE.PlaneGeometry(50, 50)), floorMat)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  g.add(floor)

  // Minimalist sharp octagonal tactical platform under the solo hero
  const deck = new THREE.Mesh(track(owned, new THREE.CylinderGeometry(1.5, 1.66, 0.06, 8)), deckMat)
  deck.position.set(0, -0.03, 0)
  deck.rotation.y = Math.PI / 8
  deck.receiveShadow = true
  g.add(deck)

  // Razor-sharp crimson hairline ring + outer subtle off-white tactical frame
  const podiumRingMat = track(
    owned,
    new THREE.MeshBasicMaterial({ color: '#ff4655', transparent: true, opacity: 0.72, toneMapped: false }),
  )
  const podiumRing = new THREE.Mesh(track(owned, new THREE.RingGeometry(1.14, 1.17, 64)), podiumRingMat)
  podiumRing.rotation.x = -Math.PI / 2
  podiumRing.position.y = 0.006
  g.add(podiumRing)

  const outerRing = new THREE.Mesh(track(owned, new THREE.RingGeometry(1.48, 1.495, 8)), lineMat)
  outerRing.rotation.x = -Math.PI / 2
  outerRing.rotation.z = Math.PI / 8
  outerRing.position.y = 0.005
  g.add(outerRing)

  // Subtle dark Tech Outpost architectural framing in background depth
  const addPillar = (x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) => {
    const m = new THREE.Mesh(track(owned, new THREE.BoxGeometry(w, h, d)), wallMat)
    m.position.set(x, y, z)
    m.rotation.y = ry
    m.receiveShadow = true
    g.add(m)
  }
  addPillar(-5.4, 3.5, -6.5, 1.2, 7.5, 1.6, 0.18)
  addPillar(5.4, 3.5, -6.5, 1.2, 7.5, 1.6, -0.18)
  addPillar(0, 6.4, -7.2, 14, 0.65, 1.1)
  const accentBar = new THREE.Mesh(track(owned, new THREE.BoxGeometry(0.04, 2.2, 0.04)), trimMat)
  accentBar.position.set(-4.72, 1.5, -5.72)
  g.add(accentBar)

  // Crisp studio-sunlit key light + cool coastal rim light + subtle crimson accent bounce
  const key = new THREE.DirectionalLight('#f4f7ff', 3.4)
  key.position.set(3.8, 6.2, 4.5)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -2, near: 1, far: 25 })
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.025
  g.add(key)

  g.add(new THREE.HemisphereLight('#8ec5fc', '#162230', 0.95))

  const rimCool = new THREE.DirectionalLight('#6ec8ff', 1.8)
  rimCool.position.set(-4.2, 3.2, -3.5)
  g.add(rimCool)

  const rimRed = new THREE.PointLight('#ff4655', 4.5, 8, 2)
  rimRed.position.set(-2.4, 1.1, -1.8)
  g.add(rimRed)

  // Solo 3D hero showcase slot
  const slot = new THREE.Group()
  g.add(slot)
  let attach = attachSoldier(slot, 'ready')

  const setCharacter = (modelPath: string) => {
    attach.dispose()
    attach = attachSoldier(slot, 'ready', undefined, undefined, modelPath)
  }

  const playEmote = (emoteId: EmoteId | null) => {
    attach.playEmote(emoteId)
  }

  return {
    group: g, subject: slot, camera: { pos: [0, 1.32, 4.65], target: [0, 1.0, 0], fov: 30 }, env: 'studio', background: '#0f1923',
    fog: { color: '#0f1923', density: 0.058 }, exposure: 1.02, viewShift: 0.05, baseYaw: 0.12, sway: 0.035,
    setCharacter,
    playEmote,
    update: (t) => {
      podiumRingMat.opacity = 0.65 + Math.sin(t * 2.0) * 0.15
      if (attach.active) attach.update(t)
    },
    dispose: () => {
      attach.dispose()
      owned.forEach((o) => o.dispose())
    },
  }
}
