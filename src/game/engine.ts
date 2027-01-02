import * as THREE from 'three'
import { AiDebugOverlay } from './aiDebugOverlay'
import { preloadSoldier } from './soldierModel'
import { Bot, disposeBotAssets, type BotContext } from './bots'
import { groundHeight, raycastWorld } from './collision'
import { Effects } from './effects'
import { EntityRegistry, TeamIntel, type CombatEntity, type TeamId } from './entityRegistry'
import { NavGrid } from './nav'
import { PvpController, type PvpBridge } from './pvp'
import type { NetClient, WelcomeMsg } from '@/net/client'
import { GameAudio } from './audio'
import { haptic, isMobileDevice } from '@/lib/mobile'
import { DEFAULT_SETTINGS, RADIANS_PER_PIXEL, type Settings } from '@/lib/settings'
import { PlayerController } from './player'
import { createRig, type Quality, type RenderRig } from './renderSetup'
import { applySkin, buildViewModel, type SkinLook, type ViewModel } from './weapons'
import { buildWorld, type World } from './world'
import { TdmPropManager } from './tdmProps'
import {
  MATCH, WEAPONS, WEAPON_ORDER,
  type KillEvent, type MatchReport, type MinimapEntity, type Phase, type RoundReport, type Snapshot, type WeaponId,
} from './types'

const TDM_DURATION = 300
const WAVE_SIZE: Record<WeaponId, number> = { frostbite: 0.55, voltfang: 0.8, subzero: 1.45, voidcore: 1.35, prismarc: 1.25 }

interface AmmoState {
  mag: number
  reserve: number
}

interface ThrownGrenade {
  mesh: THREE.Group
  pos: THREE.Vector3
  vel: THREE.Vector3
  fuse: number
  team: TeamId
  ownerId: string
  ownerCallsign: string
}

export interface EngineEvents {
  onMatchEnd: (report: MatchReport) => void
  /** The online match ended because the connection dropped. */
  onPvpClosed?: (reason: string) => void
}

/** The whole shooter: renderer, world, bots, weapons, rounds and economy. */
export class ArcStrikeEngine {
  private rig: RenderRig
  private world: World
  private props: TdmPropManager
  private fx: Effects
  private audio = new GameAudio()
  private player: PlayerController
  private playerHeroId = 'cryo-nova'
  private viewModels = new Map<WeaponId, ViewModel>()
  private skin: (SkinLook & { weapon?: WeaponId | 'all' }) | null = null
  private bots: Bot[] = []
  private allies: Bot[] = []
  private aimingEnemy = false
  private aimCheckT = 0
  private nav: NavGrid
  private pvp: PvpController | null = null
  private registry = new EntityRegistry()
  private blueIntel = new TeamIntel()
  private redIntel = new TeamIntel()
  private aiDebug: AiDebugOverlay | null = null
  private readonly autoDemoMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('demo') === '1' &&
    new URLSearchParams(window.location.search).get('match') === 'auto'
  private raf = 0
  private last = performance.now()
  private matchStart = 0
  private disposed = false
  private canvas: HTMLCanvasElement

  private phase: Phase = 'idle'
  private locked = false
  /** Fallback when the browser refuses pointer lock (for example inside an embedded preview). */
  private soft = false
  private sens: Settings = DEFAULT_SETTINGS
  private lockPulse = 0
  private softPaused = false
  private touchPaused = false
  private readonly mobileMode = isMobileDevice()
  private tabHidden = false
  private aimX = 0
  private aimY = 0
  private lockTimer = 0
  private round = 0
  private roundClock = 0
  private endTimer = 0
  private roundKills: KillEvent[] = []
  private reports: RoundReport[] = []
  private report: MatchReport | null = null

  private hp = 100
  private armor = 50
  private maxArmor = 100
  private money: number = MATCH.startMoney
  private blueKills = 0
  private redKills = 0
  private deaths = 0
  private respawnTimer = 0
  private invulnTimer = 0
  private speedBoostTimer = 0
  private damageBoostTimer = 0
  private radarTimer = 0
  private damageTier = 0
  private interactQueued = false
  private interactPrompt = ''
  private grenades = 2
  private activeGrenades: ThrownGrenade[] = []
  private botRespawnTimers = new Map<Bot, number>()
  private owned: WeaponId[] = ['frostbite']
  private weapon: WeaponId = 'frostbite'
  private ammo: Record<WeaponId, AmmoState> = {
    frostbite: { mag: 32, reserve: 128 },
    voltfang: { mag: 16, reserve: 64 },
    subzero: { mag: 8, reserve: 32 },
    voidcore: { mag: 6, reserve: 24 },
    prismarc: { mag: 5, reserve: 20 },
  }
  private fireCd = 0
  private reloadT = 0
  private reloadTotal = 1
  private triggerDown = false
  private triggerPulled = false
  private scoped = false
  private bloom = 0
  private drawT = 0
  private vmKick = 0
  private lastWheel = 0
  private suspended = false
  private adsT = 0
  private smokeT = 0
  private smokeTick = 0
  private dustT = 0
  private runDustT = 0
  private hazeT = 0

  private kills = 0
  private headshots = 0
  private killStreak = 0
  private lastKillAt = -99
  private firstBloodDone = false
  private aceVictimIds = new Set<number>()
  private leadSide: 'blue' | 'red' | 'tie' = 'tie'
  private lastLeadAnnounceAt = -99
  private lastWarnSec = 11
  private final30sTriggered = false
  private lastPausedAudio = false
  private roundsWon = 0
  private hitMarker = 0
  private headMarker = false
  private damageFlash = 0
  private damageDir = 0
  private hurtPulse = 0
  private feed: { id: number; text: string; hs: boolean; ttl: number }[] = []
  private feedId = 0
  private banner = ''
  private bannerT = 0
  private fps = 60
  private frames = 0
  private fpsClock = 0

  private tmpV = new THREE.Vector3()
  private tmpN = new THREE.Vector3()
  private tmpDir = new THREE.Vector3()
  private ro: ResizeObserver
  private listeners: [EventTarget, string, EventListener][] = []

  constructor(private container: HTMLElement, quality: Quality, private events: EngineEvents) {
    preloadSoldier()
    this.rig = createRig(container, quality)
    this.canvas = this.rig.renderer.domElement
    this.world = buildWorld(
      this.rig.scene,
      () => {
        if (this.disposed) return
        this.props.groundAll(
          (x, z) => groundHeight(x, z, 0.25, 3.0, this.world.colliders, this.world.walkableMeshes),
          this.world.colliders,
        )
        this.nav = new NavGrid(this.world.colliders, 0.55, this.world.jumpPads)
      },
      this.rig.renderer.capabilities.getMaxAnisotropy(),
    )
    this.props = new TdmPropManager(this.rig.scene)
    this.fx = new Effects(this.rig.scene)
    this.nav = new NavGrid(this.world.colliders, 0.55, this.world.jumpPads)
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === 'ai') {
      this.aiDebug = new AiDebugOverlay(this.rig.scene)
    }
    this.player = new PlayerController(this.rig.camera)
    this.player.reset(this.world.playerSpawn, this.world.playerYaw)
    this.ro = new ResizeObserver(() => this.rig.resize())
    this.ro.observe(container)
    this.bind()
    this.equip('frostbite')
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.loop)
  }

  private on(target: EventTarget, type: string, fn: (e: never) => void, options?: AddEventListenerOptions) {
    target.addEventListener(type, fn as EventListener, options)
    this.listeners.push([target, type, fn as EventListener])
  }

  private bind() {
    this.on(window, 'keydown', (e: KeyboardEvent) => {
      this.player.keys.add(e.code)
      if (e.code === 'KeyR') this.startReload()
      if (e.code === 'KeyE') this.interactQueued = true
      if ((e.code === 'KeyG' || e.code === 'KeyQ') && this.phase === 'live' && this.isLocked()) this.throwGrenade()
      if (e.code === 'Enter' && this.phase === 'buy') this.ready()
      const idx = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code)
      if (idx >= 0 && this.phase !== 'idle') {
        const id = WEAPON_ORDER[idx]
        if (this.owned.includes(id)) this.equip(id)
      }
      if (e.code === 'Space' && this.isLocked()) e.preventDefault()
      if (e.code === 'Escape' && this.soft && !this.locked) this.pause()
    })
    this.on(window, 'keyup', (e: KeyboardEvent) => this.player.keys.delete(e.code))
    this.on(document, 'mousemove', (e: MouseEvent) => {
      if (this.locked) {
        this.player.look(e.movementX, e.movementY, this.lookSens())
      } else if (this.soft && !this.softPaused) {
        // Pointer lock is blocked, so use the raw movement deltas like a locked mouse
        // and keep turning when the hidden cursor is pushed against a screen edge.
        this.player.look(e.movementX, e.movementY, this.lookSens())
        const r = this.canvas.getBoundingClientRect()
        this.aimX = ((e.clientX - r.left) / r.width) * 2 - 1
        this.aimY = ((e.clientY - r.top) / r.height) * 2 - 1
      }
    })
    this.on(this.canvas, 'mousedown', (e: MouseEvent) => {
      if (!this.isLocked()) return
      if (e.button === 0) {
        this.triggerDown = true
        this.triggerPulled = true
      }
      if (e.button === 2 && this.phase === 'live' && !this.scoped) {
        this.scoped = true
        this.audio.adsToggle(true)
      }
    })
    this.on(window, 'mouseup', (e: MouseEvent) => {
      if (e.button === 0) this.triggerDown = false
      if (e.button === 2 && this.scoped) {
        this.scoped = false
        this.audio.adsToggle(false)
      }
    })
    this.on(
      this.canvas,
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault()
        if (!this.isLocked() || (this.phase !== 'live' && this.phase !== 'roundEnd')) return
        const now = performance.now()
        if (now - this.lastWheel < 110 || e.deltaY === 0) return
        this.lastWheel = now
        this.cycleWeapon(e.deltaY > 0 ? 1 : -1)
      },
      { passive: false },
    )
    this.on(this.canvas, 'contextmenu', (e: Event) => e.preventDefault())
    this.on(document, 'pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas
      if (this.locked) {
        this.lockPulse += 1
        this.soft = false
        window.clearTimeout(this.lockTimer)
      } else {
        this.triggerDown = false
        this.scoped = false
        this.player.keys.clear()
      }
    })
    this.on(document, 'pointerlockerror', () => {
      console.warn('Pointer lock was refused by the browser (embedded previews usually block it). Using virtual lock.')
      this.enterSoftMode()
    })
    this.on(document, 'visibilitychange', () => {
      this.tabHidden = document.hidden
      if (!document.hidden) {
        this.last = performance.now()
        this.audio.resume()
      }
    })
  }

  // ---------- public API ----------

  requestLock() {
    this.audio.resume()
    if (this.mobileMode) {
      this.touchPaused = false
      return
    }
    this.softPaused = false
    window.clearTimeout(this.lockTimer)
    if (this.soft) {
      this.canvas.style.cursor = 'none'
      this.lockPulse += 1
      return
    }
    // Some embedded previews never grant pointer lock; fall back to cursor aiming instead of freezing.
    this.lockTimer = window.setTimeout(() => {
      if (!this.locked) this.enterSoftMode()
    }, 700)
    try {
      Promise.resolve(this.canvas.requestPointerLock()).catch(() => this.enterSoftMode())
    } catch {
      this.enterSoftMode()
    }
  }

  private isLocked() {
    if (this.mobileMode) return !this.touchPaused
    return this.locked || (this.soft && !this.softPaused)
  }

  // ---------- Mobile Touch Controls API ----------

  setTouchMove(x: number, y: number, sprint: boolean) {
    this.player.touchMoveX = x
    this.player.touchMoveY = y
    this.player.touchSprint = sprint
  }

  /** Touch drag look with light mobile-only aim assist (35% slowdown over enemy + gentle pull within 3°, never snaps). */
  touchLook(dx: number, dy: number) {
    if (!this.isLocked() || this.phase === 'idle' || this.phase === 'matchEnd') return
    let sens = RADIANS_PER_PIXEL * 1.45 * this.sens.touchSensitivity
    if (this.scoped) {
      const def = WEAPONS[this.weapon]
      sens *= (def.scoped ? 0.35 : 0.55) * this.sens.zoom
    }
    if (this.aimingEnemy) sens *= 0.65
    this.player.look(dx, dy, sens)
    this.applyMobileAimAssist()
  }

  private applyMobileAimAssist() {
    if (!this.mobileMode || this.hp <= 0 || this.phase !== 'live' || this.bots.length === 0) return
    const cam = this.rig.camera
    cam.updateMatrixWorld()
    const origin = this.player.eye()
    const dir = cam.getWorldDirection(this.tmpDir).clone()
    const maxAngleRad = (3 * Math.PI) / 180
    let bestYawErr = 0
    let bestPitchErr = 0
    let bestAng = maxAngleRad

    for (const b of this.bots) {
      if (!b.alive) continue
      const target = b.pos.clone().setY(b.pos.y + 1.2)
      const toTarget = target.sub(origin)
      const dist = toTarget.length()
      if (dist < 1 || dist > 55) continue
      toTarget.divideScalar(dist)
      const ang = Math.acos(Math.max(-1, Math.min(1, dir.dot(toTarget))))
      if (ang < bestAng) {
        bestAng = ang
        const targetYaw = Math.atan2(-toTarget.x, -toTarget.z)
        const targetPitch = Math.asin(Math.max(-1, Math.min(1, toTarget.y)))
        let dyaw = targetYaw - this.player.yaw
        while (dyaw > Math.PI) dyaw -= Math.PI * 2
        while (dyaw < -Math.PI) dyaw += Math.PI * 2
        bestYawErr = dyaw
        bestPitchErr = targetPitch - this.player.pitch
      }
    }
    if (bestAng < maxAngleRad) {
      this.player.yaw += bestYawErr * 0.12
      this.player.pitch = Math.max(-1.48, Math.min(1.48, this.player.pitch + bestPitchErr * 0.12))
    }
  }

  setTouchFire(down: boolean) {
    if (down) {
      this.audio.resume()
      this.triggerDown = true
      this.triggerPulled = true
    } else {
      this.triggerDown = false
    }
  }

  toggleTouchAds() {
    if (this.phase !== 'live' || this.hp <= 0) return
    this.scoped = !this.scoped
    this.audio.adsToggle(this.scoped)
  }

  touchJump(down: boolean) {
    this.player.touchJumpHold = down
  }

  touchReload() {
    this.startReload()
  }

  touchGrenade() {
    if (this.phase === 'live' && this.isLocked()) this.throwGrenade()
  }

  touchEquip(id: WeaponId) {
    if (this.phase !== 'idle' && this.owned.includes(id)) this.equip(id)
  }

  setTouchPaused(paused: boolean) {
    this.touchPaused = paused
    if (paused) {
      this.triggerDown = false
      this.player.touchMoveX = 0
      this.player.touchMoveY = 0
      this.player.touchSprint = false
      this.player.touchJumpHold = false
    }
  }

  private enterSoftMode() {
    if (this.locked) return
    this.soft = true
    this.softPaused = false
    this.lockPulse += 1
    this.canvas.style.cursor = 'none'
  }

  setSensitivity(s: Settings) {
    this.sens = s
    this.audio.setVolumes(s.music, s.musicVolume, s.sfxVolume, s.voiceVolume)
    this.rig.setGraphicsPreset(s.graphicsQuality)
  }

  /** Builds toward clutch moments: fewer enemies left, low health, or the last seconds of a match. */
  private musicIntensity(): number {
    if (this.phase === 'idle' || this.phase === 'matchEnd') return 0.15
    if (this.phase === 'buy') return 0.25
    if (this.phase === 'roundEnd') return 0.3
    if (this.pvp) {
      if (this.hp <= 0) return 0.3
      return this.pvp.secondsLeft < 30 || this.hp < 35 ? 1 : 0.72
    }
    const left = this.bots.filter((b) => b.alive).length
    if (this.bots.length > 1 && left <= 1) return 1
    if (this.hp < 35) return 0.95
    return 0.62 + 0.18 * (1 - left / Math.max(1, this.bots.length))
  }

  /** Radians per pixel: 0.55x in standard ADS and 0.35x in full scope for smooth micro-tracking. */
  private lookSens() {
    const base = RADIANS_PER_PIXEL * this.sens.mouse
    if (!this.scoped) return base
    const def = WEAPONS[this.weapon]
    return base * (def.scoped ? 0.35 : 0.55) * this.sens.zoom
  }

  pause() {
    if (this.soft) {
      this.softPaused = true
      this.canvas.style.cursor = 'default'
    }
    this.triggerDown = false
    this.player.keys.clear()
  }

  startMatch(starterWeapon: WeaponId = 'frostbite') {
    this.audio.resume()
    this.kills = 0
    this.headshots = 0
    this.killStreak = 0
    this.lastKillAt = -99
    this.firstBloodDone = false
    this.aceVictimIds.clear()
    this.leadSide = 'tie'
    this.lastLeadAnnounceAt = -99
    this.lastWarnSec = 11
    this.final30sTriggered = false
    this.deaths = 0
    this.blueKills = 0
    this.redKills = 0
    this.roundsWon = 0
    this.reports = []
    this.roundKills = []
    this.report = null
    this.round = 0
    this.roundClock = 0
    this.money = MATCH.startMoney
    this.maxArmor = 100
    this.armor = 50
    this.hp = 100
    this.respawnTimer = 0
    this.invulnTimer = 2.0
    this.speedBoostTimer = 0
    this.damageBoostTimer = 0
    this.radarTimer = 0
    this.damageTier = 0
    this.interactQueued = false
    this.interactPrompt = ''
    this.grenades = 2
    this.clearGrenades()
    this.botRespawnTimers.clear()
    this.owned = [...WEAPON_ORDER]
    this.refillAmmo(2)
    this.matchStart = performance.now()
    this.props.resetMatch()
    this.bots.forEach((b) => b.dispose(this.rig.scene))
    this.allies.forEach((a) => a.dispose(this.rig.scene))
    const redNames = ['REX', 'BLAZE', 'ECHO', 'TITAN', 'GHOST']
    const blueNames = this.autoDemoMode ? ['SOLAR', 'AETHER', 'VOLT', 'NOVA', 'FLARE'] : ['AETHER', 'VOLT', 'NOVA', 'FLARE']
    const redSpawns = this.world.redSpawns.length ? this.world.redSpawns : this.world.botSpawns
    const blueSpawns = this.autoDemoMode
      ? this.world.blueSpawns.length
        ? this.world.blueSpawns
        : [this.world.playerSpawn]
      : this.world.blueSpawns.length > 1
        ? this.world.blueSpawns.slice(1)
        : [this.world.playerSpawn]
    this.bots = redNames.map(
      (name, i) => new Bot(this.rig.scene, redSpawns[i % redSpawns.length], 1, i, 'red', name, { spawnTime: 0 }),
    )
    this.allies = blueNames.map(
      (name, i) => new Bot(this.rig.scene, blueSpawns[i % blueSpawns.length], 1, this.autoDemoMode ? i : i + 1, 'blue', name, { spawnTime: 0 }),
    )
    if (this.autoDemoMode) {
      this.hp = 0 // spectator mode: all 10 combatants are bots
      this.respawnTimer = 99999
    }
    this.registry.clear()
    this.blueIntel.clear()
    this.redIntel.clear()
    this.invulnTimer = 3.0
    this.player.reset(this.world.playerSpawn, this.world.playerYaw)
    this.equip(starterWeapon)
    this.reloadT = 0
    this.scoped = false
    this.triggerDown = false
    this.phase = 'live'
    this.audio.setPaused(false)
    this.audio.playMusic('music/match_theme', 1.5)
    this.audio.roundStart()
    this.audio.announce('voice/match_start')
    this.setBanner('5V5 TEAM DEATHMATCH // TECH OUTPOST', 3.0)
    this.requestLock()
  }

  /** Join an online free-for-all deathmatch that the caller has already connected to. */
  startPvp(net: NetClient, welcome: WelcomeMsg, name: string) {
    this.audio.resume()
    this.leavePvp()
    this.bots.forEach((b) => b.dispose(this.rig.scene))
    this.bots = []
    this.allies.forEach((a) => a.dispose(this.rig.scene))
    this.allies = []
    const bridge: PvpBridge = {
      setHp: (hp) => {
        this.hp = hp
      },
      position: () => this.player.pos,
      damaged: (from) => this.pvpDamaged(from),
      died: (killer) => {
        this.scoped = false
        this.triggerDown = false
        this.setBanner(`Eliminated by ${killer}`, 3)
      },
      respawn: (spawn) => this.pvpRespawn(spawn),
      feed: (text, hs) => this.pushFeed(text, hs),
      matchEnded: () => {
        this.triggerDown = false
        this.scoped = false
        if (document.pointerLockElement === this.canvas) document.exitPointerLock()
      },
      matchStarted: () => this.setBanner('New match. First to 15.', 2.5),
    }
    this.pvp = new PvpController(net, welcome, name, this.rig.scene, this.fx, this.audio, bridge)
    net.onClose = (reason) => {
      this.leavePvp()
      this.events.onPvpClosed?.(reason)
    }
    this.owned = [...WEAPON_ORDER]
    this.refillAmmo(3)
    this.kills = 0
    this.armor = 0
    this.equip('voidcore')
    this.pvpRespawn(welcome.spawn)
    this.phase = 'live'
    this.setBanner(this.pvp.global ? 'Global match. First to 15.' : `Room ${welcome.code}. First to 15.`, 3)
    this.requestLock()
  }

  /** Abandons whatever match is running (bots or online) and returns to the idle arena. */
  leaveMatch() {
    if (this.pvp) {
      this.leavePvp()
      return
    }
    this.bots.forEach((b) => b.dispose(this.rig.scene))
    this.bots = []
    this.allies.forEach((a) => a.dispose(this.rig.scene))
    this.allies = []
    this.phase = 'idle'
    this.hp = 100
    this.scoped = false
    this.triggerDown = false
    this.reloadT = 0
    this.clearGrenades()
    this.audio.stopMusic()
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
  }

  leavePvp() {
    if (!this.pvp) return
    this.pvp.dispose()
    this.pvp = null
    this.phase = 'idle'
    this.hp = 100
    this.scoped = false
    this.triggerDown = false
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
  }

  ready() {
    if (this.phase !== 'buy') return
    this.phase = 'live'
    this.roundClock = 0
    this.audio.roundStart()
    this.setBanner('Eliminate all hostiles', 2.4)
    this.requestLock()
  }

  buy(item: WeaponId | 'armor'): boolean {
    if (this.phase !== 'buy') return false
    if (item === 'armor') {
      if (this.armor >= 100 || this.money < MATCH.armorPrice) return false
      this.money -= MATCH.armorPrice
      this.armor = 100
      this.audio.buy()
      return true
    }
    const def = WEAPONS[item]
    if (this.owned.includes(item) || this.money < def.price) return false
    this.money -= def.price
    this.owned.push(item)
    this.ammo[item] = { mag: def.mag, reserve: def.reserve }
    this.equip(item)
    this.audio.buy()
    return true
  }

  snapshot(): Snapshot {
    const def = WEAPONS[this.weapon]
    return {
      phase: this.phase,
      paused: (this.phase === 'live' || this.phase === 'roundEnd') && !this.isLocked() && !this.pvp?.ended,
      softAim: this.soft && !this.locked,
      lockPulse: this.lockPulse,
      pvp: this.pvp ? this.pvp.snapshot() : null,
      round: Math.min(this.round + 1, MATCH.rounds),
      totalRounds: MATCH.rounds,
      timer: Math.max(0, TDM_DURATION - this.roundClock),
      hp: Math.max(0, Math.round(this.hp)),
      armor: Math.round(this.armor),
      maxArmor: this.maxArmor,
      money: this.money,
      weapon: this.weapon,
      owned: [...this.owned],
      ammo: this.ammo[this.weapon].mag,
      reserve: this.ammo[this.weapon].reserve,
      reloading: this.reloadT > 0,
      botsAlive: this.bots.filter((b) => b.alive).length,
      botsTotal: this.bots.length,
      kills: this.kills,
      deaths: this.deaths,
      headshots: this.headshots,
      blueKills: this.blueKills,
      redKills: this.redKills,
      roundsWon: this.roundsWon,
      respawnTimer: Math.max(0, this.respawnTimer),
      invulnTimer: Math.max(0, this.invulnTimer),
      jetpackCd: Math.max(0, this.player.jetpackCd),
      grenades: this.grenades,
      speedBoostTimer: Math.max(0, this.speedBoostTimer),
      damageBoostTimer: Math.max(0, this.damageBoostTimer),
      radarTimer: Math.max(0, this.radarTimer),
      damageTier: this.damageTier,
      interactPrompt: this.interactPrompt,
      playerX: this.player.pos.x,
      playerZ: this.player.pos.z,
      playerYaw: this.player.yaw,
      aimingEnemy: this.aimingEnemy,
      renderScale: this.rig.renderScale,
      minimap: this.buildMinimap(),
      scoped: this.scoped && def.scoped,
      ads: this.scoped,
      optic: def.optic,
      hitMarker: this.hitMarker,
      headMarker: this.headMarker,
      damageFlash: this.damageFlash,
      damageDir: this.damageDir,
      hurtPulse: this.hurtPulse,
      feed: this.feed.map(({ id, text, hs }) => ({ id, text, hs })),
      banner: this.bannerT > 0 ? this.banner : '',
      fps: this.fps,
      report: this.report,
    }
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    for (const [t, type, fn] of this.listeners) t.removeEventListener(type, fn)
    window.clearTimeout(this.lockTimer)
    this.pvp?.dispose()
    this.audio.stopMusic()
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    this.bots.forEach((b) => b.dispose(this.rig.scene))
    this.allies.forEach((a) => a.dispose(this.rig.scene))
    this.aiDebug?.dispose()
    disposeBotAssets()
    this.viewModels.forEach((v) => v.dispose())
    this.fx.dispose()
    this.clearGrenades()
    this.props.dispose()
    this.world.dispose()
    this.rig.dispose()
  }

  // ---------- rounds ----------

  private setBanner(text: string, secs: number) {
    this.banner = text
    this.bannerT = secs
  }

  private beginRound() {
    this.bots.forEach((b) => b.dispose(this.rig.scene))
    const n = MATCH.botsPerRound[this.round]
    const spawns = [...this.world.botSpawns].sort(() => Math.random() - 0.5)
    this.bots = Array.from({ length: n }, (_, i) => new Bot(this.rig.scene, spawns[i % spawns.length], this.round, i))
    this.registry.clear()
    this.blueIntel.clear()
    this.redIntel.clear()
    this.player.reset(this.world.playerSpawn, this.world.playerYaw)
    this.hp = 100
    this.roundKills = []
    this.roundClock = 0
    this.scoped = false
    this.triggerDown = false
    for (const id of this.owned) {
      const def = WEAPONS[id]
      this.ammo[id] = { mag: def.mag, reserve: def.reserve }
    }
    this.reloadT = 0
    this.phase = 'buy'
    this.setBanner(`Round ${this.round + 1} of ${MATCH.rounds}`, 3)
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
  }

  private endRound(won: boolean) {
    if (this.phase !== 'live') return
    this.phase = 'roundEnd'
    this.endTimer = 3.4
    this.scoped = false
    const bonus = won ? MATCH.winBonus : MATCH.lossBonus
    this.money += bonus
    if (won) this.roundsWon += 1
    else if (this.hp <= 0) {
      this.owned = ['frostbite']
      this.armor = 0
      this.equip('frostbite')
    }
    this.reports.push({ won, durMs: Math.round(this.roundClock * 1000), bots: this.bots.length, kills: this.roundKills })
    this.setBanner(won ? `Round won  +$${bonus}` : `Round lost  +$${bonus}`, 3.2)
  }

  private endMatch() {
    this.phase = 'matchEnd'
    const won = this.blueKills >= this.redKills
    this.reports = [{ won, durMs: Math.round(this.roundClock * 1000), bots: this.bots.length, kills: this.roundKills }]
    this.report = {
      rounds: this.reports,
      durationMs: Math.round(performance.now() - this.matchStart),
      blueKills: this.blueKills,
      redKills: this.redKills,
      deaths: this.deaths,
    }
    this.audio.matchResult(won)
    if (won && this.deaths === 0) {
      this.audio.announce('voice/flawless')
    } else {
      this.audio.announce(won ? 'voice/victory' : 'voice/defeat')
    }
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    this.events.onMatchEnd(this.report)
  }

  // ---------- weapons ----------

  /** Updates the first-person armored hands palette to match the selected hero. */
  setPlayerHero(_modelPath: string, heroId: string) {
    this.playerHeroId = heroId
    this.viewModels.forEach((vm) => vm.setHeroPalette(heroId))
  }

  /** Awaits map readiness and compiles all WebGL shaders + 2 warm-up frames before match start. */
  async warmup(): Promise<void> {
    await this.world.ready
    await this.rig.warmup()
  }

  /** Applies the weapon skin the player owns and has equipped (or null for the stock finish). */
  setWeaponSkin(skin: (SkinLook & { weapon?: WeaponId | 'all' }) | null) {
    this.skin = skin
    this.viewModels.forEach((vm, id) => applySkin(vm, this.skinFor(id)))
  }

  private skinFor(id: WeaponId): SkinLook | null {
    const s = this.skin
    return s && (!s.weapon || s.weapon === 'all' || s.weapon === id) ? s : null
  }

  private equip(id: WeaponId) {
    const prev = this.viewModels.get(this.weapon)
    if (prev) this.rig.vmCamera.remove(prev.group)
    this.fx.flash.removeFromParent()
    this.weapon = id
    let vm = this.viewModels.get(id)
    if (!vm) {
      vm = buildViewModel(id, this.playerHeroId)
      this.viewModels.set(id, vm)
      applySkin(vm, this.skinFor(id))
    }
    vm.muzzle.add(this.fx.flash)
    this.rig.vmCamera.add(vm.group)
    this.reloadT = 0
    this.drawT = 1
    this.scoped = false
  }

  /** Mouse wheel: step through owned weapons in slot order, wrapping around. */
  private cycleWeapon(dir: 1 | -1) {
    const owned = WEAPON_ORDER.filter((id) => this.owned.includes(id))
    if (owned.length < 2) return
    const i = owned.indexOf(this.weapon)
    this.equip(owned[(i + dir + owned.length) % owned.length])
  }

  private startReload() {
    const def = WEAPONS[this.weapon]
    const a = this.ammo[this.weapon]
    if (this.reloadT > 0 || a.mag >= def.mag || a.reserve <= 0 || this.phase !== 'live') return
    this.reloadT = def.reloadSec
    this.reloadTotal = def.reloadSec
    this.scoped = false
    this.audio.reload()
  }

  private tryFire() {
    const def = WEAPONS[this.weapon]
    const a = this.ammo[this.weapon]
    if (this.fireCd > 0 || this.reloadT > 0 || this.drawT > 0.5) return
    if (a.mag <= 0) {
      this.audio.empty()
      this.triggerPulled = false
      this.startReload()
      return
    }
    a.mag -= 1
    this.fireCd = 60 / def.rpm
    this.audio.shot(this.weapon)
    this.fx.muzzleFlash(this.weapon === 'prismarc' || this.weapon === 'voidcore' ? 1.5 : 1.1, !this.scoped, def.ammoColor)
    const adsK = this.scoped ? (def.scoped ? 0.2 : 0.55) : 1
    this.player.kick(def.recoil * (0.8 + Math.random() * 0.5) * (this.scoped ? 0.75 : 1))
    this.vmKick = 1
    this.smokeT = 0.7
    this.bloom = Math.min(0.05, this.bloom + def.spread * 0.8 + 0.004)

    const cam = this.rig.camera
    cam.updateMatrixWorld()
    const origin = this.player.eye()
    const dir = cam.getWorldDirection(this.tmpDir).clone()
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1)
    const scoped = this.scoped && def.scoped
    // Center-screen raycast convergence: dead-center when ADS/Scoped, light spread only in hip-fire
    let spread = this.scoped ? (scoped ? 0 : def.spread * 0.12) : def.spread + this.bloom
    spread += this.player.onGround
      ? (this.player.speed / 5.4) * def.moveSpread * (this.scoped ? 0.15 : 1)
      : def.moveSpread * (this.scoped ? 0.35 : 1.6)
    if (def.scoped && !scoped) spread += 0.045
    const ang = Math.random() * Math.PI * 2
    const mag = Math.sqrt(Math.random()) * spread
    dir.addScaledVector(right, Math.cos(ang) * mag).addScaledVector(up, Math.sin(ang) * mag).normalize()

    const worldT = raycastWorld(this.world.colliders, origin, dir, 140, this.tmpN, this.world.hitMeshes)
    let bestT = worldT
    let bestBot: Bot | null = null
    let headHit = false
    for (const b of this.bots) {
      const h = b.hitTest(origin, dir, bestT)
      if (h && h.t < bestT) {
        bestT = h.t
        bestBot = b
        headHit = h.head
      }
    }
    let remoteHit: { id: string; head: boolean } | null = null
    if (this.pvp) {
      const h = this.pvp.remotes.hitTest(origin, dir, bestT)
      if (h && h.t < bestT) {
        bestT = h.t
        bestBot = null
        headHit = h.head
        remoteHit = { id: h.id, head: h.head }
      }
    }
    const hit = origin.clone().addScaledVector(dir, bestT)
    // Compute world-space muzzle origin from camera right/down/forward so tracers line up with the separate VM pass
    const muzzle = origin
      .clone()
      .addScaledVector(dir, 0.58)
      .addScaledVector(right, this.scoped ? 0.0 : 0.22)
      .addScaledVector(up, this.scoped ? -0.06 : -0.18)
    const beamThickness =
      def.special === 'gravity-pull' ? 3.2 : def.special === 'solar-bolt' ? 2.4 : def.special === 'plasma-whip' ? 2.2 : def.special === 'sonic-knockback' ? 2.8 : 1.3
    this.fx.tracer(scoped ? origin.clone().addScaledVector(dir, 1) : muzzle, hit, def.ammoColor, beamThickness)
    const vm = this.viewModels.get(this.weapon)
    if (vm && !scoped) {
      const ep = new THREE.Vector3()
      vm.ejection.getWorldPosition(ep)
      const shellVel = right.clone().multiplyScalar(2.2 + Math.random() * 1.3).addScaledVector(up, 1.5 + Math.random()).addScaledVector(dir, -0.5)
      shellVel.x += this.player.vel.x
      shellVel.z += this.player.vel.z
      this.fx.ejectShell(ep, shellVel)
      if (!this.scoped) {
        this.fx.gunSmoke(muzzle.clone().addScaledVector(dir, 0.5), dir)
        this.fx.soundWave(muzzle.clone().addScaledVector(dir, 1.2), dir, WAVE_SIZE[this.weapon] * 0.65, def.ammoColor)
      }
    }

    // Elemental impact VFX & special weapon mechanics
    if (def.special === 'gravity-pull') {
      this.fx.soundWave(hit, this.tmpN.lengthSq() > 0.1 ? this.tmpN : dir.clone().negate(), 1.6, def.ammoColor)
      this.fx.burst(hit, dir.clone().negate(), def.glowColor, 20, 5.5)
      // Pull nearby alive bots slightly toward the singularity implosion point
      for (const b of this.bots) {
        if (!b.alive) continue
        const toCenter = hit.clone().sub(b.pos)
        toCenter.y = 0
        const d = toCenter.length()
        if (d > 0.4 && d < 7.5) {
          b.pos.addScaledVector(toCenter.normalize(), Math.min(1.6, (7.5 - d) * 0.25))
        }
      }
    } else if (def.special === 'sonic-knockback') {
      this.fx.soundWave(hit, dir.clone().negate(), 1.9, def.ammoColor)
      if (bestBot && bestBot.alive) {
        const push = dir.clone().setY(0).normalize()
        bestBot.pos.addScaledVector(push, 1.45)
      }
    } else if (def.special === 'cryo') {
      this.fx.burst(hit, dir.clone().negate(), def.ammoColor, 10, 3.8)
    } else if (def.special === 'plasma-whip') {
      this.fx.burst(hit, dir.clone().negate(), def.ammoColor, 14, 5.2)
    } else if (def.special === 'solar-bolt') {
      this.fx.burst(hit, dir.clone().negate(), def.ammoColor, 22, 6.2)
      this.fx.soundWave(hit, dir.clone().negate(), 1.25, def.glowColor)
    }

    this.pvp?.sendShot(this.weapon, scoped ? origin : muzzle, hit)
    if (remoteHit) {
      this.bodyHit(hit, dir, remoteHit.head)
      this.hitMarker = 0.22
      this.headMarker = remoteHit.head
      this.audio.hit(remoteHit.head)
      haptic(remoteHit.head ? [15, 20, 20] : 14)
      this.pvp?.sendHit(remoteHit.id, remoteHit.head, this.weapon)
    } else if (bestBot) {
      const boostMul = (1 + this.damageTier * 0.15) * (this.damageBoostTimer > 0 ? 1.35 : 1)
      const dmg = def.damage * (headHit ? def.headMul : 1) * boostMul
      this.bodyHit(hit, dir, headHit)
      this.fx.damageNumber(hit, dmg, headHit)
      this.hitMarker = 0.22
      this.headMarker = headHit
      this.audio.hit(headHit)
      if (bestBot.damage(dmg, dir, this.roundClock)) {
        this.headMarker = true
        this.onKill(bestBot, headHit)
      }
    } else {
      this.fx.impact(hit, this.tmpN, undefined, def.ammoColor)
      if (bestT < 139) this.fx.decal(hit, this.tmpN.clone())
    }
    for (const b of this.bots) {
      if (b.alive) b.hear(this.player.pos, 35)
    }
    for (const a of this.allies) {
      if (a.alive) a.hear(this.player.pos, 35)
    }
    if (a.mag === 0 && a.reserve > 0) setTimeout(() => this.startReload(), 160)
  }

  private checkLeadChange() {
    const nextLead: 'blue' | 'red' | 'tie' =
      this.blueKills > this.redKills ? 'blue' : this.redKills > this.blueKills ? 'red' : 'tie'
    if (nextLead !== 'tie' && nextLead !== this.leadSide) {
      const prev = this.leadSide
      this.leadSide = nextLead
      if (prev !== 'tie' || this.blueKills + this.redKills > 1) {
        if (this.roundClock - this.lastLeadAnnounceAt >= 20) {
          this.lastLeadAnnounceAt = this.roundClock
          this.audio.announce(nextLead === 'blue' ? 'voice/lead_taken' : 'voice/lead_lost')
        }
      }
    } else if (nextLead === 'tie') {
      this.leadSide = 'tie'
    }
  }

  private onKill(bot: Bot, hs: boolean) {
    this.kills += 1
    this.blueKills += 1
    if (hs) this.headshots += 1
    // 4-second killstreak window
    this.killStreak = this.roundClock - this.lastKillAt <= 4.0 ? this.killStreak + 1 : 1
    this.lastKillAt = this.roundClock
    this.money += MATCH.killReward
    this.audio.killConfirm(hs, Math.min(5, this.killStreak))
    haptic([20, 28, 36])

    const idx = this.bots.indexOf(bot)
    if (idx >= 0) this.aceVictimIds.add(idx)

    // Announcer voice priority triggers
    if (!this.firstBloodDone) {
      this.firstBloodDone = true
      this.audio.announce('voice/first_blood')
    }
    if (this.aceVictimIds.size >= this.bots.length && this.bots.every((b) => !b.alive)) {
      this.audio.announce('voice/ace')
      this.aceVictimIds.clear()
    } else if (this.killStreak === 2) {
      this.audio.announce('voice/double_kill')
    } else if (this.killStreak === 3) {
      this.audio.announce('voice/triple_kill')
    } else if (this.killStreak === 4) {
      this.audio.announce('voice/quadra_kill')
    } else if (this.killStreak === 5) {
      this.audio.announce('voice/penta_kill')
    } else if (this.killStreak >= 6) {
      this.audio.announce('voice/multikill')
    }
    this.checkLeadChange()

    this.roundKills.push({ t: Math.round(this.roundClock * 1000), hs })
    this.props.spawnDeathBox(bot.pos)
    this.botRespawnTimers.set(bot, 3.0)
    this.feed.push({ id: this.feedId++, text: `BLUE eliminated ${bot.callsign || `RED-${idx + 1}`}`, hs, ttl: 4 })
    if (this.feed.length > 4) this.feed.shift()
  }

  private clearGrenades() {
    for (const g of this.activeGrenades) this.rig.scene.remove(g.mesh)
    this.activeGrenades = []
  }

  /** Throws a Gravity Grenade (G / Q) using the real Meshy ammo-grenade GLB with parabolic arc + splash damage. */
  private throwGrenade() {
    if (this.hp <= 0 || this.grenades <= 0) return
    this.grenades -= 1
    const cam = this.rig.camera
    cam.updateMatrixWorld()
    const origin = this.player.eye()
    const dir = cam.getWorldDirection(this.tmpDir).clone()
    const mesh = this.props.createGrenadeMesh()
    const startPos = origin.clone().addScaledVector(dir, 0.7)
    mesh.position.copy(startPos)
    this.rig.scene.add(mesh)
    const vel = dir.multiplyScalar(19.5)
    vel.y += 4.2
    this.activeGrenades.push({
      mesh,
      pos: startPos,
      vel,
      fuse: 1.75,
      team: 'blue',
      ownerId: 'player',
      ownerCallsign: 'YOU',
    })
    this.audio.grenadeThrow()
  }

  /** Spawns a tactical grenade thrown by a bot toward `targetPos` (friendly fire OFF). */
  private throwBotGrenade(bot: Bot, from: THREE.Vector3, targetPos: THREE.Vector3) {
    const mesh = this.props.createGrenadeMesh()
    const to = targetPos.clone().sub(from)
    const horiz = Math.hypot(to.x, to.z) || 1
    const flightT = THREE.MathUtils.clamp(horiz / 17.5, 0.55, 1.45)
    const vel = new THREE.Vector3(
      to.x / flightT,
      (to.y + 0.5 * 18 * flightT * flightT) / flightT,
      to.z / flightT,
    )
    const startPos = from.clone().addScaledVector(to.normalize(), 0.6)
    mesh.position.copy(startPos)
    this.rig.scene.add(mesh)
    this.activeGrenades.push({
      mesh,
      pos: startPos,
      vel,
      fuse: Math.max(1.1, flightT + 0.35),
      team: bot.team,
      ownerId: bot.id,
      ownerCallsign: bot.callsign,
    })
    this.audio.grenadeThrow()
  }

  private updateGrenades(dt: number) {
    for (let i = this.activeGrenades.length - 1; i >= 0; i--) {
      const g = this.activeGrenades[i]
      g.fuse -= dt
      g.vel.y -= 18 * dt
      const stepDist = g.vel.length() * dt
      if (stepDist > 0.001) {
        const dir = this.tmpDir.copy(g.vel).normalize()
        const hitT = raycastWorld(this.world.colliders, g.pos, dir, stepDist + 0.16, this.tmpN, this.world.hitMeshes)
        if (hitT <= stepDist + 0.14) {
          g.pos.addScaledVector(dir, Math.max(0, hitT - 0.14))
          const vn = g.vel.dot(this.tmpN)
          if (vn < -1.2) this.audio.grenadeBounce(Math.min(1, Math.abs(vn) / 10), g.pos)
          if (vn < 0) g.vel.addScaledVector(this.tmpN, -1.55 * vn)
          g.vel.multiplyScalar(0.55)
        } else {
          g.pos.addScaledVector(g.vel, dt)
        }
      }
      if (g.pos.y < 0.18) {
        g.pos.y = 0.18
        if (g.vel.y < -1.4) this.audio.grenadeBounce(Math.min(1, Math.abs(g.vel.y) / 10), g.pos)
        if (g.vel.y < 0) g.vel.y = -g.vel.y * 0.42
        g.vel.x *= 0.72
        g.vel.z *= 0.72
      }
      g.mesh.position.copy(g.pos)
      g.mesh.rotation.x += dt * 7
      g.mesh.rotation.z += dt * 5

      if (g.fuse <= 0) {
        // Detonate: shockwave + burst VFX + screen shake + splash damage (enemies only, never teammates)
        const distToPlayer = g.pos.distanceTo(this.player.pos)
        this.audio.explosion(distToPlayer, g.pos)
        this.fx.soundWave(g.pos.clone(), new THREE.Vector3(0, 1, 0), 5.8, '#FF4655')
        this.fx.soundWave(g.pos.clone().setY(g.pos.y + 0.4), new THREE.Vector3(0, 1, 0), 3.6, '#a855f7')
        this.fx.burst(g.pos, new THREE.Vector3(0, 1, 0), '#FF4655', 34, 8.5)
        this.fx.burst(g.pos, new THREE.Vector3(0, 1, 0), '#a855f7', 22, 6.2)
        if (distToPlayer < 16) {
          const shake = Math.max(0.012, (1 - distToPlayer / 16) * 0.055)
          this.player.shake((Math.random() - 0.5) * shake, shake, (Math.random() - 0.5) * shake)
        }
        const radius = 6.8
        // Notify all bots of explosion sound within 45m
        for (const b of this.bots) if (b.alive) b.hear(g.pos, 45)
        for (const a of this.allies) if (a.alive) a.hear(g.pos, 45)

        // Friendly fire OFF: damage ONLY living opposite-team entities in EntityRegistry
        for (const target of this.registry.livingEnemiesOf(g.team)) {
          if (!this.registry.canDamage(g.team, target, this.roundClock)) continue
          const d = target.position.distanceTo(g.pos)
          if (d >= radius) continue
          const dmg = Math.round(115 * (1 - (d / radius) * 0.75))
          const push = target.position.clone().sub(g.pos).setY(0).normalize()
          if (!target.isBot) {
            this.hurt(dmg, g.pos, g.ownerCallsign)
          } else if (target.bot) {
            if (g.ownerId === 'player') {
              this.fx.damageNumber(target.position.clone().setY(target.position.y + 1.55), dmg, true)
              this.hitMarker = 0.28
              this.headMarker = true
              this.audio.hit(true)
            }
            if (target.bot.damage(dmg, push, this.roundClock)) {
              if (g.ownerId === 'player') this.onKill(target.bot, false)
              else this.onBotElimination(g.team, g.ownerCallsign, target.bot, false)
            }
          }
        }
        this.rig.scene.remove(g.mesh)
        this.activeGrenades.splice(i, 1)
      }
    }
  }

  // ---------- frame ----------

  /** Stop simulating and drawing while something else covers the screen. */
  suspend(on: boolean) {
    this.suspended = on
    this.last = performance.now()
  }

  private loop = (now: number) => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.loop)
    if (this.suspended || this.tabHidden) {
      this.last = now
      return
    }
    const cap = this.mobileMode ? 60 : this.sens.fpsCap
    if (cap > 0 && now - this.last < 1000 / cap - 1.5) return
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.frames += 1
    this.fpsClock += dt
    if (this.fpsClock >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsClock)
      this.frames = 0
      this.fpsClock = 0
    }
    if (this.autoDemoMode && this.phase === 'live') {
      for (let s = 0; s < 4; s++) this.step(dt, now / 1000)
      const a = (now / 1000) * 0.14
      this.rig.camera.position.set(Math.sin(a) * 32, 18, Math.cos(a) * 32)
      this.rig.camera.lookAt(0, 1.5, 0)
    } else {
      this.step(dt, now / 1000)
    }
    this.rig.render(now / 1000)
  }

  private step(dt: number, time: number) {
    const cam = this.rig.camera
    if (this.phase === 'idle' || this.phase === 'matchEnd') {
      const a = time * 0.12
      cam.position.set(Math.sin(a) * 24, 8.5 + Math.sin(a * 1.7) * 1.2, Math.cos(a) * 24)
      cam.lookAt(0, 2.2, -2)
      this.rig.setFov(62)
      this.viewModels.get(this.weapon)?.group.position.set(0, -5, 0)
      this.emitAmbient(dt)
      this.rig.setBlur(0, 0)
      this.fx.update(dt)
      return
    }

    const active = (this.phase === 'live' || this.phase === 'roundEnd') && this.isLocked()
    const isPausedNow = (this.phase === 'live' || this.phase === 'roundEnd') && !this.isLocked() && !this.pvp?.ended
    if (isPausedNow !== this.lastPausedAudio) {
      this.lastPausedAudio = isPausedNow
      this.audio.setPaused(isPausedNow)
    }
    if (active && this.soft && !this.locked) this.softLook(dt)
    // Sync 3D HRTF Web Audio listener to FPS camera
    cam.updateMatrixWorld()
    this.audio.updateListener(cam.position, cam.getWorldDirection(this.tmpDir), cam.up)
    const alive = this.hp > 0
    const speedMul = this.speedBoostTimer > 0 ? 1.38 : 1
    const frame = this.player.update(
      dt,
      this.world.colliders,
      active && alive && this.phase !== 'buy',
      this.world.walkableMeshes,
      this.world.jumpPads,
      speedMul,
    )
    if (frame.step && active) this.audio.step(this.player.speed)
    if (frame.jumped && active) this.audio.jump()
    if (frame.landed > 1.8 && active) this.audio.land(frame.landed)
    if (frame.launched && active) {
      this.fx.soundWave(this.player.pos.clone().setY(this.player.pos.y + 0.2), new THREE.Vector3(0, 1, 0), 2.4, '#38e8ff')
      this.audio.jumpPad()
    } else if (frame.jetpackFired && active) {
      this.fx.soundWave(this.player.pos.clone().setY(this.player.pos.y + 0.2), new THREE.Vector3(0, 1, 0), 1.9, '#38bdf8')
      this.audio.jetpack()
    }
    if (active) this.footDust(dt, frame.skid, frame.landed)

    if (this.bannerT > 0) this.bannerT -= dt
    this.hitMarker = Math.max(0, this.hitMarker - dt)
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.8)
    this.rig.setDamage(this.damageFlash * (this.hp < 35 ? 1 : 0.6))
    this.feed.forEach((f) => (f.ttl -= dt))
    this.feed = this.feed.filter((f) => f.ttl > 0)

    const def = WEAPONS[this.weapon]
    const speedKick = Math.min(1, this.player.speed / 5.4) * 2.2
    const boostKick = this.player.boostFovTimer > 0 ? 8 : 0
    const baseFov = Math.max(75, Math.min(110, this.sens.fov))
    const targetFov = this.scoped ? def.adsFov : baseFov + speedKick + boostKick
    this.rig.setFov(cam.fov + (targetFov - cam.fov) * Math.min(1, dt * 14))
    const moving = this.scoped ? 0 : Math.min(1, this.player.speed / 5.4)
    this.rig.setBlur(moving * 0.014, this.vmKick)
    this.emitAmbient(dt)

    if (active) {
      this.fireCd = Math.max(0, this.fireCd - dt)
      this.bloom = Math.max(0, this.bloom - dt * 0.05)
      if (this.reloadT > 0) {
        this.reloadT -= dt
        if (this.reloadT <= 0) {
          const a = this.ammo[this.weapon]
          const take = Math.min(def.mag - a.mag, a.reserve)
          a.mag += take
          a.reserve -= take
        }
      }
      if (alive && this.phase === 'live' && !this.pvp?.ended && (this.triggerPulled || (this.triggerDown && def.auto))) {
        this.tryFire()
        this.triggerPulled = false
      }
      if (this.pvp) {
        this.stepPvp(dt)
      } else if (this.phase === 'live') {
        this.roundClock += dt
        if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt)
        if (this.speedBoostTimer > 0) this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt)
        if (this.damageBoostTimer > 0) this.damageBoostTimer = Math.max(0, this.damageBoostTimer - dt)
        if (this.radarTimer > 0) this.radarTimer = Math.max(0, this.radarTimer - dt)

        // Player 3-second TDM auto-respawn in Spawn_Blue with 2s invulnerability shield
        if (this.hp <= 0) {
          this.respawnTimer -= dt
          if (this.respawnTimer <= 0) {
            this.respawnTimer = 0
            this.player.reset(this.world.playerSpawn, this.world.playerYaw)
            this.hp = 100
            this.armor = Math.min(this.maxArmor, Math.max(this.armor, 50))
            this.invulnTimer = 2.0
            this.grenades = 2
            this.refillAmmo(2)
            this.reloadT = 0
            this.scoped = false
            this.audio.respawn()
            this.setBanner('RESPAWNED // 2S SPAWN SHIELD ACTIVE', 2.0)
          }
        }

        // Tick all 4 categories of Meshy TDM props
        const interact = this.interactQueued
        this.interactQueued = false
        const pRes = this.props.update(dt, time, this.player.pos, this.hp > 0, interact)
        this.interactPrompt = pRes.interactPrompt
        if (pRes.damageBoostSec > 0) {
          this.damageBoostTimer = Math.max(this.damageBoostTimer, pRes.damageBoostSec)
          this.audio.pickupCrate()
        }
        if (pRes.healHp > 0 && pRes.addShield > 0) {
          this.hp = Math.min(100, this.hp + pRes.healHp)
          this.armor = Math.min(this.maxArmor + 50, this.armor + pRes.addShield)
          this.audio.pickupMedkit()
        } else if (pRes.healHp > 0) {
          this.hp = Math.min(100, this.hp + pRes.healHp)
          this.audio.pickupMedkit()
        } else if (pRes.addShield > 0) {
          this.armor = Math.min(this.maxArmor + 50, this.armor + pRes.addShield)
          this.grenades = Math.min(2, this.grenades + 1)
          if (pRes.speedBoostSec > 0) this.audio.pickupCrate()
          else this.audio.pickupShield()
        }
        if (pRes.refillAmmo) {
          this.refillAmmo(2)
          this.grenades = 2
          this.audio.pickupAmmo()
        }
        if (pRes.speedBoostSec > 0) this.speedBoostTimer = Math.max(this.speedBoostTimer, pRes.speedBoostSec)
        if (pRes.radarScanSec > 0) {
          this.radarTimer = Math.max(this.radarTimer, pRes.radarScanSec)
          this.audio.roundStart()
        }
        if (pRes.banner) {
          if (pRes.banner.includes('SUPPLY POD INBOUND')) this.audio.supplyPodIncoming()
          this.setBanner(pRes.banner, 2.4)
        }
        if (interact && pRes.upgradeKioskNear && this.hp > 0) {
          if (this.money >= 500) {
            this.money -= 500
            this.damageTier += 1
            this.maxArmor += 25
            this.armor = Math.min(this.maxArmor, this.armor + 25)
            this.audio.buy()
            this.setBanner(`UPGRADE TIER ${this.damageTier} // +15% DMG & +25 MAX SHIELD`, 2.4)
          } else {
            this.setBanner('NEED $500 KILL POINTS FOR UPGRADE', 1.8)
          }
        }

        // Tick 3-second auto-respawn for eliminated Red & Blue bots inside their team spawn bays
        for (const [bot, t] of Array.from(this.botRespawnTimers.entries())) {
          const next = t - dt
          if (next <= 0) {
            this.botRespawnTimers.delete(bot)
            this.registry.remove(bot.id)
            const redIdx = this.bots.indexOf(bot)
            if (redIdx >= 0) {
              bot.dispose(this.rig.scene)
              const redSpawns = this.world.redSpawns.length ? this.world.redSpawns : this.world.botSpawns
              const sp = redSpawns[redIdx % redSpawns.length]
              this.bots[redIdx] = new Bot(this.rig.scene, sp, 1, redIdx, 'red', bot.callsign, {
                spawnTime: this.roundClock,
              })
            } else {
              const allyIdx = this.allies.indexOf(bot)
              if (allyIdx >= 0) {
                bot.dispose(this.rig.scene)
                const blueSpawns = this.world.blueSpawns.length > 1 ? this.world.blueSpawns.slice(1) : [this.world.playerSpawn]
                const sp = blueSpawns[allyIdx % blueSpawns.length]
                this.allies[allyIdx] = new Bot(this.rig.scene, sp, 1, allyIdx + 1, 'blue', bot.callsign, {
                  spawnTime: this.roundClock,
                })
              }
            }
          } else {
            this.botRespawnTimers.set(bot, next)
          }
        }

        this.updateGrenades(dt)
        this.updateBots(dt)
        // Update floating enemy health bars (LOS-only) & Cyan ally chevrons
        const pEye = this.player.eye(this.tmpV)
        for (const b of this.bots) b.updateTeamIndicators(dt, pEye, this.world.colliders)
        for (const a of this.allies) a.updateTeamIndicators(dt, pEye, this.world.colliders)
        this.aimCheckT -= dt
        if (this.aimCheckT <= 0) {
          this.aimCheckT = 0.05
          this.aimingEnemy = this.checkAimingEnemy()
        }
        if (this.mobileMode && this.sens.autoFire && this.aimingEnemy && this.hp > 0 && active && this.fireCd <= 0 && this.reloadT <= 0) {
          this.tryFire()
        }
        // One-way Shield Generator barrier protecting Spawn_Blue from Red bot entry
        for (const b of this.bots) {
          if (b.alive && b.pos.x < -28.2) b.pos.x = -28.2
        }

        const secLeft = Math.ceil(TDM_DURATION - this.roundClock)
        if (!this.final30sTriggered && secLeft <= 30 && secLeft > 0) {
          this.final30sTriggered = true
          this.audio.playMusic('music/match_final_30s', 1.5)
          this.audio.announce('voice/thirty_seconds')
        }
        if (secLeft > 0 && secLeft <= 10 && secLeft < this.lastWarnSec) {
          this.lastWarnSec = secLeft
          this.audio.warningTick(secLeft)
        }
        if (this.roundClock >= TDM_DURATION) this.endMatch()
      } else if (this.phase === 'roundEnd') {
        this.updateGrenades(dt)
        this.updateBots(dt)
        this.endTimer -= dt
        if (this.endTimer <= 0) {
          this.round += 1
          if (this.round >= MATCH.rounds) this.endMatch()
          else this.beginRound()
        }
      }
    }
    this.fx.viewer = cam.position
    this.fx.update(dt)
    this.animateViewModel(dt)
  }

  /** Turn rate follows the cursor's offset from the screen center. */
  private softLook(dt: number) {
    const dz = (v: number) => (Math.abs(v) < 0.9 ? 0 : (v - Math.sign(v) * 0.9) / 0.1)
    this.player.look(dz(this.aimX) * 1100 * dt, dz(this.aimY) * 500 * dt, this.lookSens())
  }

  private syncEntityRegistry() {
    this.registry.upsert({
      id: 'player',
      callsign: 'YOU',
      team: 'blue',
      isBot: false,
      alive: this.hp > 0 && this.phase === 'live',
      health: this.hp,
      maxHealth: 100,
      armor: this.armor,
      invulnUntil: this.invulnTimer > 0 ? this.roundClock + this.invulnTimer : 0,
      position: this.player.pos.clone(),
      eyePosition: this.player.eye(new THREE.Vector3()),
      velocity: this.player.vel.clone(),
    })
    for (const b of this.bots) b.syncToRegistry(this.registry)
    for (const a of this.allies) a.syncToRegistry(this.registry)
  }

  private onBotElimination(killerTeam: TeamId, killerCallsign: string, victim: Bot, hs: boolean) {
    if (killerTeam === 'blue') this.blueKills += 1
    else this.redKills += 1
    if (!this.firstBloodDone) {
      this.firstBloodDone = true
      this.audio.announce('voice/first_blood')
    }
    this.checkLeadChange()
    this.props.spawnDeathBox(victim.pos)
    this.botRespawnTimers.set(victim, 3.0)
    this.pushFeed(`${killerCallsign} eliminated ${victim.callsign}`, hs)
  }

  private updateBots(dt: number) {
    this.syncEntityRegistry()
    const pickups = this.props.getPickupSpots()
    const activeBombs = this.activeGrenades.map((g) => ({ pos: g.pos, team: g.team, fuse: g.fuse }))
    const ctx: BotContext = {
      registry: this.registry,
      blueIntel: this.blueIntel,
      redIntel: this.redIntel,
      colliders: this.world.colliders,
      walkableMeshes: this.world.walkableMeshes,
      jumpPads: this.world.jumpPads,
      nav: this.nav,
      pickups,
      activeBombs,
      rayBudget: { remaining: 20 },
      difficulty: this.sens.botDifficulty,
      time: this.roundClock,
      onShot: (bot, target, hit, hs, dmg, from, to) => {
        this.fx.tracer(from, to, bot.team === 'blue' ? '#38bdf8' : '#ffb070')
        this.audio.botShot(bot.pos)
        this.fx.botFlash(from)
        this.fx.soundWave(from, to.clone().sub(from).normalize(), 0.6)
        // Alert nearby bots within 35m of gunshot
        for (const o of this.bots) if (o !== bot && o.alive) o.hear(bot.pos, 35)
        for (const o of this.allies) if (o !== bot && o.alive) o.hear(bot.pos, 35)

        if (!hit || !target) return
        if (!this.registry.canDamage(bot.team, target, this.roundClock)) return
        const shotDir = to.clone().sub(from).normalize()
        if (!target.isBot) {
          this.hurt(dmg, bot.pos, bot.callsign)
        } else if (target.bot) {
          this.bodyHit(to, shotDir, hs)
          if (target.bot.damage(dmg, shotDir, this.roundClock)) {
            this.onBotElimination(bot.team, bot.callsign, target.bot, hs)
          }
        }
      },
      onThrowBomb: (bot, from, targetPos) => {
        this.throwBotGrenade(bot, from, targetPos)
      },
    }

    const allBots = [...this.bots, ...this.allies]
    for (const b of allBots) {
      b.update(dt, ctx)
      if (b.alive) {
        const picked = this.props.tryBotPickup(b.pos)
        if (picked && (picked.healHp > 0 || picked.addShield > 0)) {
          b.heal(picked.healHp, picked.addShield)
        }
      } else if (b.consumeLanded()) {
        this.fx.dust(b.pos.clone().setY(0.05), 8, 1.2)
      }
    }

    if (this.aiDebug) {
      this.aiDebug.update(
        allBots.map((b) => b.getDebugInfo(this.registry)),
        this.roundClock,
      )
    }
  }

  private hurt(dmg: number, fromPos: THREE.Vector3, attackerCallsign = 'RED') {
    if (this.hp <= 0 || this.invulnTimer > 0) return
    const prevArmor = this.armor
    const absorbed = this.armor > 0 ? Math.min(this.armor, dmg * 0.5) : 0
    this.armor = Math.max(0, this.armor - absorbed)
    const shieldBroke = prevArmor > 0 && this.armor <= 0
    this.hp -= dmg - absorbed
    haptic(28)
    this.takeHit(fromPos, Math.max(0, this.hp), dmg, shieldBroke)
    if (this.hp <= 0 && !this.pvp && this.phase === 'live') {
      this.hp = 0
      this.killStreak = 0
      this.aceVictimIds.clear()
      this.redKills += 1
      this.deaths += 1
      if (!this.firstBloodDone) {
        this.firstBloodDone = true
        this.audio.announce('voice/first_blood')
      }
      this.checkLeadChange()
      this.respawnTimer = 3.0
      this.scoped = false
      this.triggerDown = false
      this.audio.death()
      this.pushFeed(`${attackerCallsign} eliminated YOU`, false)
      this.setBanner('ELIMINATED // RESPAWNING IN 3S', 3.0)
    }
  }

  private checkAimingEnemy(): boolean {
    if (this.hp <= 0 || this.phase !== 'live' || this.bots.length === 0) return false
    const cam = this.rig.camera
    cam.updateMatrixWorld()
    const origin = this.player.eye()
    const dir = cam.getWorldDirection(this.tmpDir).clone()
    const worldT = raycastWorld(this.world.colliders, origin, dir, 90, this.tmpN)
    for (const b of this.bots) {
      if (!b.alive) continue
      const h = b.hitTest(origin, dir, worldT)
      if (h && h.t < worldT) return true
    }
    return false
  }

  private buildMinimap(): MinimapEntity[] {
    const out: MinimapEntity[] = this.props.minimapEntities()
    for (const a of this.allies) {
      if (a.alive) out.push({ x: a.pos.x, z: a.pos.z, kind: 'ally' })
    }
    const teamSpotted = new Set(this.blueIntel.recent(this.roundClock, 3.5).map((r) => r.entityId))
    for (const b of this.bots) {
      if (!b.alive) continue
      // Show Red dot when spotted by player OR any Blue teammate, firing, or during Recon Radar Scan
      if (this.radarTimer > 0 || b.visibleToPlayer || b.recentlyFired() || teamSpotted.has(b.id)) {
        out.push({ x: b.pos.x, z: b.pos.z, kind: 'enemy' })
      }
    }
    return out
  }

  /** First-person hit feedback: direction arc, camera jolt away from the shooter, impact & shield-break sound. */
  private takeHit(from: THREE.Vector3 | null, hpAfter: number, dmg: number, shieldBroke = false) {
    this.damageFlash = 1
    this.hurtPulse += 1
    this.audio.hurt(hpAfter, shieldBroke)
    if (!from) return
    const dx = from.x - this.player.pos.x
    const dz = from.z - this.player.pos.z
    const fx = -Math.sin(this.player.yaw)
    const fz = -Math.cos(this.player.yaw)
    const a = Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz)
    this.damageDir = a
    // jolt away from where the shot came from: a front hit kicks the view up, a hit from the right pushes it left
    const k = Math.min(1, 0.45 + dmg / 40)
    this.player.shake(Math.sin(a) * 0.022 * k, Math.cos(a) * 0.016 * k, Math.sin(a) * 0.03 * k)
  }

  /** Cyan spark burst and flash at the entry point, voxel blood spraying out along the shot. */
  private bodyHit(hit: THREE.Vector3, dir: THREE.Vector3, head: boolean) {
    this.fx.impact(hit, dir.clone().negate(), ['#8B0000', '#A30000'])
    this.fx.blood(hit, dir, head)
  }

  private refillAmmo(reserveMul = 1) {
    for (const id of WEAPON_ORDER) {
      const def = WEAPONS[id]
      this.ammo[id] = { mag: def.mag, reserve: def.reserve * reserveMul }
    }
  }

  private pushFeed(text: string, hs: boolean) {
    this.feed.push({ id: this.feedId++, text, hs, ttl: 4 })
    if (this.feed.length > 4) this.feed.shift()
  }

  private stepPvp(dt: number) {
    if (!this.pvp) return
    const cam = this.rig.camera
    this.pvp.remotes.listener.copy(cam.position)
    const alive = this.hp > 0
    this.pvp.update(
      dt,
      alive
        ? {
            x: this.player.pos.x, y: this.player.pos.y, z: this.player.pos.z, yaw: this.player.yaw, pitch: this.player.pitch,
            w: this.weapon, mv: this.player.speed, ads: this.scoped,
          }
        : null,
    )
    if (!alive) {
      cam.position.y = this.player.pos.y + 0.45
      cam.rotation.z = 0.5
    }
  }

  private pvpDamaged(from: THREE.Vector3 | null) {
    this.takeHit(from, this.hp, 25)
  }

  private pvpRespawn(spawn: [number, number]) {
    this.player.reset(new THREE.Vector3(spawn[0], 0, spawn[1]), Math.atan2(spawn[0], spawn[1]))
    this.hp = 100
    this.refillAmmo(3)
    this.reloadT = 0
    this.scoped = false
  }

  private footDust(dt: number, skid: boolean, landed: number) {
    this.dustT -= dt
    this.runDustT -= dt
    const feet = this.tmpV.copy(this.player.pos)
    feet.y += 0.03
    if (skid && this.dustT <= 0) {
      this.fx.dust(feet.clone(), 6, 1.1)
      this.dustT = 0.1
    }
    if (landed) this.fx.dust(feet.clone(), 9, Math.min(1.6, landed / 5))
    if (this.player.onGround && this.player.speed > 3.5 && this.runDustT <= 0) {
      this.fx.dust(feet.clone(), 1, 0.45)
      this.runDustT = 0.17
    }
  }

  /** Slow haze drifting from the hot zones, and barrel smoke curling after a shot. */
  private emitAmbient(dt: number) {
    this.hazeT -= dt
    if (this.hazeT <= 0) {
      this.hazeT = 0.9
      for (const src of this.world.hazeSources) {
        const p = src.clone()
        p.x += (Math.random() - 0.5) * 3
        p.z += (Math.random() - 0.5) * 3
        this.fx.puff(p, new THREE.Vector3(0.25, 0.25, 0.1), 1.6, 5.2, 6, '#8f939c', 0.16)
      }
    }
    if (this.smokeT > 0) {
      this.smokeT -= dt
      this.smokeTick -= dt
      const vm = this.viewModels.get(this.weapon)
      if (vm && this.smokeTick <= 0 && !this.scoped) {
        this.smokeTick = 0.16
        const m = new THREE.Vector3()
        vm.muzzle.getWorldPosition(m)
        const fwd = this.rig.camera.getWorldDirection(this.tmpDir).clone()
        this.fx.gunSmoke(m.addScaledVector(fwd, 0.5), fwd)
      }
    }
  }

  private animateViewModel(dt: number) {
    const vm = this.viewModels.get(this.weapon)
    if (!vm) return
    const def = WEAPONS[this.weapon]
    // Hide 3D gun completely in full 2D tactical scope or when not live
    vm.group.visible = this.phase === 'live' && this.hp > 0 && !(this.scoped && def.scoped)
    if (!vm.group.visible) return
    this.adsT += ((this.scoped && !def.scoped ? 1 : 0) - this.adsT) * Math.min(1, dt * 14)
    const ads = this.adsT
    this.player.rollScale = 1 - ads * 0.85
    this.vmKick = Math.max(0, this.vmKick - dt * 7)
    this.drawT = Math.max(0, this.drawT - dt * 4)
    const moving = this.player.onGround ? Math.min(1, this.player.speed / 5.4) * (1 - ads * 0.75) : 0
    const bob = this.player.bobPhase
    const reload = this.reloadT > 0 ? Math.sin((1 - this.reloadT / this.reloadTotal) * Math.PI) : 0
    const baseZ = -0.52
    const k = this.vmKick * this.vmKick
    // First-person lower-right pocket (x +0.28, y -0.24, z -0.52); ADS centers cleanly without blocking center dot
    vm.group.position.set(
      0.28 * (1 - ads) + (Math.cos(bob) * 0.008 * moving - this.player.lean * 0.012) * (1 - ads * 0.7),
      -0.24 + ads * 0.055 + Math.abs(Math.sin(bob)) * 0.012 * moving - this.drawT * 0.35 - reload * 0.18,
      baseZ + ads * 0.08 + k * 0.10 * (1 - ads * 0.5),
    )
    vm.group.rotation.set(
      k * 0.16 * (1 - ads * 0.6) + reload * 0.65,
      0.015 * (1 - ads) + reload * 0.18,
      reload * -0.22 + k * 0.025 * (1 - ads * 0.5),
    )
  }
}
