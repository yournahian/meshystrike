import * as THREE from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { AABB } from './collision'
import type { MinimapEntity } from './types'

/**
 * Prop GLB registry under `/models/props/`.
 * Any generated Meshy `.glb` placed at these paths is auto-loaded, Box3-normalized to real-world
 * meters (`min.y = 0`), cloned cleanly, and swapped in place of the sleek tactical fallback.
 */
export const PROP_PATHS = {
  lootChest: '/models/props/loot-chest.glb',
  supplyPod: '/models/props/supply-drop-pod.glb',
  medkit: '/models/props/medkit-shield.glb',
  ammo: '/models/props/ammo-grenade.glb',
  deathBox: '/models/props/death-lootbox.glb',
  dropship: '/models/props/dropship.glb',
  hoverboard: '/models/props/hoverboard.glb',
  glider: '/models/props/glider.glb',
  jetpack: '/models/props/jetpack.glb',
  jumppad: '/models/props/jumppad.glb',
  arenaBuilding: '/models/props/arena-building.glb',
  coverBarrier: '/models/props/cover-barrier-crate.glb',
  wreckedHovercar: '/models/props/wrecked-hovercar.glb',
  treeCrystals: '/models/props/tree-crystals.glb',
  reactorTower: '/models/props/reactor-tower.glb',
  shieldGen: '/models/props/shield-dome.glb',
  upgradeKiosk: '/models/props/upgrade-station.glb',
  radarBeacon: '/models/props/recon-beacon.glb',
  reviveTerminal: '/models/props/revive-beacon.glb',
  stormPylon: '/models/props/storm-pylon.glb',
} as const

type PropKey = keyof typeof PROP_PATHS

interface PickupNode {
  kind: 'medkit' | 'ammo' | 'chest'
  mesh: THREE.Group
  pos: THREE.Vector3
  baseY: number
  cooldown: number
  maxCooldown: number
}

interface DeathBoxNode {
  mesh: THREE.Group
  pos: THREE.Vector3
  ttl: number
}

export interface PropTickResult {
  healHp: number
  addShield: number
  refillAmmo: boolean
  speedBoostSec: number
  damageBoostSec: number
  radarScanSec: number
  upgradeKioskNear: boolean
  radarNear: boolean
  interactPrompt: string
  banner: string
}

const propCache = new Map<PropKey, Promise<THREE.Group | null>>()

function makeLoader() {
  const draco = new DRACOLoader()
  draco.setDecoderPath('/draco/')
  const loader = new GLTFLoader()
  loader.setDRACOLoader(draco)
  return loader
}

const sharedLoader = makeLoader()

function loadPropTemplate(key: PropKey, targetMeters: number): Promise<THREE.Group | null> {
  let p = propCache.get(key)
  if (!p) {
    const url = PROP_PATHS[key]
    // HEAD check first so missing optional prop GLBs fail silently with zero console noise
    p = fetch(url, { method: 'HEAD' })
      .then((res) => {
        const ct = res.headers.get('content-type') || ''
        if (!res.ok || ct.includes('text/html')) return null
        return sharedLoader.loadAsync(url).then((gltf) => {
          const root = gltf.scene
          root.updateMatrixWorld(true)
          const box = new THREE.Box3().setFromObject(root)
          const size = box.getSize(new THREE.Vector3())
          const maxDim = Math.max(0.01, size.x, size.y, size.z)
          const sc = targetMeters / maxDim
          root.scale.setScalar(sc)
          root.updateMatrixWorld(true)
          const scaled = new THREE.Box3().setFromObject(root)
          const center = scaled.getCenter(new THREE.Vector3())
          root.position.set(-center.x, -scaled.min.y, -center.z)
          root.traverse((o) => {
            const m = o as THREE.Mesh
            if (m.isMesh) {
              m.castShadow = true
              m.receiveShadow = true
            }
          })
          const wrap = new THREE.Group()
          wrap.add(root)
          return wrap
        })
      })
      .catch(() => null)
    propCache.set(key, p)
  }
  return p
}

function buildSubtleRing(color: string, radius: number): THREE.Group {
  const g = new THREE.Group()
  const r = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.78, radius * 0.9, 32),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: THREE.DoubleSide, toneMapped: false }),
  )
  r.rotation.x = -Math.PI / 2
  r.position.y = 0.03
  g.add(r)
  return g
}

/**
 * Manages all 4 categories of interactive & environmental Meshy props on Tech Outpost:
 * Loot/Pickups, Mobility/Dropships, Zone/Match Terminals, and Dynamic Supply Drops & Death Boxes.
 */
export class TdmPropManager {
  readonly group = new THREE.Group()
  private pickups: PickupNode[] = []
  private deathBoxes: DeathBoxNode[] = []
  private dropships: { mesh: THREE.Group; baseY: number; phase: number }[] = []
  /** All grounded static props that snap flush to Walkable_Floors once the map GLB loads. */
  private groundedProps: { mesh: THREE.Group; yOffset: number }[] = []

  // Supply Drop Pod state (drops into Mid_Courtyard every 60s)
  private supplyPod: THREE.Group
  private supplyBeam: THREE.Mesh
  private supplyTimer = 18 // first drop arrives 18s into the match, then every 60s
  private supplyActive = false
  private supplyFalling = false
  private supplyPos = new THREE.Vector3(0, 0.2, 5.5)
  private supplySpotIdx = 0

  // Radar Beacon & Upgrade Kiosk coordinates
  private readonly radarPos = new THREE.Vector3(0, 0.25, -24)
  private readonly radarUpperPos = new THREE.Vector3(0, 7.9, -24)
  private radarCooldown = 0
  private readonly kioskBlue = new THREE.Vector3(-34, 0.2, -7.8)
  private readonly kioskRed = new THREE.Vector3(34, 0.2, 7.8)

  // Spawn exit sprint boost gate (Blue exits x > -28)
  private wasInBlueSpawn = true
  private disposed = false

  constructor(private scene: THREE.Scene) {
    this.scene.add(this.group)

    // 1. Medkit / Shield Pickups in Left_Lane (Tech Lab) & Right_Lane (Crystal Terrace)
    for (const [x, y, z] of [[-4, 0.22, -24], [6, 0.22, -16], [0, 0.22, 22], [11, 0.22, 24]] as const) {
      this.addPickup('medkit', 'medkit', new THREE.Vector3(x, y, z), '#39ff88', 0.65, 0.42, 0.45, 20)
    }

    // 2. Ammo / Gravity Grenade Pickups near spawn exits & mid-lane cover
    for (const [x, y, z] of [[-25, 0.22, -4], [25, 0.22, 4], [-10, 0.22, 6.5], [10, 0.22, -6.5]] as const) {
      this.addPickup('ammo', 'ammo', new THREE.Vector3(x, y, z), '#ff9b26', 0.6, 0.38, 0.45, 20)
    }

    // 3. Loot Chests in Left_Lane & Right_Lane (30s cooldown)
    for (const [x, y, z] of [[0, 0.2, -29], [8, 0.2, 28]] as const) {
      this.addPickup('chest', 'lootChest', new THREE.Vector3(x, y, z), '#38e8ff', 1.1, 0.65, 0.7, 30)
    }

    // 4. Supply Drop Pod + Golden Beacon Beam (Mid_Courtyard, every 60s)
    this.supplyPod = this.mountProp('supplyPod', 2.2, '#ff4655', 1.4, 2.0, 1.4, true)
    this.supplyPod.visible = false
    this.supplyBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.55, 28, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: '#ffd35c', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    )
    this.supplyBeam.position.y = 14
    this.supplyPod.add(this.supplyBeam)
    this.group.add(this.supplyPod)

    // 5. Hovering VTOL Dropships above Spawn_Blue & Spawn_Red
    for (const [x, y, z, ry, phase] of [[-36, 15.5, -2, Math.PI / 2, 0], [36, 15.5, 2, -Math.PI / 2, 2.4]] as const) {
      const ship = this.mountProp('dropship', 8.5, '#38bdf8', 5.2, 2.1, 3.6, false)
      ship.position.set(x, y, z)
      ship.rotation.y = ry
      this.group.add(ship)
      this.dropships.push({ mesh: ship, baseY: y, phase })
    }

    // 6. Parked Hoverboard, Glider & Jetpack at Spawn_Blue perimeter (>6m clear of spawn points)
    const hbBlue = this.mountProp('hoverboard', 1.2, '#e879f9', 1.1, 0.2, 0.4, true)
    hbBlue.position.set(-34.5, 0.0, 7.6)
    hbBlue.rotation.y = 0.4
    this.group.add(hbBlue)
    this.groundedProps.push({ mesh: hbBlue, yOffset: 0.02 })

    const glBlue = this.mountProp('glider', 1.6, '#38e8ff', 1.4, 0.45, 0.9, false)
    glBlue.position.set(-41.5, 0.0, -7.2)
    glBlue.rotation.y = -0.35
    this.group.add(glBlue)
    this.groundedProps.push({ mesh: glBlue, yOffset: 0.02 })

    const jpBlue = this.mountProp('jetpack', 0.95, '#38bdf8', 0.6, 0.85, 0.45, true)
    jpBlue.position.set(-37.2, 0.0, 7.6)
    jpBlue.rotation.y = Math.PI
    this.group.add(jpBlue)
    this.groundedProps.push({ mesh: jpBlue, yOffset: 0.02 })

    // 6b. Launch Jump Pads at the 4 Mid_Courtyard launch triggers (replacing flat green placeholder octagons)
    for (const [x, z] of [[-5.6, 6.2], [5.6, 6.2], [-5.6, -6.4], [5.6, -6.4]] as const) {
      const pad = this.mountProp('jumppad', 2.2, '#38e8ff', 1.8, 0.28, 1.8, false)
      pad.position.set(x, 0.0, z)
      this.group.add(pad)
      this.groundedProps.push({ mesh: pad, yOffset: 0.0 })
    }

    // 6c. Map & Environment High-Detail Meshy Props (grounded flush on Walkable_Floors)
    const reactor = this.mountProp('reactorTower', 7.2, '#38e8ff', 2.2, 7.2, 2.2, false)
    reactor.position.set(0, 0.0, 0)
    this.group.add(reactor)
    this.groundedProps.push({ mesh: reactor, yOffset: 0.0 })

    const wreck = this.mountProp('wreckedHovercar', 4.0, '#ff4655', 3.6, 1.4, 2.0, false)
    wreck.position.set(14, 0.0, 21)
    wreck.rotation.y = -0.45
    this.group.add(wreck)
    this.groundedProps.push({ mesh: wreck, yOffset: 0.0 })

    for (const [x, z, ry] of [[-14, -3.5, Math.PI / 2], [14, 3.5, -Math.PI / 2]] as const) {
      const bar = this.mountProp('coverBarrier', 2.6, '#38e8ff', 2.4, 1.3, 0.8, false)
      bar.position.set(x, 0.0, z)
      bar.rotation.y = ry
      this.group.add(bar)
      this.groundedProps.push({ mesh: bar, yOffset: 0.0 })
    }

    for (const [x, z, ry] of [[-12, 29, 0.4], [20, 28, -0.8]] as const) {
      const tree = this.mountProp('treeCrystals', 4.2, '#a855f7', 3.0, 4.2, 3.0, false)
      tree.position.set(x, 0.0, z)
      tree.rotation.y = ry
      this.group.add(tree)
      this.groundedProps.push({ mesh: tree, yOffset: 0.0 })
    }

    const outpost = this.mountProp('arenaBuilding', 7.8, '#38bdf8', 7.0, 4.5, 6.0, false)
    outpost.position.set(-25, 0.0, -24)
    outpost.rotation.y = 0.25
    this.group.add(outpost)
    this.groundedProps.push({ mesh: outpost, yOffset: 0.0 })

    // 7. Zone & Match Props: Upgrade Kiosks, Revive Terminals, Shield Generators, Radar Beacons, Storm Pylons
    for (const p of [this.kioskBlue, this.kioskRed]) {
      const k = this.mountProp('upgradeKiosk', 2.1, '#ff9b26', 1.1, 2.0, 0.85, true)
      k.position.copy(p)
      k.rotation.y = p.x < 0 ? 0 : Math.PI
      this.group.add(k)
      this.groundedProps.push({ mesh: k, yOffset: 0.0 })
    }
    for (const [x, z] of [[-42.5, 0], [42.5, 0]] as const) {
      const rev = this.mountProp('reviveTerminal', 1.8, '#39ff88', 1.2, 1.5, 1.2, false)
      rev.position.set(x, 0.0, z)
      this.group.add(rev)
      this.groundedProps.push({ mesh: rev, yOffset: 0.0 })
    }
    for (const [x, z] of [[-28, 3.2], [28, -3.2]] as const) {
      const gen = this.mountProp('shieldGen', 1.4, '#38bdf8', 1.2, 0.65, 1.2, false)
      gen.position.set(x, 0.0, z)
      this.group.add(gen)
      this.groundedProps.push({ mesh: gen, yOffset: 0.0 })
    }
    for (const rp of [this.radarPos, this.radarUpperPos]) {
      const rad = this.mountProp('radarBeacon', 1.8, '#ff4655', 0.85, 1.75, 0.85, true)
      rad.position.copy(rp)
      this.group.add(rad)
      if (rp === this.radarPos) this.groundedProps.push({ mesh: rad, yOffset: 0.0 })
    }
    for (const [x, z] of [[-44, -32], [44, -32], [-44, 32], [44, 32], [0, -39], [0, 36]] as const) {
      const pylon = this.mountProp('stormPylon', 4.2, '#ff4655', 0.9, 4.2, 0.9, false)
      pylon.position.set(x, 0.0, z)
      this.group.add(pylon)
      this.groundedProps.push({ mesh: pylon, yOffset: 0.0 })
    }
  }

  /** Snaps every grounded prop and pickup mathematically flush onto Walkable_Floors and registers solid prop colliders. */
  groundAll(getFloorY: (x: number, z: number) => number, outColliders?: AABB[]) {
    for (const g of this.groundedProps) {
      const fy = getFloorY(g.mesh.position.x, g.mesh.position.z)
      g.mesh.position.y = fy + g.yOffset
    }
    for (const p of this.pickups) {
      const fy = getFloorY(p.pos.x, p.pos.z)
      p.baseY = fy + (p.kind === 'chest' ? 0.0 : 0.14)
      p.pos.y = p.baseY
      p.mesh.position.y = p.baseY
    }
    this.supplyPos.y = getFloorY(this.supplyPos.x, this.supplyPos.z)

    // Register static solid AABB colliders for all major Meshy environment buildings, cover, towers & pylons
    if (outColliders) {
      const addBox = (x: number, z: number, w: number, h: number, d: number) => {
        const y0 = getFloorY(x, z)
        outColliders.push({
          minX: x - w / 2,
          maxX: x + w / 2,
          minY: y0,
          maxY: y0 + h,
          minZ: z - d / 2,
          maxZ: z + d / 2,
        })
      }
      // Modular Arena Building (-25, -24)
      addBox(-25, -24, 6.8, 4.6, 5.8)
      // Center Reactor Tower (0, 0)
      addBox(0, 0, 2.3, 7.2, 2.3)
      // Wrecked Hover-Car Cover (14, 21)
      addBox(14, 21, 3.4, 1.5, 2.1)
      // Mid Courtyard Energy Cover Barriers (-14, -3.5) and (14, 3.5)
      addBox(-14, -3.5, 0.9, 1.4, 2.4)
      addBox(14, 3.5, 0.9, 1.4, 2.4)
      // Stylized Crystal Trees (-12, 29) and (20, 28)
      addBox(-12, 29, 2.4, 4.2, 2.4)
      addBox(20, 28, 2.4, 4.2, 2.4)
      // Upgrade Kiosks & Revive Terminals
      addBox(this.kioskBlue.x, this.kioskBlue.z, 1.1, 2.1, 0.9)
      addBox(this.kioskRed.x, this.kioskRed.z, 1.1, 2.1, 0.9)
      addBox(-42.5, 0, 1.2, 1.6, 1.2)
      addBox(42.5, 0, 1.2, 1.6, 1.2)
      // Storm Pylons
      for (const [x, z] of [[-44, -32], [44, -32], [-44, 32], [44, 32], [0, -39], [0, 36]] as const) {
        addBox(x, z, 1.0, 4.2, 1.0)
      }
    }
  }

  private mountProp(key: PropKey, targetMeters: number, color: string, w: number, _h: number, d: number, ring: boolean): THREE.Group {
    const holder = new THREE.Group()
    if (ring) holder.add(buildSubtleRing(color, Math.max(w, d) * 0.72))
    void loadPropTemplate(key, targetMeters).then((tpl) => {
      if (this.disposed || !tpl) return
      holder.add(tpl.clone(true))
    })
    return holder
  }

  private addPickup(
    kind: PickupNode['kind'],
    key: PropKey,
    pos: THREE.Vector3,
    color: string,
    w: number,
    h: number,
    d: number,
    maxCooldown: number,
  ) {
    const mesh = this.mountProp(key, Math.max(w, h, d), color, w, h, d, true)
    mesh.position.copy(pos)
    this.group.add(mesh)
    this.pickups.push({ kind, mesh, pos: pos.clone(), baseY: pos.y, cooldown: 0, maxCooldown })
  }

  /** Builds a thrown Gravity Grenade mesh using the real Meshy ammo-grenade GLB. */
  createGrenadeMesh(): THREE.Group {
    return this.mountProp('ammo', 0.34, '#FF4655', 0.24, 0.24, 0.24, false)
  }

  /** Spawns a 6-second Death Holo-Loot Box at an eliminated player/bot location. */
  spawnDeathBox(pos: THREE.Vector3) {
    const mesh = this.mountProp('deathBox', 0.9, '#38e8ff', 0.75, 0.45, 0.75, true)
    mesh.position.set(pos.x, Math.max(0.2, pos.y), pos.z)
    this.group.add(mesh)
    this.deathBoxes.push({ mesh, pos: mesh.position.clone(), ttl: 6.0 })
  }

  resetMatch() {
    this.supplyTimer = 18
    this.supplyActive = false
    this.supplyFalling = false
    this.supplyPod.visible = false
    this.radarCooldown = 0
    this.wasInBlueSpawn = true
    for (const p of this.pickups) {
      p.cooldown = 0
      p.mesh.visible = true
    }
    for (const d of this.deathBoxes) this.group.remove(d.mesh)
    this.deathBoxes = []
  }

  update(dt: number, time: number, playerPos: THREE.Vector3, playerAlive: boolean, interactPressed: boolean): PropTickResult {
    const res: PropTickResult = {
      healHp: 0,
      addShield: 0,
      refillAmmo: false,
      speedBoostSec: 0,
      damageBoostSec: 0,
      radarScanSec: 0,
      upgradeKioskNear: false,
      radarNear: false,
      interactPrompt: '',
      banner: '',
    }

    // Hovering Dropships
    for (const s of this.dropships) {
      s.mesh.position.y = s.baseY + Math.sin(time * 0.9 + s.phase) * 0.55
      s.mesh.rotation.z = Math.sin(time * 0.6 + s.phase) * 0.035
    }

    // Spawn Exit Sprint/Glide Boost (exiting Spawn_Blue past x = -28)
    if (playerAlive) {
      const inBlue = playerPos.x < -28.5
      if (this.wasInBlueSpawn && !inBlue) {
        res.speedBoostSec = Math.max(res.speedBoostSec, 3.0)
      }
      this.wasInBlueSpawn = inBlue
    }

    // Fixed Pickups (bob, rotate, collect, respawn)
    for (const p of this.pickups) {
      if (p.cooldown > 0) {
        p.cooldown -= dt
        if (p.cooldown <= 0) p.mesh.visible = true
        continue
      }
      if (p.kind !== 'chest') {
        p.mesh.rotation.y += dt * 1.4
        p.mesh.position.y = p.baseY + Math.sin(time * 2.8 + p.pos.x) * 0.1
      }
      if (playerAlive && playerPos.distanceTo(p.pos) < 1.65) {
        p.cooldown = p.maxCooldown
        p.mesh.visible = false
        if (p.kind === 'medkit') {
          res.healHp += 45
          res.addShield += 35
          res.banner = 'NANO-MEDKIT // +45 HP +35 SHIELD'
        } else if (p.kind === 'ammo') {
          res.refillAmmo = true
          res.banner = 'ENERGY AMMO REFILLED'
        } else {
          res.addShield += 40
          res.speedBoostSec = Math.max(res.speedBoostSec, 8.0)
          res.banner = 'LOOT CHEST // +40 SHIELD + SPEED BOOST'
        }
      }
    }

    // Death Holo-Loot Boxes (6s TTL)
    for (let i = this.deathBoxes.length - 1; i >= 0; i--) {
      const d = this.deathBoxes[i]
      d.ttl -= dt
      d.mesh.rotation.y += dt * 1.1
      const picked = playerAlive && playerPos.distanceTo(d.pos) < 1.6
      if (picked) {
        res.healHp += 30
        res.refillAmmo = true
        res.banner = 'HOLO-LOOT // +30 HP + AMMO'
      }
      if (picked || d.ttl <= 0) {
        this.group.remove(d.mesh)
        this.deathBoxes.splice(i, 1)
      }
    }

    // Supply Drop Pod every 60s into Mid_Courtyard
    if (!this.supplyActive) {
      this.supplyTimer -= dt
      if (this.supplyTimer <= 0) {
        this.supplyActive = true
        this.supplyFalling = true
        this.supplyPos.set(0, 0.2, this.supplySpotIdx % 2 === 0 ? 5.5 : -5.5)
        this.supplySpotIdx += 1
        this.supplyPod.position.set(this.supplyPos.x, 26, this.supplyPos.z)
        this.supplyPod.visible = true
        res.banner = 'ORBITAL SUPPLY POD INBOUND // MID COURTYARD'
      }
    } else if (this.supplyFalling) {
      this.supplyPod.position.y = Math.max(this.supplyPos.y, this.supplyPod.position.y - 22 * dt)
      if (this.supplyPod.position.y <= this.supplyPos.y + 0.01) this.supplyFalling = false
    } else if (playerAlive && playerPos.distanceTo(this.supplyPos) < 2.2) {
      this.supplyActive = false
      this.supplyPod.visible = false
      this.supplyTimer = 60
      res.addShield += 60
      res.damageBoostSec = 20
      res.banner = 'SUPPLY POD // OVERSHIELD + 20S DAMAGE BOOST'
    }

    // Radar Beacon (45s cooldown) & Upgrade Kiosk interactions
    if (this.radarCooldown > 0) this.radarCooldown = Math.max(0, this.radarCooldown - dt)
    if (playerAlive) {
      if (playerPos.distanceTo(this.kioskBlue) < 2.6 || playerPos.distanceTo(this.kioskRed) < 2.6) {
        res.upgradeKioskNear = true
        res.interactPrompt = '[E] UPGRADE KIOSK ($500: +15% DMG & +25 MAX SHIELD)'
      } else if (playerPos.distanceTo(this.radarPos) < 2.6 || playerPos.distanceTo(this.radarUpperPos) < 2.6) {
        res.radarNear = true
        if (this.radarCooldown <= 0) {
          res.interactPrompt = '[E] ACTIVATE RECON RADAR SCAN (10S ENEMY REVEAL)'
          if (interactPressed) {
            this.radarCooldown = 45
            res.radarScanSec = 10
            res.banner = 'RECON SCAN ACTIVE // ENEMIES REVEALED (10S)'
          }
        } else {
          res.interactPrompt = `RECON RADAR RECHARGING (${Math.ceil(this.radarCooldown)}S)`
        }
      }
    }

    return res
  }

  /** Returns current pickup positions & readiness so bots can navigate to medkits/ammo/chests. */
  getPickupSpots(): { pos: THREE.Vector3; kind: 'medkit' | 'ammo' | 'chest' | 'pod'; ready: boolean }[] {
    const out: { pos: THREE.Vector3; kind: 'medkit' | 'ammo' | 'chest' | 'pod'; ready: boolean }[] = []
    for (const p of this.pickups) {
      out.push({ pos: p.pos, kind: p.kind, ready: p.cooldown <= 0 })
    }
    if (this.supplyActive && !this.supplyFalling) {
      out.push({ pos: this.supplyPos, kind: 'pod', ready: true })
    }
    return out
  }

  /** Lets a bot collect a ready pickup if standing within 1.8m (returns healHp & addShield). */
  tryBotPickup(botPos: THREE.Vector3): { healHp: number; addShield: number } | null {
    for (const p of this.pickups) {
      if (p.cooldown > 0) continue
      if (botPos.distanceToSquared(p.pos) <= 1.8 * 1.8) {
        p.cooldown = p.kind === 'chest' ? 30 : 20
        if (p.mesh) p.mesh.visible = false
        if (p.kind === 'medkit') return { healHp: 50, addShield: 25 }
        if (p.kind === 'chest') return { healHp: 20, addShield: 40 }
        return { healHp: 0, addShield: 0 }
      }
    }
    return null
  }

  minimapEntities(): MinimapEntity[] {
    const out: MinimapEntity[] = []
    if (this.supplyActive) out.push({ x: this.supplyPos.x, z: this.supplyPos.z, kind: 'pod' })
    for (const p of this.pickups) {
      if (p.cooldown <= 0 && p.kind === 'medkit') out.push({ x: p.pos.x, z: p.pos.z, kind: 'medkit' })
    }
    if (this.radarCooldown <= 0) out.push({ x: this.radarPos.x, z: this.radarPos.z, kind: 'radar' })
    return out
  }

  dispose() {
    this.disposed = true
    this.scene.remove(this.group)
  }
}
