import { useEffect, useRef, useState } from 'react'
import { preloadEntireGame, type LoadProgress } from '@/game/preloader'

interface Props {
  onWarmup?: () => Promise<void>
  onReady: () => void
}

function MeshyEmblem() {
  return (
    <svg viewBox="0 0 40 40" className="h-12 w-12 shrink-0" aria-hidden="true">
      <polygon points="4,4 20,19 36,4 36,13 20,28 4,13" fill="#FF4655" />
      <polygon points="4,15 11,22 11,36 4,31" fill="#ECE8E1" />
      <polygon points="36,15 29,22 29,36 36,31" fill="#ECE8E1" />
      <polygon points="20,26 15,21 20,36 25,21" fill="#FF4655" />
    </svg>
  )
}

/**
 * Real full-game boot preloader (ZERO fake timer).
 * Blocks entry until the Tech Outpost 3D map, all 5 heroes, all 5 weapons, all 20 props,
 * all 56 audio samples, and WebGL shaders have genuinely finished loading.
 */
export function BootLoadingScreen({ onWarmup, onReady }: Props) {
  const [state, setState] = useState<LoadProgress>({
    pct: 0,
    label: 'INITIALIZING ENGINE...',
    loadedCount: 0,
    totalCount: 1,
    loadedMB: 0,
  })
  const warmupRef = useRef(onWarmup)
  const readyRef = useRef(onReady)
  warmupRef.current = onWarmup
  readyRef.current = onReady

  useEffect(() => {
    let alive = true
    void preloadEntireGame(
      (p) => {
        if (alive) setState(p)
      },
      () => warmupRef.current?.() ?? Promise.resolve(),
    ).then(() => {
      if (alive) readyRef.current()
    })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="esports-ui fixed inset-0 z-50 flex h-screen w-screen flex-col justify-between overflow-hidden bg-[#0F1923] text-[#ECE8E1] select-none">
      {/* Subtle tactical diagonal grid background */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(255, 70, 85, 0.10) 0%, rgba(15, 25, 35, 0.96) 62%), linear-gradient(120deg, #0F1923 0%, #132130 50%, #0F1923 100%)',
        }}
      />
      <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-15">
        <div className="absolute left-[22%] top-[-10%] h-[120%] w-px rotate-[18deg] bg-[#ECE8E1]/30" />
        <div className="absolute right-[22%] top-[-10%] h-[120%] w-px rotate-[18deg] bg-[#FF4655]/50" />
      </div>

      {/* Top Status Strip */}
      <header className="relative z-10 flex h-12 items-center justify-between border-b border-[#ECE8E1]/14 px-8">
        <span className="mono text-[11px] font-bold uppercase tracking-[0.22em] text-[#ECE8E1]/70">
          MESHY STRIKE // 5V5 TACTICAL HERO SHOOTER
        </span>
        <span className="mono text-[11px] font-bold uppercase tracking-[0.22em] text-[#FF4655]">
          CLOUDFLARE EDGE + SUPABASE
        </span>
      </header>

      {/* Center Brand + Real Progress Readout */}
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-col items-center px-8 text-center">
        <div className="flex items-center gap-4">
          <MeshyEmblem />
          <h1 className="display text-6xl font-extrabold uppercase tracking-[0.06em] text-[#ECE8E1] sm:text-7xl">
            MESHY <span className="text-[#FF4655]">STRIKE</span>
          </h1>
        </div>

        <p className="mono mt-3 text-xs font-semibold uppercase tracking-[0.26em] text-[#ECE8E1]/55">
          DOWNLOADING 3D ARENA · HEROES · WEAPONS · PROPS · AUDIO
        </p>

        {/* Real Progress Bar */}
        <div className="mt-10 w-full">
          <div className="mb-2.5 flex items-end justify-between">
            <span className="mono truncate pr-4 text-xs font-bold uppercase tracking-[0.18em] text-[#ECE8E1]/85">
              {state.label}
            </span>
            <span className="display text-4xl font-extrabold tabular-nums leading-none text-[#ECE8E1]">
              {state.pct}
              <span className="text-xl text-[#FF4655]">%</span>
            </span>
          </div>

          <div className="h-[6px] w-full border border-[#ECE8E1]/15 bg-[#162331]">
            <div
              className="h-full bg-[#FF4655] transition-[width] duration-150"
              style={{ width: `${state.pct}%` }}
            />
          </div>

          <div className="mono mt-3 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.18em] text-[#ECE8E1]/55">
            <span>
              ASSETS: {state.loadedCount} / {state.totalCount}
            </span>
            <span>
              DOWNLOADED: {state.loadedMB.toFixed(1)} MB
            </span>
          </div>
        </div>
      </main>

      {/* Bottom Footer */}
      <footer className="relative z-10 flex h-10 items-center justify-between border-t border-[#ECE8E1]/14 px-8 text-[10px] font-bold uppercase tracking-[0.22em] text-[#ECE8E1]/55">
        <span>TECH OUTPOST // 10-PLAYER ONLINE PVP</span>
        <span>MADE WITH MESHY</span>
      </footer>
    </div>
  )
}
