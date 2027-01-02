import * as THREE from 'three'
import { CHARACTERS } from '@/lib/charactersRegistry'
import { buildCharacter, type CharacterRig } from './characters'
import { Ragdoll } from './ragdoll'
import { createSoldierSync, loadSoldier, preloadSoldier, type Soldier } from './soldierModel'
import { applyEnemyRimGlow } from './teamIndicators'

/** What a bot's body is doing this frame, independent of how it is drawn. */
export interface BotPose {
  moving: boolean
  speed: number
  phase: number
  /** 0 relaxed, 1 fully alert: wide stance, hunched torso. */
  alert: number
  /** Extra head turn, in radians, relative to the body. */
  headYaw: number
  /** Optional combat posture flags for crouch-peeking, shooting, reloading & jumping. */
  crouching?: boolean
  shooting?: boolean
  reloading?: boolean
  jumping?: boolean
}

/** The visible body of a bot. The realistic soldier is used once its model has loaded, the blocky rig otherwise. */
export interface BotVisual {
  readonly root: THREE.Object3D
  readonly muzzle: THREE.Object3D
  animate(dt: number, pose: BotPose): void
  /** `dir` is the direction the killing bullet travelled; `yaw` the way the bot faced. */
  die(dir: THREE.Vector3 | null, yaw: number): void
  updateDead(dt: number): void
  /** True once, on the frame the dead body hits the ground. */
  consumeLanded(): boolean
  dispose(): void
}

class BoxVisual implements BotVisual {
  private rig: CharacterRig = buildCharacter('hostile', false)
  readonly root: THREE.Object3D = this.rig.root
  readonly muzzle: THREE.Object3D = this.rig.muzzle
  private ragdoll: Ragdoll | null = null

  animate(_dt: number, s: BotPose) {
    const r = this.rig
    const swing = s.moving ? Math.sin(s.phase) * 0.7 : 0
    r.legL.rotation.x = swing
    r.legR.rotation.x = -swing
    r.legL.rotation.z = -0.3 * s.alert
    r.legR.rotation.z = 0.3 * s.alert
    r.torso.rotation.x = 0.2 * s.alert
    r.body.position.y = (s.moving ? Math.abs(Math.sin(s.phase)) * 0.03 : 0) - 0.05 * s.alert
    r.armL.rotation.set(-1.28 - 0.1 * s.alert, 0, -0.35)
    r.head.rotation.y = s.headYaw
  }

  die(dir: THREE.Vector3 | null, yaw: number) {
    this.ragdoll = new Ragdoll(this.rig, dir, yaw)
  }

  updateDead(dt: number) {
    this.ragdoll?.update(dt)
  }

  consumeLanded() {
    return this.ragdoll?.consumeLanded() ?? false
  }

  dispose() {
    this.rig.dispose()
  }
}

const FALL_LIMIT = Math.PI / 2 - 0.12

/** The realistic soldier model, tinted for the enemy side, that topples over when killed. */
class SoldierVisual implements BotVisual {
  readonly root = new THREE.Group()
  readonly muzzle: THREE.Object3D
  private dead = false
  private theta = 0
  private omega = 0
  private sign = -1
  private roll = 0
  private landed = false
  private landedEvent = false

  constructor(private soldier: Soldier) {
    this.root.add(soldier.root)
    this.muzzle = soldier.muzzle ?? soldier.root
  }

  animate(dt: number, s: BotPose) {
    if (this.dead) return
    this.soldier.animateBot(dt, s)
    // Subtle crouch-peek vertical drop without detaching feet from ground
    const targetY = s.crouching ? -0.18 : 0
    this.root.position.y += (targetY - this.root.position.y) * Math.min(1, dt * 12)
  }

  die(dir: THREE.Vector3 | null, yaw: number) {
    this.dead = true
    this.soldier.goLimp()
    // a shot from the front throws him backward, one from behind pitches him forward
    let along = 0
    let across = 0
    if (dir) {
      along = dir.x * Math.sin(yaw) + dir.z * Math.cos(yaw)
      across = dir.x * Math.cos(yaw) - dir.z * Math.sin(yaw)
    }
    this.sign = along > 0.05 ? 1 : -1
    this.omega = this.sign * (1.3 + Math.min(2, Math.abs(along) * 2.2))
    this.roll = THREE.MathUtils.clamp(-across * 0.5, -0.45, 0.45)
  }

  updateDead(dt: number) {
    if (!this.dead) return
    const a = Math.abs(this.theta)
    const alpha = 11 * Math.sin(Math.min(a, Math.PI / 2) + 0.12)
    this.omega += this.sign * alpha * dt
    this.omega *= Math.exp(-0.5 * dt)
    this.theta += this.omega * dt
    if (Math.abs(this.theta) >= FALL_LIMIT) {
      this.theta = this.sign * FALL_LIMIT
      if (!this.landed) {
        this.landed = true
        this.landedEvent = true
      }
      this.omega = Math.abs(this.omega) > 0.8 ? -this.omega * 0.22 : 0
    }
    const k = Math.min(1, Math.abs(this.theta) / FALL_LIMIT)
    this.root.rotation.set(this.theta, 0, this.roll * k)
    this.root.position.y = 0.1 * k
  }

  consumeLanded() {
    const l = this.landedEvent
    this.landedEvent = false
    return l
  }

  dispose() {
    this.soldier.dispose()
  }
}

/** Streams in a specific 3D operator GLB for this bot without blocking round start. */
class AsyncSoldierVisual implements BotVisual {
  readonly root = new THREE.Group()
  readonly muzzle = new THREE.Object3D()
  private inner: SoldierVisual | null = null
  private dead = false
  private deadDir: THREE.Vector3 | null = null
  private deadYaw = 0
  private disposed = false

  constructor(modelPath: string, team: 'red' | 'blue' = 'red') {
    this.muzzle.position.set(0, 1.35, 0.5)
    this.root.add(this.muzzle)
    void loadSoldier(modelPath, { faction: team === 'red' ? 'hostile' : 'ct', detail: false })
      .then((soldier) => {
        if (this.disposed) {
          soldier.dispose()
          return
        }
        if (team === 'red') applyEnemyRimGlow(soldier.root)
        const vis = new SoldierVisual(soldier)
        this.inner = vis
        this.root.add(vis.root)
        if (this.dead) vis.die(this.deadDir, this.deadYaw)
      })
      .catch(() => undefined)
  }

  animate(dt: number, s: BotPose) {
    this.inner?.animate(dt, s)
  }

  die(dir: THREE.Vector3 | null, yaw: number) {
    this.dead = true
    this.deadDir = dir ? dir.clone() : null
    this.deadYaw = yaw
    this.inner?.die(dir, yaw)
  }

  updateDead(dt: number) {
    this.inner?.updateDead(dt)
  }

  consumeLanded() {
    return this.inner?.consumeLanded() ?? false
  }

  dispose() {
    this.disposed = true
    this.inner?.dispose()
  }
}

let preloadedAll = false

/** Spawns a distinct custom 3D operator for each bot index with team-specific rim highlight. */
export function createBotVisual(index = 0, team: 'red' | 'blue' = 'red'): BotVisual {
  if (!preloadedAll) {
    preloadedAll = true
    for (const c of CHARACTERS) preloadSoldier(c.modelPath)
  }
  const modelPath = CHARACTERS[index % CHARACTERS.length]?.modelPath
  const soldier = createSoldierSync({ faction: team === 'red' ? 'hostile' : 'ct', detail: false }, modelPath)
  if (soldier) {
    if (team === 'red') applyEnemyRimGlow(soldier.root)
    return new SoldierVisual(soldier)
  }
  return modelPath ? new AsyncSoldierVisual(modelPath, team) : new BoxVisual()
}
