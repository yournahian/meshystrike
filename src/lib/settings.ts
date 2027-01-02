import { useSyncExternalStore } from 'react'
import type { Quality } from '@/game/renderSetup'
import { detectAutoGraphicsQuality } from './mobile'

export type CrosshairColor = '#39ff88' | '#38bdf8' | '#f59e0b' | '#ffffff'
export type GraphicsPreset = 'low' | 'medium' | 'high'
export type FpsCap = 60 | 120 | 0
export type BotDifficulty = 'easy' | 'normal' | 'hard'

export interface Settings {
  /** CS2-style multiplier on hip-fire look speed (1.0 = standard m_yaw 0.022°). */
  mouse: number
  /** Touch drag look sensitivity on mobile (0.3 - 3.0, default 1.1). */
  touchSensitivity: number
  /** Optional mobile auto-fire when crosshair stays on an enemy. */
  autoFire: boolean
  /** CS2 zoom_sensitivity_ratio applied while aiming down sights. */
  zoom: number
  /** Field of view in degrees (75-110, default 95). */
  fov: number
  /** Master volume from 0 (off) to 1. */
  music: number
  /** Background music bus volume (default 0.35 = 35%). */
  musicVolume: number
  /** Sound effects & UI bus volume (default 0.85 = 85%). */
  sfxVolume: number
  /** Announcer voice bus volume (default 0.95 = 95%). */
  voiceVolume: number
  /** Crosshair color preset. */
  crosshairColor: CrosshairColor
  /** Graphics preset: low / medium / high. */
  graphicsQuality: GraphicsPreset
  /** FPS cap: 60, 120, or 0 (UNLIMITED). */
  fpsCap: FpsCap
  /** Show FPS & Ping overlay in HUD. */
  showFpsPing: boolean
  /** AI Bot difficulty: easy / normal / hard. */
  botDifficulty: BotDifficulty
}

/** Radians of turn per pixel of mouse travel at a mouse sensitivity of 1.0 (matches CS2 m_yaw 0.022°). */
export const RADIANS_PER_PIXEL = 0.0022

const KEY = 'meshy-strike-settings'
const CALLSIGN_KEY = 'meshy-strike-callsign'
const WEAPON_KEY = 'meshy-strike-weapon'

export const DEFAULT_SETTINGS: Settings = {
  mouse: 1.25,
  touchSensitivity: 1.1,
  autoFire: false,
  zoom: 1,
  fov: 90,
  music: 0.85,
  musicVolume: 0.35,
  sfxVolume: 0.85,
  voiceVolume: 0.95,
  crosshairColor: '#39ff88',
  graphicsQuality: detectAutoGraphicsQuality(),
  fpsCap: 120,
  showFpsPing: true,
  botDifficulty: 'normal',
}

const VALID_COLORS = new Set<string>(['#39ff88', '#38bdf8', '#f59e0b', '#ffffff'])
const VALID_GFX = new Set<string>(['low', 'medium', 'high'])
const VALID_FPS = new Set<number>([60, 120, 0])
const VALID_DIFF = new Set<string>(['easy', 'normal', 'hard'])

export function toEngineQuality(preset: GraphicsPreset): Quality {
  return preset === 'high' ? 'high' : 'balanced'
}

export function loadCallsign(): string {
  try {
    return window.localStorage.getItem(CALLSIGN_KEY)?.trim() || ''
  } catch {
    return ''
  }
}

export function saveCallsign(name: string) {
  try {
    window.localStorage.setItem(CALLSIGN_KEY, name.trim().toUpperCase() || 'GUEST')
  } catch {
    // ignore storage errors
  }
}

export function loadSavedWeapon(): string {
  try {
    return window.localStorage.getItem(WEAPON_KEY) || 'frostbite'
  } catch {
    return 'frostbite'
  }
}

export function saveWeapon(id: string) {
  try {
    window.localStorage.setItem(WEAPON_KEY, id)
  } catch {
    // ignore
  }
}

function load(): Settings {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return DEFAULT_SETTINGS
    const p = JSON.parse(raw) as Partial<Settings>
    const clamp = (v: unknown, lo: number, hi: number, d: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d
    const color =
      typeof p.crosshairColor === 'string' && VALID_COLORS.has(p.crosshairColor)
        ? (p.crosshairColor as CrosshairColor)
        : DEFAULT_SETTINGS.crosshairColor
    const gfx =
      typeof p.graphicsQuality === 'string' && VALID_GFX.has(p.graphicsQuality)
        ? (p.graphicsQuality as GraphicsPreset)
        : DEFAULT_SETTINGS.graphicsQuality
    const fpsCap =
      typeof p.fpsCap === 'number' && VALID_FPS.has(p.fpsCap)
        ? (p.fpsCap as FpsCap)
        : DEFAULT_SETTINGS.fpsCap
    const botDifficulty =
      typeof p.botDifficulty === 'string' && VALID_DIFF.has(p.botDifficulty)
        ? (p.botDifficulty as BotDifficulty)
        : DEFAULT_SETTINGS.botDifficulty
    return {
      mouse: clamp(p.mouse, 0.1, 4, DEFAULT_SETTINGS.mouse),
      touchSensitivity: clamp(p.touchSensitivity, 0.3, 3, DEFAULT_SETTINGS.touchSensitivity),
      autoFire: typeof p.autoFire === 'boolean' ? p.autoFire : DEFAULT_SETTINGS.autoFire,
      zoom: clamp(p.zoom, 0.2, 2, DEFAULT_SETTINGS.zoom),
      fov: clamp(p.fov, 75, 110, DEFAULT_SETTINGS.fov),
      music: clamp(p.music, 0, 1, DEFAULT_SETTINGS.music),
      musicVolume: clamp(p.musicVolume, 0, 1, DEFAULT_SETTINGS.musicVolume),
      sfxVolume: clamp(p.sfxVolume, 0, 1, DEFAULT_SETTINGS.sfxVolume),
      voiceVolume: clamp(p.voiceVolume, 0, 1, DEFAULT_SETTINGS.voiceVolume),
      crosshairColor: color,
      graphicsQuality: gfx,
      fpsCap,
      showFpsPing: typeof p.showFpsPing === 'boolean' ? p.showFpsPing : DEFAULT_SETTINGS.showFpsPing,
      botDifficulty,
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

let current = load()
const listeners = new Set<() => void>()

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  try {
    window.localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // storage can be unavailable in embedded previews; the in-memory value still applies
  }
  listeners.forEach((l) => l())
}

export function resetSettings() {
  updateSettings(DEFAULT_SETTINGS)
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}
