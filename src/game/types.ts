export type WeaponId = 'frostbite' | 'voltfang' | 'subzero' | 'voidcore' | 'prismarc'

export type WeaponSpecial = 'cryo' | 'plasma-whip' | 'sonic-knockback' | 'gravity-pull' | 'solar-bolt'

export interface WeaponDef {
  id: WeaponId
  name: string
  slot: number
  price: number
  damage: number
  headMul: number
  rpm: number
  mag: number
  reserve: number
  reloadSec: number
  spread: number
  moveSpread: number
  recoil: number
  auto: boolean
  scoped: boolean
  optic: 'none' | 'holo' | 'sniper'
  /** Field of view while aiming down sights. */
  adsFov: number
  blurb: string
  /** Path to the Meshy 3D GLB weapon model in public/models/weapons/. */
  modelPath: string
  /** Primary ammo / tracer / muzzle flash hex color. */
  ammoColor: string
  /** Secondary glow / impact accent hex color. */
  glowColor: string
  /** Signature elemental mechanic. */
  special: WeaponSpecial
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  frostbite: {
    id: 'frostbite', name: 'Frostbite Needle', slot: 1, price: 0, damage: 22, headMul: 3.0, rpm: 760,
    mag: 32, reserve: 128, reloadSec: 1.7, spread: 0.007, moveSpread: 0.032, recoil: 0.008,
    auto: true, scoped: false, optic: 'none', adsFov: 48,
    blurb: 'Cryo-Shard SMG · Rapid fire + frost slow',
    modelPath: '/models/weapons/frostbite-needle.glb',
    ammoColor: '#38e8ff', glowColor: '#b8f7ff', special: 'cryo',
  },
  voltfang: {
    id: 'voltfang', name: 'Volt Fang', slot: 2, price: 900, damage: 46, headMul: 2.5, rpm: 240,
    mag: 16, reserve: 64, reloadSec: 1.4, spread: 0.005, moveSpread: 0.02, recoil: 0.015,
    auto: true, scoped: false, optic: 'none', adsFov: 56,
    blurb: 'Plasma Whip-Katana · Neon green energy lash',
    modelPath: '/models/weapons/volt-fang.glb',
    ammoColor: '#39ff88', glowColor: '#a7ffcb', special: 'plasma-whip',
  },
  subzero: {
    id: 'subzero', name: 'Sub-Zero Wub', slot: 3, price: 1800, damage: 64, headMul: 2.0, rpm: 115,
    mag: 8, reserve: 32, reloadSec: 2.1, spread: 0.016, moveSpread: 0.035, recoil: 0.032,
    auto: false, scoped: false, optic: 'none', adsFov: 52,
    blurb: 'Sonic Bass Shotgun · Cyan shockwave knockback',
    modelPath: '/models/weapons/sub-zero-wub.glb',
    ammoColor: '#00d4ff', glowColor: '#7ceeff', special: 'sonic-knockback',
  },
  voidcore: {
    id: 'voidcore', name: 'Void-Core Cannon', slot: 4, price: 3200, damage: 78, headMul: 2.2, rpm: 95,
    mag: 6, reserve: 24, reloadSec: 2.5, spread: 0.006, moveSpread: 0.035, recoil: 0.038,
    auto: false, scoped: false, optic: 'none', adsFov: 46,
    blurb: 'Gravity Singularity Launcher · Purple vortex pull',
    modelPath: '/models/weapons/void-core-cannon.glb',
    ammoColor: '#a855f7', glowColor: '#e9b8ff', special: 'gravity-pull',
  },
  prismarc: {
    id: 'prismarc', name: 'Prism Arc', slot: 5, price: 4500, damage: 120, headMul: 2.0, rpm: 48,
    mag: 5, reserve: 20, reloadSec: 2.8, spread: 0.0005, moveSpread: 0.1, recoil: 0.045,
    auto: false, scoped: true, optic: 'sniper', adsFov: 24,
    blurb: 'Hard-Light Solar Crossbow · One-shot solar bolt',
    modelPath: '/models/weapons/prism-arc.glb',
    ammoColor: '#ff9b26', glowColor: '#ffe08a', special: 'solar-bolt',
  },
}

export const WEAPON_ORDER: WeaponId[] = ['frostbite', 'voltfang', 'subzero', 'voidcore', 'prismarc']

export const MATCH = {
  rounds: 5,
  botsPerRound: [2, 3, 3, 4, 4],
  roundSeconds: 80,
  buySeconds: 12,
  startMoney: 2200,
  killReward: 450,
  winBonus: 2500,
  lossBonus: 1200,
  armorPrice: 650,
  winRounds: 3,
} as const

export interface KillEvent {
  /** milliseconds since round start */
  t: number
  hs: boolean
}

export interface RoundReport {
  won: boolean
  durMs: number
  bots: number
  kills: KillEvent[]
}

export interface MatchReport {
  rounds: RoundReport[]
  durationMs: number
  /** 5v5 TDM final scores */
  blueKills?: number
  redKills?: number
  deaths?: number
}

import type { ScoreRow } from './mpShared'

export interface PvpSnapshot {
  code: string
  global: boolean
  myId: string
  myName: string
  scores: ScoreRow[]
  secondsLeft: number
  killLimit: number
  ended: boolean
  winnerName: string
  winnerIsMe: boolean
  nextIn: number
  dead: boolean
  killedBy: string
  respawnIn: number
}

export type Phase = 'idle' | 'buy' | 'live' | 'roundEnd' | 'matchEnd'

export interface MinimapEntity {
  x: number
  z: number
  kind: 'ally' | 'enemy' | 'pod' | 'medkit' | 'radar'
}

export interface Snapshot {
  phase: Phase
  paused: boolean
  softAim: boolean
  /** Increments every time the cursor locks into the game view. */
  lockPulse: number
  round: number
  totalRounds: number
  timer: number
  hp: number
  armor: number
  maxArmor: number
  money: number
  weapon: WeaponId
  owned: WeaponId[]
  ammo: number
  reserve: number
  reloading: boolean
  botsAlive: number
  botsTotal: number
  kills: number
  deaths: number
  headshots: number
  roundsWon: number
  blueKills: number
  redKills: number
  respawnTimer: number
  invulnTimer: number
  jetpackCd: number
  grenades: number
  speedBoostTimer: number
  damageBoostTimer: number
  radarTimer: number
  damageTier: number
  interactPrompt: string
  playerX: number
  playerZ: number
  playerYaw: number
  aimingEnemy: boolean
  renderScale: number
  minimap: MinimapEntity[]
  hitMarker: number
  headMarker: boolean
  damageFlash: number
  damageDir: number
  hurtPulse: number
  scoped: boolean
  /** Weapon optic when aiming down sights. */
  optic: 'none' | 'holo' | 'sniper'
  ads: boolean
  feed: { id: number; text: string; hs: boolean }[]
  banner: string
  fps: number
  report: MatchReport | null
  pvp: PvpSnapshot | null
}
