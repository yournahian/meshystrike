import * as THREE from 'three'
import { disposeCharacterAssets } from './characters'
import { createBotVisual, type BotVisual } from './botVisual'
import { lineOfSight, raySphere, rayAABB, resolveCircle, type AABB } from './collision'
import type { NavGrid } from './nav'
import { createAllyTag, createEnemyHealthBar } from './teamIndicators'

/** Shared team knowledge: whoever spots the player tells everyone else. */
export interface Squad {
  version: number
  pos: THREE.Vector3
  time: number
  reporter: Bot | null
}

export const createSquad = (): Squad => ({ version: 0, pos: new THREE.Vector3(), time: -99, reporter: null })

export interface BotContext {
  playerFeet: THREE.Vector3
  playerEye: THREE.Vector3
  playerSpeed: number
  playerAlive: boolean
  colliders: AABB[]
  waypoints: THREE.Vector3[]
  nav: NavGrid
  squad: Squad
  bots: Bot[]
  /** Seconds since the round went live. */
  time: number
  /** Called when a bot fires. `hit` tells whether the shot lands on the player. */
  onShot: (bot: Bot, hit: boolean, damage: number, from: THREE.Vector3, to: THREE.Vector3) => void
}

const HEAD_Y = 1.62
const HEAD_R = 0.22
const MAG = 30

export function disposeBotAssets() {
  disposeCharacterAssets()
}

type BotState = 'hold' | 'patrol' | 'investigate' | 'engage' | 'cover' | 'dead'
type Role = 'rusher' | 'flanker' | 'anchor'
type Phase = 'aim' | 'burst' | 'move'
type MoveMode = 'strafe' | 'advance' | 'back'

const wrap = (a: number) => {
  let d = a % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

/**
 * Enemy with a small tactical brain: it holds angles, paths around walls, shares sightings with
 * teammates, flanks, shoots from a standstill in bursts, strafes between them, reloads and
 * retreats behind cover, then comes back to peek.
 */
export class Bot {
  readonly group = new THREE.Group()
  readonly pos = this.group.position
  readonly team: 'red' | 'blue'
  readonly callsign: string
  private visual: BotVisual
  private muzzle: THREE.Object3D
  private allyTag: { sprite: THREE.Sprite; dispose: () => void } | null = null
  private healthBar: { sprite: THREE.Sprite; setRatio: (ratio: number) => void; dispose: () => void } | null = null
  lastDamagedAt = -99
  lastFiredAt = -99
  visibleToPlayer = false
  private losCheckT = Math.random() * 0.1

  hp: number
  private maxHp: number
  state: BotState = 'hold'
  private role: Role
  private yaw = Math.random() * Math.PI * 2
  private lookYaw = this.yaw
  private t = 0

  // perception and memory
  private sight = Math.random() * 0.12
  private canSee = false
  private seenFor = 0
  private lostFor = 0
  private reaction: number
  private lastKnown = new THREE.Vector3()
  private hasLastKnown = false
  private seenVersion = 0
  private respT = -1
  private heard: THREE.Vector3 | null = null
  private hurt = false

  // navigation
  private goal = new THREE.Vector3()
  private hasGoal = false
  private path: THREE.Vector3[] = []
  private pathIdx = 0
  private repathT = 0
  private flankLeg = false
  private scanT = 0
  private holdT: number
  private coverPoint: THREE.Vector3 | null = null
  private coverT = 0
  private retreated = false
  private lastCheck = new THREE.Vector3()
  private stuckT = 0

  // combat
  private mag = MAG
  private reloadT = 0
  private phase: Phase = 'aim'
  private phaseT = 0.3
  private moveMode: MoveMode = 'strafe'
  private strafeDir = Math.random() < 0.5 ? 1 : -1
  private burstLeft = 0
  private shotCd = 0

  private animParity = 0
  private moved = false
  private walkPhase = Math.random() * 6
  private moveSpeed = 0
  private alertness = 0
  private headYaw = 0
  private eye = new THREE.Vector3()
  private tmp = new THREE.Vector3()

  constructor(
    scene: THREE.Scene,
    spawn: THREE.Vector3,
    readonly round: number,
    index = 0,
    team: 'red' | 'blue' = 'red',
    callsign?: string,
  ) {
    this.team = team
    this.callsign = callsign ?? (team === 'blue' ? `BLUE-${index + 1}` : `RED-${index + 1}`)
    this.pos.copy(spawn)
    this.lastCheck.copy(spawn)
    this.reaction = Math.max(0.18, 0.55 - round * 0.07)
    this.maxHp = this.hp = 100 + round * 6
    this.role = (['rusher', 'flanker', 'anchor'] as const)[index % 3]
    this.holdT = this.role === 'anchor' ? 8 + Math.random() * 6 : 1.5 + Math.random() * 3
    this.visual = createBotVisual(index, team)
    this.muzzle = this.visual.muzzle
    this.group.add(this.visual.root)
    if (team === 'blue') {
      this.allyTag = createAllyTag(this.callsign)
      this.group.add(this.allyTag.sprite)
    } else {
      this.healthBar = createEnemyHealthBar()
      this.group.add(this.healthBar.sprite)
    }
    scene.add(this.group)
  }

  get alive() {
    return this.state !== 'dead'
  }

  /** True once, on the frame the dead body hits the ground. */
  consumeLanded(): boolean {
    return this.visual.consumeLanded()
  }

  eyePos(): THREE.Vector3 {
    return this.eye.set(this.pos.x, this.pos.y + 1.55, this.pos.z)
  }

  /** Ray test against head sphere and body box. */
  hitTest(o: THREE.Vector3, d: THREE.Vector3, maxT: number): { t: number; head: boolean } | null {
    if (!this.alive) return null
    const th = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, this.pos.x, this.pos.y + HEAD_Y, this.pos.z, HEAD_R + 0.02)
    const box: AABB = {
      minX: this.pos.x - 0.3, maxX: this.pos.x + 0.3, minY: this.pos.y, maxY: this.pos.y + 1.42,
      minZ: this.pos.z - 0.3, maxZ: this.pos.z + 0.3,
    }
    const tb = rayAABB(o.x, o.y, o.z, d.x, d.y, d.z, box, maxT)
    if (th !== null && th <= maxT && (tb === null || th <= tb + 0.25)) return { t: th, head: true }
    if (tb !== null) return { t: tb, head: false }
    return null
  }

  /** Returns true when this hit kills the bot. */
  damage(amount: number, dir?: THREE.Vector3) {
    if (!this.alive) return false
    this.hp -= amount
    this.hurt = true
    this.lastDamagedAt = this.t
    this.healthBar?.setRatio(this.hp / this.maxHp)
    if (this.hp <= 0) {
      this.state = 'dead'
      if (this.healthBar) this.healthBar.sprite.visible = false
      if (this.allyTag) this.allyTag.sprite.visible = false
      this.visual.die(dir ?? null, this.yaw)
      return true
    }
    return false
  }

  markFired() {
    this.lastFiredAt = this.t
  }

  recentlyFired(): boolean {
    return this.alive && this.t - this.lastFiredAt < 3.0
  }

  /** Updates floating enemy health bar visibility (LOS or recently damaged, never through walls). */
  updateTeamIndicators(dt: number, playerEye: THREE.Vector3, colliders: AABB[]) {
    if (this.allyTag) {
      this.allyTag.sprite.visible = this.alive
      return
    }
    if (!this.healthBar) return
    if (!this.alive) {
      this.visibleToPlayer = false
      this.healthBar.sprite.visible = false
      return
    }
    this.losCheckT -= dt
    if (this.losCheckT <= 0) {
      this.losCheckT = 0.08
      const dist = playerEye.distanceTo(this.eyePos())
      this.visibleToPlayer = dist < 68 && lineOfSight(colliders, playerEye, this.eyePos())
    }
    const recentlyDamaged = this.t - this.lastDamagedAt < 3.5
    this.healthBar.sprite.visible = this.visibleToPlayer && (this.visibleToPlayer || recentlyDamaged)
  }

  /** A gunshot or footstep reached this bot; it reacts on its next update. */
  hear(at: THREE.Vector3) {
    if (!this.alive || this.state === 'engage' || this.state === 'cover') return
    this.heard = at.clone()
  }

  // ---------- main update ----------

  update(dt: number, ctx: BotContext) {
    if (this.state === 'dead') {
      this.visual.updateDead(dt)
      return
    }
    this.t += dt
    this.moved = false
    if (this.reloadT > 0) {
      this.reloadT -= dt
      if (this.reloadT <= 0) this.mag = MAG
    }
    const toPlayer = this.tmp.subVectors(ctx.playerFeet, this.pos)
    toPlayer.y = 0
    const dist = toPlayer.length()
    const aimYaw = Math.atan2(toPlayer.x, toPlayer.z)

    if (this.team === 'blue') {
      // Friendly Blue squadmates patrol the arena and hold mid without attacking the player
      if (this.state === 'hold') {
        this.holdT -= dt
        this.lookYaw += Math.sin(this.t * 0.7) * 0.4 * dt
        if (this.holdT <= 0) this.state = 'patrol'
      } else {
        this.patrol(dt, ctx)
      }
      this.unstick(dt, ctx)
      this.yaw += wrap(this.lookYaw - this.yaw) * Math.min(1, dt * 9)
      this.group.rotation.y = this.yaw
      this.applyPosture(dt, this.lookYaw)
      return
    }

    this.perceive(dt, ctx, dist, aimYaw)
    this.listen(dt, ctx, dist)

    switch (this.state) {
      case 'hold':
        this.holdT -= dt
        this.lookYaw += Math.sin(this.t * 0.7) * 0.4 * dt
        if (this.holdT <= 0) this.state = 'patrol'
        break
      case 'patrol':
        this.patrol(dt, ctx)
        break
      case 'investigate':
        this.investigate(dt, ctx)
        break
      case 'engage':
        this.engage(dt, ctx, dist, aimYaw)
        break
      case 'cover':
        this.takeCover(dt, ctx, dist)
        break
    }

    this.unstick(dt, ctx)
    this.yaw += wrap(this.lookYaw - this.yaw) * Math.min(1, dt * 9)
    this.group.rotation.y = this.yaw
    this.applyPosture(dt, aimYaw, dist)
  }

  /**
   * Combat stance: when alert the bot widens its feet, drops its weight, hunches the torso forward,
   * keeps a hand on the handguard and snaps its head toward whatever it is looking at.
   */
  private applyPosture(dt: number, aimYaw: number, dist = 0) {
    const target = this.state === 'engage' || this.state === 'cover' ? 1 : this.state === 'investigate' ? 0.45 : 0
    this.alertness += (target - this.alertness) * Math.min(1, dt * 9)
    let headTarget = 0
    if (this.canSee || this.state === 'engage') headTarget = Math.max(-1.2, Math.min(1.2, wrap(aimYaw - this.yaw)))
    else if (this.state === 'hold' || this.scanT > 0) headTarget = Math.sin(this.t * 1.3) * 0.6
    this.headYaw += (headTarget - this.headYaw) * Math.min(1, dt * 18)
    this.animParity ^= 1
    // Throttle distant bot skeletal animations beyond 30m to every 2nd frame for mobile 60 FPS
    if (dist <= 30 || this.animParity === 0) {
      this.visual.animate(dist > 30 ? dt * 2 : dt, {
        moving: this.moved,
        speed: this.moveSpeed,
        phase: this.walkPhase,
        alert: this.alertness,
        headYaw: this.headYaw,
      })
    }
  }

  // ---------- senses ----------

  private perceive(dt: number, ctx: BotContext, dist: number, aimYaw: number) {
    this.sight -= dt
    if (this.sight <= 0) {
      this.sight = 0.12
      let see = false
      if (ctx.playerAlive && dist < 64) {
        const inCone = Math.abs(wrap(aimYaw - this.yaw)) < 1.05
        if (inCone || this.state === 'engage' || this.state === 'cover') {
          see = lineOfSight(ctx.colliders, this.eyePos(), ctx.playerEye)
        }
      }
      this.canSee = see
    }
    if (this.hurt) {
      this.hurt = false
      this.lastKnown.copy(ctx.playerFeet)
      this.hasLastKnown = true
      this.markSpotted(ctx)
      this.seenFor = this.reaction + 0.05
      if (this.state !== 'engage' && this.state !== 'cover') this.beginEngage()
    }
    if (this.canSee) {
      this.lostFor = 0
      this.seenFor += dt
      this.lastKnown.copy(ctx.playerFeet)
      this.hasLastKnown = true
      if (this.seenFor > this.reaction) {
        this.markSpotted(ctx)
        if (this.state !== 'engage' && this.state !== 'cover') this.beginEngage()
      }
    } else {
      this.seenFor = Math.max(0, this.seenFor - dt)
      this.lostFor += dt
    }
  }

  private listen(dt: number, ctx: BotContext, dist: number) {
    const idle = this.state === 'hold' || this.state === 'patrol' || this.state === 'investigate'
    if (idle && !this.canSee && ctx.playerAlive && ctx.playerSpeed > 3.6 && dist < 16 && Math.random() < dt * 1.5) {
      this.heard = ctx.playerFeet.clone()
    }
    if (this.heard) {
      if (idle) this.beginInvestigate(ctx.nav.randomNear(this.heard.x, this.heard.z, 4), false)
      this.heard = null
    }
    // react to what a teammate saw, after a short human-like delay
    if (ctx.squad.version !== this.seenVersion) {
      this.seenVersion = ctx.squad.version
      if (ctx.squad.reporter !== this && idle && !this.canSee) this.respT = 0.3 + Math.random() * 0.8 + this.pos.distanceTo(ctx.squad.pos) / 60
    }
    if (this.respT >= 0) {
      this.respT -= dt
      if (this.respT < 0 && this.state !== 'engage' && this.state !== 'cover') this.respond(ctx)
    }
  }

  private markSpotted(ctx: BotContext) {
    const s = ctx.squad
    if (s.reporter !== this || ctx.time - s.time > 1.5) {
      s.pos.copy(ctx.playerFeet)
      s.time = ctx.time
      s.reporter = this
      s.version += 1
    }
    this.seenVersion = s.version
  }

  private respond(ctx: BotContext) {
    if (this.role === 'flanker' && this.round >= 1) {
      const w = this.pickFlank(ctx)
      if (w) {
        this.beginInvestigate(w, true)
        return
      }
    }
    if (this.role === 'anchor' && this.round < 3 && Math.random() < 0.5) {
      this.state = 'hold'
      this.holdT = 4
      this.lookYaw = Math.atan2(ctx.squad.pos.x - this.pos.x, ctx.squad.pos.z - this.pos.z)
      return
    }
    this.beginInvestigate(ctx.nav.randomNear(ctx.squad.pos.x, ctx.squad.pos.z, 3), false)
  }

  /** A waypoint that approaches the player from a different angle than the bot who found them. */
  private pickFlank(ctx: BotContext): THREE.Vector3 | null {
    const sp = ctx.squad.pos
    const ref = ctx.squad.reporter?.pos ?? this.pos
    const refAng = Math.atan2(ref.x - sp.x, ref.z - sp.z)
    let best: THREE.Vector3 | null = null
    let bestScore = -Infinity
    for (const w of ctx.waypoints) {
      const d = w.distanceTo(sp)
      if (d < 8 || d > 34) continue
      const diff = Math.abs(wrap(Math.atan2(w.x - sp.x, w.z - sp.z) - refAng))
      if (diff < 0.9) continue
      const score = diff - d * 0.02 - this.pos.distanceTo(w) * 0.01
      if (score > bestScore) {
        bestScore = score
        best = w
      }
    }
    return best ? best.clone() : null
  }

  // ---------- behaviours ----------

  private beginEngage() {
    this.state = 'engage'
    this.phase = 'aim'
    this.phaseT = 0.15 + Math.random() * 0.25
    this.scanT = 0
  }

  private beginInvestigate(goal: THREE.Vector3, flank: boolean) {
    this.state = 'investigate'
    this.goal.copy(goal)
    this.hasGoal = true
    this.path = []
    this.flankLeg = flank
    this.scanT = 0
  }

  private patrol(dt: number, ctx: BotContext) {
    if (!this.hasGoal || this.arrived()) {
      // after a while the bots stop waiting and hunt toward where the player actually is
      const hunt = ctx.time > 22 && Math.random() < 0.6
      if (hunt) this.goal.copy(ctx.nav.randomNear(ctx.playerFeet.x, ctx.playerFeet.z, 10))
      else {
        const wp = ctx.waypoints[Math.floor(Math.random() * ctx.waypoints.length)]
        this.goal.copy(wp)
      }
      this.hasGoal = true
      this.path = []
    }
    this.follow(dt, 2.8, ctx)
  }

  private investigate(dt: number, ctx: BotContext) {
    if (this.scanT > 0) {
      this.scanT -= dt
      this.lookYaw += 1.7 * dt
      if (this.scanT <= 0) {
        this.state = 'patrol'
        this.hasGoal = false
      }
      return
    }
    if (this.follow(dt, 3.9, ctx)) {
      if (this.flankLeg) {
        this.flankLeg = false
        this.goal.copy(ctx.nav.randomNear(ctx.squad.pos.x, ctx.squad.pos.z, 3))
        this.path = []
      } else {
        this.scanT = 1.8 + Math.random()
      }
    }
  }

  private engage(dt: number, ctx: BotContext, dist: number, aimYaw: number) {
    if (!this.canSee) {
      // lost sight: push toward the last known spot, then search or ambush from cover
      this.lookYaw = this.hasLastKnown ? Math.atan2(this.lastKnown.x - this.pos.x, this.lastKnown.z - this.pos.z) : this.lookYaw
      if (this.lostFor > 1.1) {
        if (Math.random() < 0.35 && this.startCover(ctx, 'ambush')) return
        this.beginInvestigate(ctx.nav.randomNear(this.lastKnown.x, this.lastKnown.z, 2.5), false)
        return
      }
      this.goal.copy(this.lastKnown)
      this.hasGoal = true
      this.follow(dt, 2.6, ctx, false)
      return
    }

    this.lookYaw = aimYaw
    if (this.hp < this.maxHp * 0.35 && !this.retreated && this.startCover(ctx, 'retreat')) return
    if (this.mag <= 0 && this.reloadT <= 0) {
      this.reloadT = 2.3
      if (this.startCover(ctx, 'reload')) return
    }

    switch (this.phase) {
      case 'aim':
        this.phaseT -= dt
        if (this.phaseT <= 0) {
          this.phase = 'burst'
          this.burstLeft = 3 + Math.floor(Math.random() * 3)
          this.shotCd = 0
        }
        break
      case 'burst':
        this.shotCd -= dt
        if (this.mag <= 0 || this.reloadT > 0) {
          this.burstLeft = 0
        } else if (this.shotCd <= 0 && this.burstLeft > 0) {
          this.fire(ctx, dist)
          this.shotCd = 0.11
          this.burstLeft -= 1
          this.mag -= 1
        }
        if (this.burstLeft <= 0) {
          this.phase = 'move'
          this.phaseT = Math.max(0.35, 1.0 - this.round * 0.07) * (0.6 + Math.random() * 0.8)
          this.pickMove(dist)
        }
        break
      case 'move':
        this.phaseT -= dt
        this.moveInCombat(dt, ctx, dist)
        if (this.phaseT <= 0) {
          this.phase = 'aim'
          this.phaseT = 0.1 + Math.random() * 0.25
        }
        break
    }
  }

  private pickMove(dist: number) {
    if (dist > (this.role === 'anchor' ? 28 : 20) || (this.role === 'rusher' && dist > 10 && Math.random() < 0.6)) this.moveMode = 'advance'
    else if (dist < 6.5) this.moveMode = 'back'
    else {
      this.moveMode = 'strafe'
      if (Math.random() < 0.6) this.strafeDir = -this.strafeDir
    }
  }

  private moveInCombat(dt: number, ctx: BotContext, dist: number) {
    const nx = (ctx.playerFeet.x - this.pos.x) / (dist || 1)
    const nz = (ctx.playerFeet.z - this.pos.z) / (dist || 1)
    if (this.moveMode === 'advance') {
      this.goal.copy(ctx.playerFeet)
      this.hasGoal = true
      this.follow(dt, 3.4, ctx, false)
      return
    }
    let dx = -nz * this.strafeDir
    let dz = nx * this.strafeDir
    let speed = 3.1
    if (this.moveMode === 'back') {
      dx = -nx * 0.8 + dx * 0.5
      dz = -nz * 0.8 + dz * 0.5
      speed = 3.4
    }
    const l = Math.hypot(dx, dz) || 1
    dx /= l
    dz /= l
    if (ctx.nav.isBlocked(this.pos.x + dx * 0.9, this.pos.z + dz * 0.9)) {
      this.strafeDir = -this.strafeDir
      return
    }
    this.step(dx, dz, speed, dt, ctx)
  }

  private fire(ctx: BotContext, dist: number) {
    // standing still is far more accurate than shooting on the move
    const stationary = this.phase === 'burst'
    const acc = 0.3 + this.round * 0.05
    let p = acc * Math.max(0.15, 1 - dist / 62) * (stationary ? 1.2 : 0.55)
    if (ctx.playerSpeed > 3) p *= 0.7
    const hit = Math.random() < p
    const from = new THREE.Vector3()
    this.muzzle.getWorldPosition(from)
    const to = ctx.playerEye.clone()
    if (!hit) {
      to.x += (Math.random() - 0.5) * 2.4
      to.y += (Math.random() - 0.5) * 1.4
      to.z += (Math.random() - 0.5) * 2.4
    }
    const dmg = 7 + Math.floor(Math.random() * 5) + (Math.random() < 0.06 ? 12 : 0)
    ctx.onShot(this, hit, dmg, from, to)
  }

  // ---------- cover ----------

  private pickCover(ctx: BotContext): THREE.Vector3 | null {
    const near = ctx.nav.coverPoints
      .map((c) => ({ c, d: c.distanceTo(this.pos) }))
      .filter((e) => e.d < 22 && e.c.distanceTo(ctx.playerFeet) > 5)
      .sort((a, b) => a.d - b.d)
      .slice(0, 22)
    const probe = new THREE.Vector3()
    let best: THREE.Vector3 | null = null
    let bestScore = Infinity
    for (const { c, d } of near) {
      probe.set(c.x, 1.3, c.z)
      if (lineOfSight(ctx.colliders, probe, ctx.playerEye)) continue
      const score = d + (c.distanceTo(ctx.playerFeet) < 10 ? 6 : 0)
      if (score < bestScore) {
        bestScore = score
        best = c
      }
    }
    return best ? best.clone() : null
  }

  private startCover(ctx: BotContext, why: 'retreat' | 'reload' | 'ambush'): boolean {
    const c = this.pickCover(ctx)
    if (!c) return false
    this.coverPoint = c
    this.goal.copy(c)
    this.hasGoal = true
    this.path = []
    this.state = 'cover'
    if (why === 'retreat') {
      this.retreated = true
      this.coverT = 2.5 + Math.random() * 1.5
    } else if (why === 'ambush') this.coverT = 2 + Math.random() * 2
    else this.coverT = 0.4
    return true
  }

  private takeCover(dt: number, ctx: BotContext, dist: number) {
    if (this.coverPoint && this.pos.distanceTo(this.coverPoint) > 0.9) {
      this.follow(dt, 4.3, ctx)
      return
    }
    // hidden: reload, wait, then peek back out
    this.lookYaw = this.hasLastKnown ? Math.atan2(this.lastKnown.x - this.pos.x, this.lastKnown.z - this.pos.z) : this.lookYaw
    if (this.mag <= 0 && this.reloadT <= 0) this.reloadT = 2.3
    this.coverT -= dt
    if (this.canSee && dist < 14) {
      this.beginEngage()
      return
    }
    if (this.coverT <= 0 && this.reloadT <= 0) {
      this.coverPoint = null
      if (this.canSee) this.beginEngage()
      else this.beginInvestigate(ctx.nav.randomNear(this.lastKnown.x, this.lastKnown.z, 2), false)
    }
  }

  // ---------- movement ----------

  private arrived() {
    return this.hasGoal && this.pos.distanceTo(this.goal) < 1.2
  }

  /** Walk the A* path to the goal. Returns true on arrival. */
  private follow(dt: number, speed: number, ctx: BotContext, face = true): boolean {
    if (!this.hasGoal) return true
    if (this.pos.distanceTo(this.goal) < 1.0) return true
    this.repathT -= dt
    if (this.path.length === 0 || this.repathT <= 0) {
      this.path = ctx.nav.findPath(this.pos, this.goal)
      this.pathIdx = 0
      this.repathT = 0.7 + Math.random() * 0.5
      if (this.path.length === 0) return true
    }
    let next = this.path[this.pathIdx]
    while (next && Math.hypot(next.x - this.pos.x, next.z - this.pos.z) < 0.7) {
      this.pathIdx += 1
      next = this.path[this.pathIdx]
    }
    if (!next) return true
    const dx = next.x - this.pos.x
    const dz = next.z - this.pos.z
    const l = Math.hypot(dx, dz) || 1
    if (face) this.lookYaw = Math.atan2(dx, dz)
    this.step(dx / l, dz / l, speed, dt, ctx)
    return false
  }

  private step(dx: number, dz: number, speed: number, dt: number, ctx: BotContext) {
    // keep a little distance from teammates
    let sx = 0
    let sz = 0
    for (const o of ctx.bots) {
      if (o === this || !o.alive) continue
      const ox = this.pos.x - o.pos.x
      const oz = this.pos.z - o.pos.z
      const d2 = ox * ox + oz * oz
      if (d2 < 2.2 && d2 > 1e-4) {
        sx += ox / d2
        sz += oz / d2
      }
    }
    const mx = dx + sx * 0.6
    const mz = dz + sz * 0.6
    const l = Math.hypot(mx, mz) || 1
    this.pos.x += (mx / l) * speed * dt
    this.pos.z += (mz / l) * speed * dt
    resolveCircle(this.pos, 0.36, 0, ctx.colliders)
    this.pos.x = Math.max(-31, Math.min(31, this.pos.x))
    this.pos.z = Math.max(-31, Math.min(31, this.pos.z))
    this.walkPhase += dt * speed * 3.2
    this.moved = true
    this.moveSpeed = speed
  }

  private unstick(dt: number, ctx: BotContext) {
    this.stuckT += dt
    if (this.stuckT < 0.8) return
    if (this.moved && this.pos.distanceTo(this.lastCheck) < 0.3) {
      this.path = []
      this.strafeDir = -this.strafeDir
      if (this.state === 'patrol') this.hasGoal = false
      this.repathT = 0
      this.pos.add(ctx.nav.randomNear(this.pos.x, this.pos.z, 1).sub(this.pos).multiplyScalar(0.3))
    }
    this.lastCheck.copy(this.pos)
    this.stuckT = 0
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.group)
    this.allyTag?.dispose()
    this.healthBar?.dispose()
    this.visual.dispose()
  }
}
