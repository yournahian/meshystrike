import type { WeaponId } from './types'

/** Rules and wire protocol shared by the browser client and the multiplayer server. */
export const MP = {
  maxPlayers: 10,
  killLimit: 15,
  matchSeconds: 300,
  respawnMs: 3000,
  intermissionMs: 9000,
  stateHz: 20,
  maxHitRange: 160,
} as const

/** Free spots on the Tech Outpost arena floor (x, z) used for 5v5 Blue/Red spawning. */
export const SPAWNS: [number, number][] = [
  [-38, 0], [-36, -4], [-36, 4], [-33, -2.5], [-33, 2.5],
  [38, 0], [36, -4], [36, 4], [33, -2.5], [33, 2.5],
]

export interface PlayerState {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  w: WeaponId
  /** Horizontal speed, used to animate legs. */
  mv: number
  ads: boolean
}

export interface ScoreRow {
  id: string
  name: string
  kills: number
  deaths: number
}

type Vec3 = [number, number, number]

export type ClientMsg =
  | { t: 'global'; name: string }
  | { t: 'create'; name: string }
  | { t: 'join'; name: string; code: string }
  | { t: 'state'; s: PlayerState }
  | { t: 'shot'; w: WeaponId; from: Vec3; to: Vec3 }
  | { t: 'hit'; target: string; head: boolean; w: WeaponId }

export type ServerMsg =
  | {
      t: 'welcome'
      id: string
      code: string
      global: boolean
      players: { id: string; name: string; s: PlayerState | null; alive: boolean }[]
      scores: ScoreRow[]
      endsAt: number
      spawn: [number, number]
    }
  | { t: 'joined'; id: string; name: string }
  | { t: 'left'; id: string }
  | { t: 'state'; id: string; s: PlayerState }
  | { t: 'shot'; id: string; w: WeaponId; from: Vec3; to: Vec3 }
  | { t: 'hp'; hp: number; from: string }
  | { t: 'kill'; killer: string; victim: string; head: boolean; w: WeaponId }
  | { t: 'respawn'; id: string; spawn: [number, number] }
  | { t: 'scores'; scores: ScoreRow[]; endsAt: number }
  | { t: 'matchEnd'; scores: ScoreRow[]; winner: string; nextAt: number }
  | { t: 'matchStart'; scores: ScoreRow[]; endsAt: number }
  | { t: 'error'; message: string }

export function cleanName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16) : ''
  return s || `Operator-${Math.floor(1000 + Math.random() * 9000)}`
}
