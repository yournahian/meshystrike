import { useSyncExternalStore } from 'react'
import { computeScore } from '@/game/scoring'
import type { MatchReport } from '@/game/types'

/** Stats saved in this browser per player account. */
export interface ProfileStats {
  botMatches: number
  botVictories: number
  kills: number
  headshots: number
  bestScore: number
  onlineMatches: number
  onlineWins: number
  onlineKills: number
}

const EMPTY: ProfileStats = { botMatches: 0, botVictories: 0, kills: 0, headshots: 0, bestScore: 0, onlineMatches: 0, onlineWins: 0, onlineKills: 0 }
const KEY = 'meshy-strike-profiles'

function load(): Record<string, ProfileStats> {
  try {
    const raw = window.localStorage.getItem(KEY)
    return raw ? { ...(JSON.parse(raw) as Record<string, ProfileStats>) } : {}
  } catch {
    return {}
  }
}

let store = load()
const listeners = new Set<() => void>()

function update(accountId: string, patch: (p: ProfileStats) => ProfileStats) {
  const key = accountId.toLowerCase()
  store = { ...store, [key]: patch({ ...EMPTY, ...store[key] }) }
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store))
  } catch {
    // storage can be unavailable in embedded previews; stats still update for this session
  }
  listeners.forEach((l) => l())
}

export function recordBotMatch(accountId: string | undefined, report: MatchReport) {
  if (!accountId) return
  const kills = report.rounds.reduce((n, r) => n + r.kills.length, 0)
  const heads = report.rounds.reduce((n, r) => n + r.kills.filter((k) => k.hs).length, 0)
  const won = report.rounds.filter((r) => r.won).length
  const score = computeScore(report)
  update(accountId, (p) => ({
    ...p,
    botMatches: p.botMatches + 1,
    botVictories: p.botVictories + (won >= 3 ? 1 : 0),
    kills: p.kills + kills,
    headshots: p.headshots + heads,
    bestScore: Math.max(p.bestScore, score),
  }))
}

export function recordOnlineMatch(accountId: string | undefined, kills: number, won: boolean) {
  if (!accountId) return
  update(accountId, (p) => ({
    ...p,
    onlineMatches: p.onlineMatches + 1,
    onlineWins: p.onlineWins + (won ? 1 : 0),
    onlineKills: p.onlineKills + kills,
    kills: p.kills + kills,
  }))
}

export function useProfile(accountId: string | undefined): ProfileStats | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => (accountId ? store[accountId.toLowerCase()] ?? EMPTY : null),
  )
}
