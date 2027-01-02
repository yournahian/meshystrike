import * as THREE from 'three'
import type { BotDifficulty } from '@/lib/settings'
import { disposeCharacterAssets } from './characters'
import { createBotVisual, type BotVisual } from './botVisual'
import { groundHeight, lineOfSight, rayAABB, raySphere, resolveCircle, type AABB, type JumpPad } from './collision'
import type { CombatEntity, EntityRegistry, TeamId, TeamIntel } from './entityRegistry'
import { ARENA_BOUNDS, LANE_WAYPOINTS, type LaneId, type NavGrid } from './nav'
import { createAllyTag, createEnemyHealthBar } from './teamIndicators'

export type BotState =
  | 'ROAM'
  | 'ENGAGE'
  | 'TAKE_COVER'
  | 'FLANK'
  | 'RETREAT'
  | 'REGROUP'
  | 'PICKUP'
  | 'DEAD'

type Role = 'rusher' | 'flanker' | 'anchor'

export interface PickupSpot {
  pos: THREE.Vector3
  kind: 'medkit' | 'ammo' | 'chest' | 'pod'
  ready: boolean
}

export interface ActiveBombInfo {
  pos: THREE.Vector3
  team: TeamId
  fuse: number
}

export interface BotContext {
  registry: EntityRegistry
  blueIntel: TeamIntel
  redIntel: TeamIntel
  colliders: AABB[]
  walkableMeshes?: THREE.Object3D[]
  jumpPads?: JumpPad[]
  nav: NavGrid
  pickups: PickupSpot[]
  activeBombs: ActiveBombInfo[]
  /** Shared per-frame LOS raycast budget across all bots (capped at ~20/frame). */
  rayBudget: { remaining: number }
  difficulty: BotDifficulty
  /** Match clock in seconds. */
  time: number
  /** Fired when a bot shoots at a target entity. */
  onShot: (
    bot: Bot,
    target: CombatEntity | null,
    hit: boolean,
    headshot: boolean,
    damage: number,
    from: THREE.Vector3,
    to: THREE.Vector3,
  ) => void
  /** Fired when a bot throws a tactical bomb toward `targetPos`. */
  onThrowBomb?: (bot: Bot, from: THREE.Vector3, targetPos: THREE.Vector3) => void
}

export interface BotDebugSnapshot {
  id: string
  callsign: string
  team: TeamId
  state: BotState
  hp: number
  ammo: number
  targetCallsign: string | null
  pos: THREE.Vector3
  yaw: number
  path: THREE.Vector3[]
  lastSeen: THREE.Vector3 | null
  stuckRecoveries: number
}

interface DiffProfile {
  reactionMin: number
  reactionMax: number
  aimSpeed: number
  baseSpread: number
  hsChance: number
  burstInterval: number
  damageMul: number
}

const DIFFICULTY_PROFILES: Record<BotDifficulty, DiffProfile> = {
  easy: {
    reactionMin: 0.38,
    reactionMax: 0.45,
    aimSpeed: 4.5,
    baseSpread: 0.085,
    hsChance: 0.08,
    burstInterval: 0.21,
    damageMul: 0.8,
  },
  normal: {
    reactionMin: 0.29,
    reactionMax: 0.36,
    aimSpeed: 7.2,
    baseSpread: 0.048,
    hsChance: 0.16,
    burstInterval: 0.15,
    damageMul: 1.0,
  },
  hard: {
    reactionMin: 0.25,
    reactionMax: 0.29,
    aimSpeed: 10.5,
    baseSpread: 0.026,
    hsChance: 0.26,
    burstInterval: 0.125,
    damageMul: 1.15,
  },
}

const HEAD_Y = 1.62
const HEAD_R = 0.22
const MAG = 30
const VISION_RANGE = 60
const VISION_HALF_CONE = (55 * Math.PI) / 180 // 110° total FOV cone
const MEMORY_SEC = 4.0
const BOMB_COOLDOWN = 12.0
const BOT_RADIUS = 0.38

const LANE_ASSIGNMENT: LaneId[] = ['left', 'left', 'mid', 'right', 'right']

const wrap = (a: number) => {
  let d = a % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

export function disposeBotAssets() {
  disposeCharacterAssets()
}

/**
 * Team-aware 5v5 TDM tactical bot:
 * - Uses shared EntityRegistry (Blue & Red bots fight symmetrically, zero friendly fire)
 * - 110° / 60m LOS-raycast vision with staggered ray budget + 4s memory + hearing + team intel
 * - 7-state FSM at 10Hz (ROAM, ENGAGE, TAKE_COVER, FLANK, RETREAT, REGROUP, PICKUP)
 * - A* navmesh pathing, 2-1-2 lane spread, separation steering, stuck recovery, ground snap
 * - Human-like aim smoothing, reaction delay, tracking tightening, crouch-peeking & grenades
 */
export class Bot {
  readonly id: string
  readonly group = new THREE.Group()
  readonly pos = this.group.position
  readonly vel = new THREE.Vector3()
  readonly team: TeamId
  readonly callsign: string
  readonly lane: LaneId
  private readonly role: Role
  private readonly headless: boolean

  private visual: BotVisual | null = null
  private muzzle: THREE.Object3D
  private allyTag: { sprite: THREE.Sprite; dispose: () => void } | null = null
  private healthBar: { sprite: THREE.Sprite; setRatio: (ratio: number) => void; dispose: () => void } | null = null

  hp: number
  maxHp: number
  armor = 25
  state: BotState = 'ROAM'
  invulnUntil = 0
  lastDamagedAt = -99
  lastFiredAt = -99
  visibleToPlayer = false
  stuckRecoveries = 0

  private losCheckT = Math.random() * 0.1
  private decisionT = Math.random() * 0.1 // 10Hz staggered decision clock
  private t = 0
  private yaw = 0
  private aimYaw = 0
  private desiredYaw = 0

  // Perception & memory
  private currentTargetId: string | null = null
  private canSeeTarget = false
  private seenFor = 0
  private trackTime = 0
  private reactionDelay = 0.33
  private lastSeenPos = new THREE.Vector3()
  private lastSeenAt = -99
  private heardPos: THREE.Vector3 | null = null
  private heardAt = -99
  private lastHurtDir: THREE.Vector3 | null = null

  // Navigation & movement
  private path: THREE.Vector3[] = []
  private pathIdx = 0
  private laneWpIdx = 0
  private repathT = 0
  private coverPoint: THREE.Vector3 | null = null
  private coverTimer = 0
  private lastStuckPos = new THREE.Vector3()
  private stuckClock = 0
  private stuckStrikes = 0
  private tryingToMove = false
  private vy = 0
  private onGround = true
  private padCd = 0

  // Combat & weapons
  mag = MAG
  private reloadT = 0
  private shotCd = 0
  private burstLeft = 0
  private strafeDir = Math.random() < 0.5 ? 1 : -1
  private strafeSwitchT = 0.8 + Math.random() * 0.9
  private crouchPeek = false
  private bombCd = 4 + Math.random() * 4 // stagger initial grenades

  // Animation
  private animParity = 0
  private moved = false
  private walkPhase = Math.random() * 6
  private moveSpeed = 0
  private alertness = 0
  private headYaw = 0
  private eye = new THREE.Vector3()
  private tmp = new THREE.Vector3()
  private tmp2 = new THREE.Vector3()

  constructor(
    scene: THREE.Scene | null,
    spawn: THREE.Vector3,
    readonly round: number,
    index = 0,
    team: TeamId = 'red',
    callsign?: string,
    opts?: { headless?: boolean; spawnTime?: number },
  ) {
    this.team = team
    this.headless = Boolean(opts?.headless || !scene)
    this.callsign = callsign ?? (team === 'blue' ? `BLUE-${index + 1}` : `RED-${index + 1}`)
    this.id = `${team}-${index}-${this.callsign}`
    this.lane = LANE_ASSIGNMENT[index % LANE_ASSIGNMENT.length]
    this.role = (['rusher', 'flanker', 'anchor'] as const)[index % 3]
    this.pos.copy(spawn)
    this.lastStuckPos.copy(spawn)
    this.maxHp = this.hp = 100
    this.invulnUntil = (opts?.spawnTime ?? 0) + 3.0 // 3-second spawn protection

    // Face toward Mid_Courtyard on spawn
    this.yaw = team === 'blue' ? Math.PI / 2 : -Math.PI / 2
    this.aimYaw = this.yaw
    this.desiredYaw = this.yaw
    this.group.rotation.y = this.yaw

    // Start at the team's own end of the assigned lane
    const lanePts = LANE_WAYPOINTS[this.lane]
    this.laneWpIdx = team === 'blue' ? 0 : lanePts.length - 1

    if (!this.headless && scene) {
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
    } else {
      this.muzzle = new THREE.Object3D()
      this.muzzle.position.set(0, 1.35, 0.5)
      this.group.add(this.muzzle)
    }
  }

  get alive() {
    return this.state !== 'DEAD'
  }

  consumeLanded(): boolean {
    return this.visual?.consumeLanded() ?? false
  }

  eyePos(out = this.eye): THREE.Vector3 {
    const h = this.crouchPeek ? 1.32 : 1.55
    return out.set(this.pos.x, this.pos.y + h, this.pos.z)
  }

  muzzleWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    this.group.updateMatrixWorld(true)
    this.muzzle.getWorldPosition(out)
    // Guard against uninitialized zero-vector muzzle before async GLB attaches
    if (out.distanceToSquared(this.pos) > 9 || out.y < this.pos.y + 0.3) {
      out.set(
        this.pos.x + Math.sin(this.yaw) * 0.45,
        this.pos.y + (this.crouchPeek ? 1.15 : 1.36),
        this.pos.z + Math.cos(this.yaw) * 0.45,
      )
    }
    return out
  }

  /** Ray test against head sphere and body box. */
  hitTest(o: THREE.Vector3, d: THREE.Vector3, maxT: number): { t: number; head: boolean } | null {
    if (!this.alive) return null
    const headY = this.crouchPeek ? HEAD_Y - 0.22 : HEAD_Y
    const th = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, this.pos.x, this.pos.y + headY, this.pos.z, HEAD_R + 0.02)
    const box: AABB = {
      minX: this.pos.x - 0.32,
      maxX: this.pos.x + 0.32,
      minY: this.pos.y,
      maxY: this.pos.y + (this.crouchPeek ? 1.22 : 1.44),
      minZ: this.pos.z - 0.32,
      maxZ: this.pos.z + 0.32,
    }
    const tb = rayAABB(o.x, o.y, o.z, d.x, d.y, d.z, box, maxT)
    if (th !== null && th <= maxT && (tb === null || th <= tb + 0.25)) return { t: th, head: true }
    if (tb !== null) return { t: tb, head: false }
    return null
  }

  /** Applies damage (respecting 3s spawn protection). Returns true if this hit kills the bot. */
  damage(amount: number, dir?: THREE.Vector3, now?: number): boolean {
    if (!this.alive) return false
    const clock = now ?? this.t
    if (clock < this.invulnUntil) return false
    const absorbed = this.armor > 0 ? Math.min(this.armor, amount * 0.4) : 0
    this.armor = Math.max(0, this.armor - absorbed)
    this.hp -= amount - absorbed
    this.lastDamagedAt = clock
    if (dir) this.lastHurtDir = dir.clone().negate().setY(0).normalize()
    this.healthBar?.setRatio(Math.max(0, this.hp) / this.maxHp)
    if (this.hp <= 0) {
      this.hp = 0
      this.state = 'DEAD'
      this.currentTargetId = null
      this.canSeeTarget = false
      if (this.healthBar) this.healthBar.sprite.visible = false
      if (this.allyTag) this.allyTag.sprite.visible = false
      this.visual?.die(dir ?? null, this.yaw)
      return true
    }
    return false
  }

  heal(hpAmount: number, shieldAmount = 0) {
    if (!this.alive) return
    this.hp = Math.min(this.maxHp, this.hp + hpAmount)
    this.armor = Math.min(50, this.armor + shieldAmount)
    this.healthBar?.setRatio(this.hp / this.maxHp)
  }

  markFired() {
    this.lastFiredAt = this.t
  }

  recentlyFired(): boolean {
    return this.alive && this.t - this.lastFiredAt < 3.0
  }

  /** Sound stimulus: gunshots within 35m or explosions within 45m alert idle/roaming bots. */
  hear(at: THREE.Vector3, maxRange = 35) {
    if (!this.alive) return
    if (this.pos.distanceToSquared(at) > maxRange * maxRange) return
    this.heardPos = at.clone()
    this.heardAt = this.t
  }

  /** Updates floating enemy health bar visibility (LOS-only, never through walls). */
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
      this.visibleToPlayer = dist < 64 && lineOfSight(colliders, playerEye, this.eyePos())
    }
    this.healthBar.sprite.visible = this.visibleToPlayer
  }

  /** Syncs this bot into the shared EntityRegistry. */
  syncToRegistry(registry: EntityRegistry) {
    const existing = registry.get(this.id)
    if (existing) {
      existing.alive = this.alive
      existing.health = this.hp
      existing.armor = this.armor
      existing.invulnUntil = this.invulnUntil
      existing.position.copy(this.pos)
      this.eyePos(existing.eyePosition)
      existing.velocity.copy(this.vel)
    } else {
      registry.upsert({
        id: this.id,
        callsign: this.callsign,
        team: this.team,
        isBot: true,
        alive: this.alive,
        health: this.hp,
        maxHealth: this.maxHp,
        armor: this.armor,
        invulnUntil: this.invulnUntil,
        position: this.pos.clone(),
        eyePosition: this.eyePos(new THREE.Vector3()),
        velocity: this.vel.clone(),
        bot: this,
      })
    }
  }

  getDebugInfo(registry: EntityRegistry): BotDebugSnapshot {
    const tgt = this.currentTargetId ? registry.get(this.currentTargetId) : null
    return {
      id: this.id,
      callsign: this.callsign,
      team: this.team,
      state: this.state,
      hp: Math.round(this.hp),
      ammo: this.mag,
      targetCallsign: tgt?.alive ? tgt.callsign : null,
      pos: this.pos.clone(),
      yaw: this.yaw,
      path: this.path.slice(this.pathIdx),
      lastSeen: this.t - this.lastSeenAt <= MEMORY_SEC ? this.lastSeenPos.clone() : null,
      stuckRecoveries: this.stuckRecoveries,
    }
  }

  // ==================== MAIN UPDATE ====================

  update(dt: number, ctx: BotContext) {
    if (this.state === 'DEAD') {
      this.visual?.updateDead(dt)
      return
    }
    this.t = ctx.time
    const prevX = this.pos.x
    const prevZ = this.pos.z
    this.moved = false
    this.tryingToMove = false
    this.crouchPeek = false
    this.padCd = Math.max(0, this.padCd - dt)
    this.bombCd = Math.max(0, this.bombCd - dt)
    this.shotCd = Math.max(0, this.shotCd - dt)
    this.repathT = Math.max(0, this.repathT - dt)

    const prof = DIFFICULTY_PROFILES[ctx.difficulty]

    // Reload timer
    if (this.reloadT > 0) {
      this.reloadT -= dt
      if (this.reloadT <= 0) {
        this.reloadT = 0
        this.mag = MAG
      }
    }

    // 10Hz AI perception & FSM decision tick
    this.decisionT -= dt
    if (this.decisionT <= 0) {
      this.decisionT = 0.1
      this.perceiveAndDecide(ctx, prof)
    }

    // Per-frame execution: evasion, movement, combat, ground snap, animations
    const target = this.currentTargetId ? ctx.registry.get(this.currentTargetId) ?? null : null
    const targetValid = Boolean(target && target.alive && target.team !== this.team)
    if (!targetValid) {
      this.currentTargetId = null
      this.canSeeTarget = false
      this.trackTime = 0
    }

    // Evade incoming enemy bombs immediately
    const evaded = this.evadeBombs(dt, ctx)

    if (!evaded) {
      switch (this.state) {
        case 'ENGAGE':
          this.execEngage(dt, ctx, targetValid ? target! : null, prof)
          break
        case 'TAKE_COVER':
          this.execTakeCover(dt, ctx, targetValid ? target! : null)
          break
        case 'RETREAT':
        case 'PICKUP':
        case 'FLANK':
        case 'REGROUP':
        case 'ROAM':
          this.execNavigate(dt, ctx)
          break
      }
    }

    // Vertical physics + ground snap to Walkable_Floors + jump-pad links
    this.stepVertical(dt, ctx)

    // Keep strictly inside playable island bounds & out of enemy spawn bay (no spawn-camping)
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, ARENA_BOUNDS.minX + 1, ARENA_BOUNDS.maxX - 1)
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, ARENA_BOUNDS.minZ + 1, ARENA_BOUNDS.maxZ - 1)
    if (this.team === 'red' && this.pos.x < -28.5) this.pos.x = -28.5
    if (this.team === 'blue' && this.pos.x > 28.5) this.pos.x = 28.5

    // Stuck detection (only while intentionally moving)
    this.checkStuck(dt, ctx)

    // Measure actual displacement for velocity & walk animation
    const dx = this.pos.x - prevX
    const dz = this.pos.z - prevZ
    const stepDist = Math.hypot(dx, dz)
    this.vel.set(dt > 1e-4 ? dx / dt : 0, this.vy, dt > 1e-4 ? dz / dt : 0)
    this.moveSpeed = dt > 1e-4 ? stepDist / dt : 0
    this.moved = this.moveSpeed > 0.35
    if (this.moved) this.walkPhase += dt * (this.moveSpeed * 2.15)

    // Smooth aim & body rotation (no instant snapping or jittering)
    this.aimYaw += wrap(this.desiredYaw - this.aimYaw) * Math.min(1, dt * prof.aimSpeed)
    this.yaw += wrap(this.aimYaw - this.yaw) * Math.min(1, dt * 10)
    this.group.rotation.y = this.yaw

    this.applyPosture(dt)
  }

  // ==================== 10Hz PERCEPTION & FSM ====================

  private perceiveAndDecide(ctx: BotContext, prof: DiffProfile) {
    const enemies = ctx.registry.livingEnemiesOf(this.team)
    const myEye = this.eyePos()
    const myIntel = this.team === 'blue' ? ctx.blueIntel : ctx.redIntel

    let bestVisible: CombatEntity | null = null
    let bestScore = Infinity
    let visibleCount = 0

    // Evaluate living enemies within 60m & 110° FOV cone using staggered raycast budget
    for (const e of enemies) {
      const dist = myEye.distanceTo(e.eyePosition)
      if (dist > VISION_RANGE) continue

      const toYaw = Math.atan2(e.position.x - this.pos.x, e.position.z - this.pos.z)
      const angle = Math.abs(wrap(toYaw - this.yaw))
      // Engaged bots have slightly wider peripheral awareness (85°), roaming uses strict 55° (110° cone)
      const halfCone = this.state === 'ENGAGE' && e.id === this.currentTargetId ? 1.48 : VISION_HALF_CONE
      if (angle > halfCone) continue

      // Spend 1 raycast from shared per-frame budget (20/frame max)
      if (ctx.rayBudget.remaining <= 0) break
      ctx.rayBudget.remaining -= 1

      if (lineOfSight(ctx.colliders, myEye, e.eyePosition)) {
        visibleCount += 1
        myIntel.report(e.id, e.position, ctx.time, this.id)
        // Prioritize closest, low-HP, and non-spawn-protected enemies
        const protectedPenalty = ctx.time < e.invulnUntil ? 35 : 0
        const lowHpBonus = (1 - e.health / Math.max(1, e.maxHealth)) * 12
        const score = dist - lowHpBonus + protectedPenalty
        if (score < bestScore) {
          bestScore = score
          bestVisible = e
        }
      }
    }

    if (bestVisible) {
      if (bestVisible.id !== this.currentTargetId) {
        this.currentTargetId = bestVisible.id
        this.seenFor = 0
        this.trackTime = 0
        this.reactionDelay =
          prof.reactionMin + Math.random() * Math.max(0.01, prof.reactionMax - prof.reactionMin)
      }
      this.canSeeTarget = true
      this.seenFor += 0.1
      this.trackTime += 0.1
      this.lastSeenPos.copy(bestVisible.position)
      this.lastSeenAt = ctx.time
    } else {
      this.canSeeTarget = false
      this.seenFor = Math.max(0, this.seenFor - 0.15)
      this.trackTime = Math.max(0, this.trackTime - 0.2)
    }

    // If just shot from behind/flank and we don't see anyone, turn toward incoming fire!
    if (!bestVisible && this.lastHurtDir && ctx.time - this.lastDamagedAt < 0.6) {
      this.desiredYaw = Math.atan2(this.lastHurtDir.x, this.lastHurtDir.z)
      this.lastHurtDir = null
    }

    // --- Tactical Bomb Decision (max 1 per 12s per bot) ---
    if (this.bombCd <= 0 && ctx.onThrowBomb) {
      // 1) Cluster of 2+ enemies near our visible target
      if (bestVisible) {
        const d = this.pos.distanceTo(bestVisible.position)
        if (d >= 7 && d <= 26) {
          let cluster = 0
          for (const e of enemies) {
            if (e.position.distanceTo(bestVisible.position) <= 6.0) cluster += 1
          }
          if (cluster >= 2 || visibleCount >= 2) {
            this.throwBombAt(ctx, bestVisible.position)
          }
        }
      }
      // 2) Enemy just ducked behind cover (last seen 0.4s..2.5s ago, 8..24m away)
      else if (ctx.time - this.lastSeenAt >= 0.4 && ctx.time - this.lastSeenAt <= 2.5) {
        const d = this.pos.distanceTo(this.lastSeenPos)
        if (d >= 8 && d <= 24) {
          this.throwBombAt(ctx, this.lastSeenPos)
        }
      }
    }

    // --- 7-State Tactical Transitions ---
    const lowHp = this.hp < this.maxHp * 0.38
    const needReload = this.mag === 0 || (this.reloadT > 0)
    const canSafeReload = this.mag <= Math.floor(MAG * 0.3) && !this.canSeeTarget

    // 1. RETREAT if low HP -> seek nearest ready medkit/shield or cover
    if (lowHp && this.state !== 'RETREAT') {
      const med = this.findNearestPickup(ctx, ['medkit', 'chest'], 32)
      if (med) {
        this.enterState('RETREAT', med.pos, ctx)
        return
      }
      if (bestVisible) {
        const cov = ctx.nav.findCoverFrom(this.pos, bestVisible.eyePosition, ctx.colliders, 18)
        if (cov) {
          this.coverPoint = cov
          this.coverTimer = 2.0
          this.enterState('TAKE_COVER', cov, ctx)
          return
        }
      }
    }

    // 2. TAKE_COVER if empty mag / reloading while in combat
    if (needReload && this.canSeeTarget && bestVisible && this.state !== 'TAKE_COVER') {
      const cov = ctx.nav.findCoverFrom(this.pos, bestVisible.eyePosition, ctx.colliders, 14)
      if (cov) {
        this.coverPoint = cov
        this.coverTimer = 1.6
        this.startReload()
        this.enterState('TAKE_COVER', cov, ctx)
        return
      }
    }

    // Reload safely when out of sight and mag <= 30% (never reload in open above 30%)
    if (canSafeReload && this.reloadT <= 0) {
      this.startReload()
    }

    // Hold TAKE_COVER until reloaded or timer expires
    if (this.state === 'TAKE_COVER') {
      this.coverTimer -= 0.1
      if (this.coverTimer > 0 && (this.reloadT > 0 || lowHp)) return
    }

    // 3. ENGAGE if we see a living enemy
    if (bestVisible) {
      this.state = 'ENGAGE'
      return
    }

    // 4. Memory push / FLANK toward enemy's last seen position for 4 seconds
    const hasMemory = ctx.time - this.lastSeenAt <= MEMORY_SEC
    if (hasMemory) {
      if (this.role === 'flanker' && this.state !== 'FLANK') {
        const flankTarget = this.pickFlankPoint(this.lastSeenPos, ctx)
        this.enterState('FLANK', flankTarget, ctx)
        return
      }
      if (this.state !== 'FLANK' || this.pathIdx >= this.path.length) {
        this.enterState('FLANK', this.lastSeenPos, ctx)
      }
      return
    }

    // 5. Hearing: turn toward & investigate recent gunshot (35m) or explosion (45m)
    if (this.heardPos && ctx.time - this.heardAt <= 3.0) {
      const hp = this.heardPos
      this.heardPos = null
      this.enterState('FLANK', ctx.nav.randomNear(hp.x, hp.z, 3), ctx)
      return
    }

    // 6. Team Intel: respond to teammate's recent enemy sighting
    const sightings = myIntel.recent(ctx.time, 3.0)
    if (sightings.length > 0 && this.state === 'ROAM') {
      let nearest = sightings[0]
      let bestD = this.pos.distanceTo(nearest.pos)
      for (const s of sightings) {
        const d = this.pos.distanceTo(s.pos)
        if (d < bestD) {
          bestD = d
          nearest = s
        }
      }
      if (bestD < 36) {
        this.enterState('FLANK', ctx.nav.randomNear(nearest.pos.x, nearest.pos.z, 3.5), ctx)
        return
      }
    }

    // 7. PICKUP: grab nearby medkit/shield/ammo when hurt or low on mag
    if (this.hp < 78 || this.mag < 12) {
      const pick = this.findNearestPickup(ctx, ['medkit', 'chest', 'pod', 'ammo'], 16)
      if (pick) {
        if (this.state !== 'PICKUP') this.enterState('PICKUP', pick.pos, ctx)
        return
      }
    }

    // 8. REGROUP: if isolated > 28m from all living teammates, move toward nearest teammate
    const mates = ctx.registry.livingTeammatesOf(this.team, this.id)
    if (mates.length > 0 && this.state === 'ROAM') {
      let minMateD = Infinity
      let closestMate: CombatEntity | null = null
      for (const m of mates) {
        const d = this.pos.distanceTo(m.position)
        if (d < minMateD) {
          minMateD = d
          closestMate = m
        }
      }
      if (closestMate && minMateD > 28) {
        this.enterState('REGROUP', closestMate.position, ctx)
        return
      }
    }

    // 9. Default: ROAM along assigned 2-1-2 tactical lane (Left / Mid / Right)
    if (this.state !== 'ROAM' || this.pathIdx >= this.path.length) {
      const wp = this.nextLaneWaypoint()
      this.enterState('ROAM', wp, ctx)
    }
  }

  private enterState(next: BotState, dest: THREE.Vector3, ctx: BotContext) {
    this.state = next
    const safeDest = this.clampNoSpawnCamp(dest)
    if (this.repathT <= 0 || this.pathIdx >= this.path.length) {
      this.path = ctx.nav.findPath(this.pos, safeDest)
      this.pathIdx = 0
      this.repathT = 0.45
    }
  }

  private clampNoSpawnCamp(p: THREE.Vector3): THREE.Vector3 {
    const out = p.clone()
    if (this.team === 'red' && out.x < -27) out.x = -27
    if (this.team === 'blue' && out.x > 27) out.x = 27
    return out
  }

  private nextLaneWaypoint(): THREE.Vector3 {
    const pts = LANE_WAYPOINTS[this.lane]
    const cur = pts[this.laneWpIdx % pts.length]
    if (this.pos.distanceTo(cur) < 3.5) {
      // Advance back & forth along our assigned lane so teams naturally meet in Mid / Lanes
      if (this.team === 'blue') {
        this.laneWpIdx = this.laneWpIdx >= pts.length - 1 ? 1 : this.laneWpIdx + 1
      } else {
        this.laneWpIdx = this.laneWpIdx <= 0 ? pts.length - 2 : this.laneWpIdx - 1
      }
    }
    return pts[this.laneWpIdx % pts.length]
  }

  private pickFlankPoint(enemyPos: THREE.Vector3, ctx: BotContext): THREE.Vector3 {
    const offsetZ = enemyPos.z >= 0 ? -10 : 10
    return ctx.nav.randomNear(enemyPos.x, THREE.MathUtils.clamp(enemyPos.z + offsetZ, -30, 30), 4)
  }

  private findNearestPickup(ctx: BotContext, kinds: PickupSpot['kind'][], maxDist: number): PickupSpot | null {
    let best: PickupSpot | null = null
    let bestD = maxDist
    for (const p of ctx.pickups) {
      if (!p.ready || !kinds.includes(p.kind)) continue
      const d = this.pos.distanceTo(p.pos)
      if (d < bestD) {
        bestD = d
        best = p
      }
    }
    return best
  }

  private startReload() {
    if (this.reloadT > 0 || this.mag >= MAG) return
    this.reloadT = 1.65
    this.burstLeft = 0
  }

  private throwBombAt(ctx: BotContext, targetPos: THREE.Vector3) {
    this.bombCd = BOMB_COOLDOWN
    const from = this.eyePos(new THREE.Vector3())
    ctx.onThrowBomb?.(this, from, targetPos.clone())
  }

  // ==================== PER-FRAME EXECUTION ====================

  private evadeBombs(dt: number, ctx: BotContext): boolean {
    for (const b of ctx.activeBombs) {
      if (b.team === this.team) continue
      const d = this.pos.distanceTo(b.pos)
      if (d < 7.5 && b.fuse > 0.05) {
        const away = this.tmp.subVectors(this.pos, b.pos).setY(0)
        if (away.lengthSq() < 0.01) away.set(1, 0, 0)
        away.normalize()
        this.moveDir(away, 5.2, dt, ctx)
        this.desiredYaw = Math.atan2(away.x, away.z)
        return true
      }
    }
    return false
  }

  private execNavigate(dt: number, ctx: BotContext) {
    if (this.pathIdx >= this.path.length) return
    const wp = this.path[this.pathIdx]
    const to = this.tmp.subVectors(wp, this.pos)
    to.y = 0
    const d = to.length()
    if (d < 0.9) {
      this.pathIdx += 1
      return
    }
    to.divideScalar(d)
    const speed = this.state === 'RETREAT' ? 5.1 : this.state === 'FLANK' ? 4.8 : 4.35
    this.moveDir(to, speed, dt, ctx)

    // Pre-aim last seen enemy if within 4s memory, otherwise look where we're walking
    if (ctx.time - this.lastSeenAt <= MEMORY_SEC && this.pos.distanceTo(this.lastSeenPos) < 24) {
      this.desiredYaw = Math.atan2(this.lastSeenPos.x - this.pos.x, this.lastSeenPos.z - this.pos.z)
    } else {
      this.desiredYaw = Math.atan2(to.x, to.z)
    }
  }

  private execTakeCover(dt: number, ctx: BotContext, target: CombatEntity | null) {
    if (this.coverPoint && this.pos.distanceTo(this.coverPoint) > 1.0) {
      this.execNavigate(dt, ctx)
    } else {
      this.crouchPeek = true
      if (target) {
        this.desiredYaw = Math.atan2(target.position.x - this.pos.x, target.position.z - this.pos.z)
      }
    }
  }

  private execEngage(dt: number, ctx: BotContext, target: CombatEntity | null, prof: DiffProfile) {
    if (!target || !target.alive) {
      this.state = 'ROAM'
      return
    }

    const toTarget = this.tmp.subVectors(target.position, this.pos)
    toTarget.y = 0
    const dist = toTarget.length() || 0.001
    this.desiredYaw = Math.atan2(toTarget.x, toTarget.z)

    // Combat strafing & crouch-peeking
    this.strafeSwitchT -= dt
    if (this.strafeSwitchT <= 0) {
      this.strafeDir = -this.strafeDir
      this.strafeSwitchT = 0.7 + Math.random() * 1.1
    }

    const dirX = toTarget.x / dist
    const dirZ = toTarget.z / dist
    const perpX = -dirZ * this.strafeDir
    const perpZ = dirX * this.strafeDir

    // Close in if far (>26m), back off if too close (<5m), otherwise strafe left/right
    const move = this.tmp2.set(perpX, 0, perpZ)
    if (dist > 26) {
      move.x += dirX * 0.65
      move.z += dirZ * 0.65
    } else if (dist < 5.5) {
      move.x -= dirX * 0.6
      move.z -= dirZ * 0.6
    }
    move.normalize()

    // Crouch-peek briefly during bursts at medium/long range
    this.crouchPeek = dist > 11 && this.burstLeft > 0 && this.role === 'anchor'
    const strafeSpeed = this.crouchPeek ? 1.6 : 3.2
    this.moveDir(move, strafeSpeed, dt, ctx)

    // Reload if empty
    if (this.mag <= 0) {
      this.startReload()
      return
    }

    // Fire only when: LOS confirmed, reaction delay passed, aim aligned within 22°, not reloading, target unprotected
    const aimErr = Math.abs(wrap(this.desiredYaw - this.aimYaw))
    if (
      this.canSeeTarget &&
      this.reloadT <= 0 &&
      this.seenFor >= this.reactionDelay &&
      aimErr < 0.38 &&
      this.shotCd <= 0 &&
      ctx.time >= target.invulnUntil
    ) {
      this.fireAt(ctx, target, dist, prof)
    }
  }

  private fireAt(ctx: BotContext, target: CombatEntity, dist: number, prof: DiffProfile) {
    // Hard anti-wallhack guard: verify real LOS right before firing
    const myEye = this.eyePos()
    if (!lineOfSight(ctx.colliders, myEye, target.eyePosition)) {
      this.canSeeTarget = false
      return
    }

    if (this.burstLeft <= 0) this.burstLeft = 3 + Math.floor(Math.random() * 3)
    this.mag -= 1
    this.burstLeft -= 1
    this.shotCd = this.burstLeft > 0 ? prof.burstInterval : prof.burstInterval + 0.22 + Math.random() * 0.18
    this.markFired()

    // Human-like accuracy: error shrinks as bot tracks the same target longer; drops when moving/jumping/hurt
    const trackBonus = Math.min(0.45, this.trackTime * 0.18)
    const movePenalty = this.moved ? 0.025 : 0
    const airPenalty = !this.onGround ? 0.06 : 0
    const flinchPenalty = ctx.time - this.lastDamagedAt < 0.35 ? 0.035 : 0
    const spread = Math.max(0.012, prof.baseSpread * (1 - trackBonus) + movePenalty + airPenalty + flinchPenalty)

    // Distance-scaled hit probability
    const hitProb = THREE.MathUtils.clamp(0.86 - dist * 0.0085 - spread * 4.2, 0.14, 0.9)
    const hit = Math.random() < hitProb
    const headshot = hit && Math.random() < prof.hsChance
    const baseDmg = headshot ? 36 : 16
    const damage = Math.round(baseDmg * prof.damageMul)

    const from = this.muzzleWorldPos()
    const to = target.eyePosition.clone()
    if (!hit) {
      // Visible near-miss tracer
      const miss = Math.max(0.55, dist * spread * 1.4)
      to.x += (Math.random() - 0.5) * miss * 2
      to.y += (Math.random() - 0.5) * miss * 1.2
      to.z += (Math.random() - 0.5) * miss * 2
    } else if (!headshot) {
      to.y -= 0.35
    }

    ctx.onShot(this, target, hit, headshot, damage, from, to)
  }

  // ==================== MOVEMENT, SEPARATION & STUCK RECOVERY ====================

  private moveDir(dir: THREE.Vector3, speed: number, dt: number, ctx: BotContext) {
    this.tryingToMove = true
    let vx = dir.x * speed
    let vz = dir.z * speed

    // Separation steering from all other living entities within 1.25m so bots never clump
    for (const other of ctx.registry.all()) {
      if (!other.alive || other.id === this.id) continue
      const ox = this.pos.x - other.position.x
      const oz = this.pos.z - other.position.z
      const d2 = ox * ox + oz * oz
      if (d2 > 0.0001 && d2 < 1.25 * 1.25) {
        const d = Math.sqrt(d2)
        const push = ((1.25 - d) / 1.25) * 3.8
        vx += (ox / d) * push
        vz += (oz / d) * push
      }
    }

    this.pos.x += vx * dt
    this.pos.z += vz * dt
    resolveCircle(this.pos, BOT_RADIUS, this.pos.y, ctx.colliders)
  }

  private stepVertical(dt: number, ctx: BotContext) {
    // Only trigger jump pads intentionally when navigating near a jump-pad link
    if (this.onGround && this.padCd <= 0 && ctx.jumpPads && this.state === 'FLANK') {
      for (const pad of ctx.jumpPads) {
        const dx = this.pos.x - pad.pos.x
        const dz = this.pos.z - pad.pos.z
        if (dx * dx + dz * dz <= pad.radius * pad.radius && Math.abs(this.pos.y - pad.pos.y) < 1.2) {
          this.vy = pad.launchY * 0.85
          this.onGround = false
          this.padCd = 3.0
          break
        }
      }
    }

    if (!this.onGround) {
      this.vy -= 20.3 * dt
      this.pos.y += this.vy * dt
    }

    const ground = groundHeight(
      this.pos.x,
      this.pos.z,
      BOT_RADIUS,
      this.pos.y,
      ctx.colliders,
      ctx.walkableMeshes,
    )
    if (this.pos.y <= ground + 0.04) {
      this.pos.y = ground
      this.vy = 0
      this.onGround = true
    } else if (this.onGround && this.pos.y - ground <= 0.65) {
      // Smooth stair/ramp descent without floating
      this.pos.y = ground
    } else {
      this.onGround = false
    }
  }

  private checkStuck(dt: number, ctx: BotContext) {
    if (!this.tryingToMove) {
      this.stuckClock = 0
      this.lastStuckPos.copy(this.pos)
      return
    }
    this.stuckClock += dt
    if (this.stuckClock < 2.0) return
    const movedDist = Math.hypot(this.pos.x - this.lastStuckPos.x, this.pos.z - this.lastStuckPos.z)
    this.lastStuckPos.copy(this.pos)
    this.stuckClock = 0

    if (movedDist < 0.5) {
      this.stuckStrikes += 1
      if (this.stuckStrikes >= 2) {
        // Teleport to nearest walkable navmesh point & advance lane waypoint
        const safe = ctx.nav.nearestWalkable(this.pos)
        this.pos.x = safe.x
        this.pos.z = safe.z
        this.pos.y = groundHeight(safe.x, safe.z, BOT_RADIUS, this.pos.y, ctx.colliders, ctx.walkableMeshes)
        this.stuckRecoveries += 1
        this.stuckStrikes = 0
      }
      const nextWp = this.nextLaneWaypoint()
      this.path = ctx.nav.findPath(this.pos, ctx.nav.randomNear(nextWp.x, nextWp.z, 3))
      this.pathIdx = 0
      this.repathT = 0.6
    } else {
      this.stuckStrikes = 0
    }
  }

  private applyPosture(dt: number) {
    if (!this.visual) return
    const targetAlert = this.state === 'ENGAGE' || this.state === 'TAKE_COVER' ? 1 : this.state === 'FLANK' ? 0.55 : 0.15
    this.alertness += (targetAlert - this.alertness) * Math.min(1, dt * 9)
    const headTarget = THREE.MathUtils.clamp(wrap(this.aimYaw - this.yaw), -1.1, 1.1)
    this.headYaw += (headTarget - this.headYaw) * Math.min(1, dt * 16)
    this.animParity ^= 1
    this.visual.animate(dt, {
      moving: this.moved,
      speed: this.moveSpeed,
      phase: this.walkPhase,
      alert: this.alertness,
      headYaw: this.headYaw,
      crouching: this.crouchPeek,
      shooting: this.t - this.lastFiredAt < 0.25,
      reloading: this.reloadT > 0,
      jumping: !this.onGround,
    })
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.group)
    this.visual?.dispose()
    this.allyTag?.dispose()
    this.healthBar?.dispose()
  }
}
