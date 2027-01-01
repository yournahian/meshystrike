import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'

export interface UserAccount {
  id: string
  username: string
  email: string
  passwordHash: string
  credits: number
  ownedItems: number[]
  createdAt: number
  selectedHero?: string
  selectedWeapon?: string
  totalKills?: number
  totalDeaths?: number
  totalHeadshots?: number
  matchesPlayed?: number
  matchesWon?: number
  cloud?: boolean
}

interface AccountStore {
  accounts: Record<string, UserAccount>
  currentId: string | null
}

const KEY = 'meshy-strike-accounts-v1'
const STARTING_CREDITS = 500

function simpleHash(input: string): string {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

function load(): AccountStore {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AccountStore
      if (parsed && typeof parsed === 'object' && parsed.accounts) return parsed
    }
  } catch {
    // ignore storage errors
  }
  return { accounts: {}, currentId: null }
}

let store: AccountStore = load()
let cloudAccount: UserAccount | null = null
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((l) => l())
}

function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store))
  } catch {
    // ignore storage errors
  }
  emit()
}

interface ProfileRow {
  id: string
  callsign: string
  credits: number
  owned_items: number[]
  selected_hero: string
  selected_weapon: string
  total_kills: number
  total_deaths: number
  total_headshots: number
  matches_played: number
  matches_won: number
  created_at: string
}

function profileToAccount(row: ProfileRow, email: string): UserAccount {
  return {
    id: row.id,
    username: row.callsign,
    email,
    passwordHash: '',
    credits: row.credits ?? STARTING_CREDITS,
    ownedItems: Array.isArray(row.owned_items) ? row.owned_items : [],
    createdAt: Date.parse(row.created_at) || Date.now(),
    selectedHero: row.selected_hero || 'solarflare',
    selectedWeapon: row.selected_weapon || 'frostbite',
    totalKills: row.total_kills ?? 0,
    totalDeaths: row.total_deaths ?? 0,
    totalHeadshots: row.total_headshots ?? 0,
    matchesPlayed: row.matches_played ?? 0,
    matchesWon: row.matches_won ?? 0,
    cloud: true,
  }
}

async function fetchOrCreateProfile(userId: string, email: string, preferredCallsign?: string): Promise<UserAccount | null> {
  if (!supabase) return null
  const { data } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle<ProfileRow>()

  if (data) {
    cloudAccount = profileToAccount(data, email)
    emit()
    return cloudAccount
  }

  // Fallback insert if auth trigger hasn't populated yet
  const clean = (preferredCallsign || email.split('@')[0] || 'OPERATOR')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_ -]/g, '')
    .slice(0, 18) || 'OPERATOR'

  const { data: inserted } = await supabase
    .from('profiles')
    .upsert({ id: userId, callsign: clean }, { onConflict: 'id' })
    .select('*')
    .maybeSingle<ProfileRow>()

  if (inserted) {
    cloudAccount = profileToAccount(inserted, email)
    emit()
    return cloudAccount
  }
  return null
}

// Hydrate Supabase session automatically on boot & auth changes
if (typeof window !== 'undefined' && supabase) {
  void supabase.auth.getSession().then(({ data }) => {
    const user = data.session?.user
    if (user) {
      void fetchOrCreateProfile(user.id, user.email ?? '', user.user_metadata?.callsign as string | undefined)
    }
  })

  supabase.auth.onAuthStateChange((_event, session) => {
    const user = session?.user
    if (user) {
      void fetchOrCreateProfile(user.id, user.email ?? '', user.user_metadata?.callsign as string | undefined)
    } else {
      cloudAccount = null
      emit()
    }
  })
}

export function getCurrentAccount(): UserAccount | null {
  if (cloudAccount) return cloudAccount
  if (!store.currentId) return null
  return store.accounts[store.currentId] ?? null
}

/** Cloud Sign Up via Supabase Auth + auto-created Postgres `profiles` row. */
export async function signUpCloud(
  callsignRaw: string,
  emailRaw: string,
  password: string,
): Promise<{ ok: true; account: UserAccount; needsConfirm?: boolean } | { ok: false; error: string }> {
  const callsign = callsignRaw.trim().toUpperCase().replace(/[^A-Z0-9_ -]/g, '').slice(0, 18)
  const email = emailRaw.trim().toLowerCase()
  if (callsign.length < 2) return { ok: false, error: 'CALLSIGN MUST BE AT LEAST 2 CHARACTERS.' }
  if (!email.includes('@') || !email.includes('.')) return { ok: false, error: 'ENTER A VALID EMAIL ADDRESS.' }
  if (password.length < 6) return { ok: false, error: 'PASSWORD MUST BE AT LEAST 6 CHARACTERS.' }

  if (!supabase) {
    const local = signUp(callsign, email, password)
    return local
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { callsign } },
  })
  if (error) return { ok: false, error: error.message.toUpperCase() }
  if (!data.user) return { ok: false, error: 'COULD NOT CREATE ACCOUNT.' }

  if (!data.session) {
    // Email confirmation enabled in Supabase project settings
    return {
      ok: true,
      needsConfirm: true,
      account: {
        id: data.user.id,
        username: callsign,
        email,
        passwordHash: '',
        credits: STARTING_CREDITS,
        ownedItems: [],
        createdAt: Date.now(),
        cloud: true,
      },
    }
  }

  const profile = await fetchOrCreateProfile(data.user.id, email, callsign)
  if (!profile) return { ok: false, error: 'PROFILE SYNC FAILED. TRY SIGNING IN.' }
  return { ok: true, account: profile }
}

/** Cloud Sign In via Supabase Auth. */
export async function signInCloud(
  emailRaw: string,
  password: string,
): Promise<{ ok: true; account: UserAccount } | { ok: false; error: string }> {
  const email = emailRaw.trim().toLowerCase()
  if (!email || !password) return { ok: false, error: 'ENTER YOUR EMAIL AND PASSWORD.' }

  if (!supabase) {
    return signIn(email, password)
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return { ok: false, error: error.message.toUpperCase() }
  if (!data.user) return { ok: false, error: 'SIGN IN FAILED.' }

  const profile = await fetchOrCreateProfile(data.user.id, data.user.email ?? email)
  if (!profile) return { ok: false, error: 'COULD NOT LOAD PROFILE.' }
  return { ok: true, account: profile }
}

/** Local fallback signUp (used only when Supabase env is not configured). */
export function signUp(usernameRaw: string, emailRaw: string, password: string): { ok: true; account: UserAccount } | { ok: false; error: string } {
  const username = usernameRaw.trim().replace(/[^\p{L}\p{N}_ .-]/gu, '').slice(0, 16)
  const email = emailRaw.trim().toLowerCase()
  if (username.length < 3) return { ok: false, error: 'Username must be at least 3 characters.' }
  if (!email.includes('@') || !email.includes('.')) return { ok: false, error: 'Enter a valid email address.' }
  if (password.length < 4) return { ok: false, error: 'Password must be at least 4 characters.' }

  const existing = Object.values(store.accounts).find(
    (a) => a.email === email || a.username.toLowerCase() === username.toLowerCase(),
  )
  if (existing) {
    return { ok: false, error: existing.email === email ? 'An account with this email already exists.' : 'That username is already taken.' }
  }

  const id = `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  const account: UserAccount = {
    id,
    username,
    email,
    passwordHash: simpleHash(`${email}:${password}`),
    credits: STARTING_CREDITS,
    ownedItems: [],
    createdAt: Date.now(),
  }
  store = {
    accounts: { ...store.accounts, [id]: account },
    currentId: id,
  }
  persist()
  return { ok: true, account }
}

export function signIn(identifierRaw: string, password: string): { ok: true; account: UserAccount } | { ok: false; error: string } {
  const idStr = identifierRaw.trim().toLowerCase()
  if (!idStr || !password) return { ok: false, error: 'Enter your username/email and password.' }

  const account = Object.values(store.accounts).find(
    (a) => a.email === idStr || a.username.toLowerCase() === idStr,
  )
  if (!account) return { ok: false, error: 'Account not found. Create an account first.' }
  if (account.passwordHash !== simpleHash(`${account.email}:${password}`)) {
    return { ok: false, error: 'Incorrect password.' }
  }

  store = { ...store, currentId: account.id }
  persist()
  return { ok: true, account }
}

export function signOut() {
  if (supabase && cloudAccount) {
    void supabase.auth.signOut()
    cloudAccount = null
  }
  store = { ...store, currentId: null }
  persist()
}

export function awardCredits(amount: number) {
  const cur = getCurrentAccount()
  if (!cur || amount <= 0) return
  const nextCredits = cur.credits + amount
  if (cur.cloud && supabase) {
    cloudAccount = { ...cur, credits: nextCredits }
    emit()
    void supabase.from('profiles').update({ credits: nextCredits }).eq('id', cur.id)
    return
  }
  const updated: UserAccount = { ...cur, credits: nextCredits }
  store = { ...store, accounts: { ...store.accounts, [cur.id]: updated } }
  persist()
}

export function buyCatalogItem(itemId: number, cost: number): { ok: true } | { ok: false; error: string } {
  const cur = getCurrentAccount()
  if (!cur) return { ok: false, error: 'Sign in to purchase items.' }
  if (cur.ownedItems.includes(itemId)) return { ok: true }
  if (cur.credits < cost) return { ok: false, error: `Not enough credits (need ${cost} CR). Play matches to earn more!` }
  const nextCredits = cur.credits - cost
  const nextOwned = [...cur.ownedItems, itemId]
  if (cur.cloud && supabase) {
    cloudAccount = { ...cur, credits: nextCredits, ownedItems: nextOwned }
    emit()
    void supabase
      .from('profiles')
      .update({ credits: nextCredits, owned_items: nextOwned })
      .eq('id', cur.id)
    return { ok: true }
  }
  const updated: UserAccount = {
    ...cur,
    credits: nextCredits,
    ownedItems: nextOwned,
  }
  store = { ...store, accounts: { ...store.accounts, [cur.id]: updated } }
  persist()
  return { ok: true }
}

/** Saves the player's selected hero and weapon to Supabase `profiles`. */
export function syncLoadoutToCloud(heroId: string, weaponId: string) {
  const cur = getCurrentAccount()
  if (!cur?.cloud || !supabase) return
  cloudAccount = { ...cur, selectedHero: heroId, selectedWeapon: weaponId }
  emit()
  void supabase
    .from('profiles')
    .update({ selected_hero: heroId, selected_weapon: weaponId })
    .eq('id', cur.id)
}

/** Inserts a completed match into `public.match_history` and updates aggregate stats in `public.profiles`. */
export async function recordCloudMatch(params: {
  heroId: string
  weaponId: string
  kills: number
  deaths: number
  headshots: number
  blueKills: number
  redKills: number
  won: boolean
  durationMs: number
  creditsEarned: number
}) {
  const cur = getCurrentAccount()
  if (!cur?.cloud || !supabase) return

  await supabase.from('match_history').insert({
    user_id: cur.id,
    mode: '5v5_tdm',
    map_name: 'TECH OUTPOST',
    hero_id: params.heroId,
    weapon_id: params.weaponId,
    kills: params.kills,
    deaths: params.deaths,
    headshots: params.headshots,
    blue_kills: params.blueKills,
    red_kills: params.redKills,
    won: params.won,
    duration_ms: params.durationMs,
    credits_earned: params.creditsEarned,
  })

  const nextKills = (cur.totalKills ?? 0) + params.kills
  const nextDeaths = (cur.totalDeaths ?? 0) + params.deaths
  const nextHs = (cur.totalHeadshots ?? 0) + params.headshots
  const nextPlayed = (cur.matchesPlayed ?? 0) + 1
  const nextWon = (cur.matchesWon ?? 0) + (params.won ? 1 : 0)

  cloudAccount = {
    ...cur,
    totalKills: nextKills,
    totalDeaths: nextDeaths,
    totalHeadshots: nextHs,
    matchesPlayed: nextPlayed,
    matchesWon: nextWon,
  }
  emit()

  await supabase
    .from('profiles')
    .update({
      total_kills: nextKills,
      total_deaths: nextDeaths,
      total_headshots: nextHs,
      matches_played: nextPlayed,
      matches_won: nextWon,
    })
    .eq('id', cur.id)
}

export function useAccount(): UserAccount | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => getCurrentAccount(),
  )
}
