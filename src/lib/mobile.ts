import { useEffect, useState, useSyncExternalStore } from 'react'
import type { GraphicsPreset } from './settings'

/**
 * Detects touch/mobile devices using matchMedia('(pointer: coarse)') + touch capability.
 * Works cleanly on real Android Chrome, iPhone Safari, and Chrome DevTools Device Mode.
 */
export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false
  const hasTouch = 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0
  return coarse && hasTouch
}

export function useIsMobile(): boolean {
  const [mobile, setMobile] = useState<boolean>(() => isMobileDevice())
  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)')
    const check = () => setMobile(isMobileDevice())
    mq.addEventListener?.('change', check)
    window.addEventListener('resize', check)
    return () => {
      mq.removeEventListener?.('change', check)
      window.removeEventListener('resize', check)
    }
  }, [])
  return mobile
}

export function useIsPortrait(): boolean {
  const [portrait, setPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false,
  )
  useEffect(() => {
    const check = () => setPortrait(window.innerHeight > window.innerWidth)
    window.addEventListener('resize', check)
    window.addEventListener('orientationchange', check)
    return () => {
      window.removeEventListener('resize', check)
      window.removeEventListener('orientationchange', check)
    }
  }, [])
  return portrait
}

/** Enters fullscreen & locks landscape orientation where supported (called on PLAY tap on mobile). */
export async function enterMobileFullscreen(): Promise<void> {
  if (typeof document === 'undefined' || !isMobileDevice()) return
  try {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void
    }
    if (!document.fullscreenElement) {
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen()
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        await el.webkitRequestFullscreen()
      }
    }
  } catch {
    // iOS Safari & some webviews disallow requestFullscreen; fail silently
  }
  try {
    const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
    if (typeof orient?.lock === 'function') {
      await orient.lock('landscape')
    }
  } catch {
    // orientation lock requires fullscreen on some browsers
  }
}

/** Short haptic pulse on Android Chrome (safely skipped on iPhone Safari / desktop). */
export function haptic(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || !isMobileDevice()) return
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {
    // unsupported
  }
}

/** Auto-detects crisp default graphics preset on mobile (MEDIUM by default on modern phones). */
export function detectAutoGraphicsQuality(): GraphicsPreset {
  if (!isMobileDevice()) return 'high'
  try {
    const cores = navigator.hardwareConcurrency ?? 6
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4
    if (cores <= 2 || mem <= 2) return 'low'
    return 'medium'
  } catch {
    return 'medium'
  }
}

/** Measures real RTT ping (ms) against the live Cloudflare multiplayer edge every 3.5 seconds. */
export function useLivePing(active: boolean): number | null {
  const [ping, setPing] = useState<number | null>(null)
  useEffect(() => {
    if (!active) return
    let alive = true
    const measure = async () => {
      const t0 = performance.now()
      try {
        await fetch('https://meshy-strike-mp.meshystrike.workers.dev/health', { cache: 'no-store' })
        if (alive) setPing(Math.max(1, Math.round(performance.now() - t0)))
      } catch {
        // offline or transient hiccup
      }
    }
    void measure()
    const id = window.setInterval(() => void measure(), 3500)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [active])
  return ping
}

// ---------- Customizable Mobile HUD Layout (persisted in localStorage) ----------

export type MobileControlId = 'fireRight' | 'fireLeft' | 'ads' | 'jump' | 'reload' | 'bomb' | 'weapons'

export interface ControlTransform {
  /** Offset in pixels from default anchor X */
  dx: number
  /** Offset in pixels from default anchor Y */
  dy: number
  /** Scale multiplier (0.75 to 1.45) */
  scale: number
}

export type MobileHudLayout = Record<MobileControlId, ControlTransform>

export const DEFAULT_MOBILE_HUD_LAYOUT: MobileHudLayout = {
  fireRight: { dx: 0, dy: 0, scale: 1 },
  fireLeft: { dx: 0, dy: 0, scale: 1 },
  ads: { dx: 0, dy: 0, scale: 1 },
  jump: { dx: 0, dy: 0, scale: 1 },
  reload: { dx: 0, dy: 0, scale: 1 },
  bomb: { dx: 0, dy: 0, scale: 1 },
  weapons: { dx: 0, dy: 0, scale: 1 },
}

const HUD_LAYOUT_KEY = 'meshy-strike-mobile-hud-v1'

function loadHudLayout(): MobileHudLayout {
  try {
    const raw = window.localStorage.getItem(HUD_LAYOUT_KEY)
    if (!raw) return DEFAULT_MOBILE_HUD_LAYOUT
    const parsed = JSON.parse(raw) as Partial<MobileHudLayout>
    const out: MobileHudLayout = { ...DEFAULT_MOBILE_HUD_LAYOUT }
    for (const k of Object.keys(DEFAULT_MOBILE_HUD_LAYOUT) as MobileControlId[]) {
      const item = parsed[k]
      if (item && typeof item.dx === 'number' && typeof item.dy === 'number' && typeof item.scale === 'number') {
        out[k] = {
          dx: Math.max(-260, Math.min(260, item.dx)),
          dy: Math.max(-220, Math.min(220, item.dy)),
          scale: Math.max(0.75, Math.min(1.45, item.scale)),
        }
      }
    }
    return out
  } catch {
    return DEFAULT_MOBILE_HUD_LAYOUT
  }
}

let hudLayout: MobileHudLayout = typeof window !== 'undefined' ? loadHudLayout() : DEFAULT_MOBILE_HUD_LAYOUT
const hudListeners = new Set<() => void>()

export function updateMobileHudLayout(id: MobileControlId, patch: Partial<ControlTransform>) {
  hudLayout = {
    ...hudLayout,
    [id]: { ...hudLayout[id], ...patch },
  }
  try {
    window.localStorage.setItem(HUD_LAYOUT_KEY, JSON.stringify(hudLayout))
  } catch {
    // ignore
  }
  hudListeners.forEach((l) => l())
}

export function resetMobileHudLayout() {
  hudLayout = { ...DEFAULT_MOBILE_HUD_LAYOUT }
  try {
    window.localStorage.setItem(HUD_LAYOUT_KEY, JSON.stringify(hudLayout))
  } catch {
    // ignore
  }
  hudListeners.forEach((l) => l())
}

export function useMobileHudLayout(): MobileHudLayout {
  return useSyncExternalStore(
    (cb) => {
      hudListeners.add(cb)
      return () => hudListeners.delete(cb)
    },
    () => hudLayout,
  )
}
