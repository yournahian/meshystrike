import { useEffect, useState } from 'react'
import { Maximize2 } from 'lucide-react'
import { enterMobileFullscreen } from '@/lib/mobile'

/**
 * Full-screen landscape enforcement overlay shown on mobile phones whenever held in portrait.
 * Blocks interaction and pauses the game engine until the user rotates to landscape.
 */
export function RotatePhoneOverlay() {
  return (
    <div className="esports-ui fixed inset-0 z-[100] flex h-[100dvh] w-screen flex-col items-center justify-center bg-[#0F1923] px-8 text-center text-[#ECE8E1] select-none">
      <div className="relative mb-6 flex h-24 w-24 items-center justify-center border border-[#FF4655] bg-[#162331]/80">
        <svg viewBox="0 0 64 64" className="h-14 w-14 text-[#FF4655] animate-pulse" fill="none" stroke="currentColor" strokeWidth="2.5">
          <rect x="20" y="8" width="24" height="44" rx="2" />
          <line x1="28" y1="46" x2="36" y2="46" />
          <path d="M52 24 C56 30 56 38 50 44" stroke="#ECE8E1" strokeLinecap="square" />
          <polyline points="54,44 49,45 50,40" stroke="#ECE8E1" strokeLinecap="square" />
        </svg>
      </div>
      <p className="mono text-[11px] font-bold uppercase tracking-[0.26em] text-[#FF4655]">
        MESHY STRIKE // LANDSCAPE REQUIRED
      </p>
      <h1 className="display mt-2 text-5xl font-extrabold uppercase tracking-[0.06em] text-[#ECE8E1]">
        ROTATE YOUR PHONE
      </h1>
      <p className="mono mt-3 max-w-xs text-xs uppercase tracking-[0.14em] text-[#ECE8E1]/65">
        TURN YOUR DEVICE SIDEWAYS TO PLAY MESHY STRIKE.
      </p>
    </div>
  )
}

/**
 * Phone-only Full-Window / Fullscreen prompt shown when entering the game in landscape
 * while not yet in fullscreen mode. Desktop never sees this.
 */
export function MobileFullscreenPrompt() {
  const [isFs, setIsFs] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true
    const standalone = window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches
    return Boolean(document.fullscreenElement || standalone)
  })
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const onFsChange = () => {
      const standalone = window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches
      setIsFs(Boolean(document.fullscreenElement || standalone))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    document.addEventListener('webkitfullscreenchange', onFsChange)
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange)
      document.removeEventListener('webkitfullscreenchange', onFsChange)
    }
  }, [])

  if (isFs || dismissed) return null

  const canNativeFs =
    typeof document !== 'undefined' &&
    (typeof document.documentElement.requestFullscreen === 'function' ||
      typeof (document.documentElement as HTMLElement & { webkitRequestFullscreen?: unknown }).webkitRequestFullscreen === 'function')

  const handleEnter = async () => {
    await enterMobileFullscreen()
    if (!document.fullscreenElement) {
      // On iOS Safari where Web Fullscreen API is unavailable, let player proceed cleanly
      setDismissed(true)
    }
  }

  return (
    <div className="esports-ui fixed inset-0 z-[95] flex h-[100dvh] w-screen items-center justify-center bg-[#0F1923]/92 px-6 backdrop-blur-md select-none">
      <div className="w-full max-w-md border border-[#ECE8E1]/20 bg-[#0F1923] p-6 text-center shadow-2xl">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center border border-[#FF4655] bg-[#FF4655]/15 text-[#FF4655]">
          <Maximize2 size={22} />
        </div>
        <p className="mono text-[10px] font-bold uppercase tracking-[0.24em] text-[#FF4655]">
          MOBILE ARENA // FULL WINDOW
        </p>
        <h2 className="display mt-1 text-4xl font-extrabold uppercase tracking-[0.05em] text-[#ECE8E1]">
          ENTER FULLSCREEN
        </h2>
        <p className="mono mt-2 text-[11px] uppercase tracking-[0.12em] text-[#ECE8E1]/65">
          {canNativeFs
            ? 'TAP BELOW TO LOCK FULLSCREEN & LANDSCAPE FOR BEST FPS CONTROLS.'
            : 'FOR FULLSCREEN ON IPHONE, USE SHARE → ADD TO HOME SCREEN, OR CONTINUE BELOW.'}
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <div className="relative p-[4px]">
            <span className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l border-t border-[#ECE8E1]/85" />
            <span className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r border-t border-[#ECE8E1]/85" />
            <span className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l border-[#ECE8E1]/85" />
            <span className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b border-r border-[#ECE8E1]/85" />
            <button
              type="button"
              onClick={() => void handleEnter()}
              className="display flex h-12 w-full items-center justify-center gap-2 bg-[#FF4655] text-2xl font-extrabold uppercase tracking-[0.08em] text-[#ECE8E1] active:bg-[#ff5b69]"
            >
              <Maximize2 size={18} /> {canNativeFs ? 'GO FULLSCREEN' : 'CONTINUE TO ARENA'}
            </button>
          </div>

          {canNativeFs && (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="mono h-10 w-full border border-[#ECE8E1]/25 text-[11px] font-bold uppercase tracking-[0.16em] text-[#ECE8E1]/65 active:border-[#ECE8E1] active:text-[#ECE8E1]"
            >
              CONTINUE WITHOUT FULLSCREEN
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
