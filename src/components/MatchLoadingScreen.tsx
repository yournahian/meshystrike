import { useEffect, useRef, useState } from 'react'
import { soundEngine } from '@/game/audio'
import { useHeroPortraits } from '@/game/portraits/renderHeroPortrait'
import { preloadMatchAssets } from '@/game/preloader'
import { CHARACTERS, type CharacterDef } from '@/lib/charactersRegistry'

interface Props {
  callsign: string
  playerHero: CharacterDef
  onWarmup?: () => Promise<void>
  onComplete: () => void
}

interface RosterSlot {
  name: string
  role: string
  heroId: string
  isPlayer?: boolean
}

const BLUE_BOTS = ['AETHER', 'VOLT', 'NOVA', 'FLARE']
const RED_BOTS = ['REX', 'BLAZE', 'ECHO', 'TITAN', 'GHOST']

/**
 * Real preloading VS Matchmaking screen:
 * Slides Blue team in from left and Red team in from right (60ms stagger), pulses VS once,
 * and reaches 100% ONLY after map, all heroes, weapons, 20 props, audio, and shader warmup finish.
 */
export function MatchLoadingScreen({ callsign, playerHero, onWarmup, onComplete }: Props) {
  const [progress, setProgress] = useState(0)
  const [statusLabel, setStatusLabel] = useState('INITIALIZING ARENA...')
  const [entered, setEntered] = useState(false)
  const [vsPulse, setVsPulse] = useState(false)
  const portraits = useHeroPortraits()
  const onWarmupRef = useRef(onWarmup)
  const onCompleteRef = useRef(onComplete)
  onWarmupRef.current = onWarmup
  onCompleteRef.current = onComplete

  useEffect(() => {
    const t1 = window.setTimeout(() => setEntered(true), 40)
    const t2 = window.setTimeout(() => setVsPulse(true), 420)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [])

  useEffect(() => {
    let alive = true
    let beepStage = 0

    soundEngine.matchFound()
    soundEngine.fadeOutMusic(0.8)

    void preloadMatchAssets(
      (pct, label) => {
        if (!alive) return
        setProgress(pct)
        setStatusLabel(label)
        if (pct >= 55 && beepStage < 1) {
          beepStage = 1
          soundEngine.countdownTick(false)
        } else if (pct >= 80 && beepStage < 2) {
          beepStage = 2
          soundEngine.countdownTick(false)
        } else if (pct >= 96 && beepStage < 3) {
          beepStage = 3
          soundEngine.countdownTick(false)
        }
      },
      () => onWarmupRef.current?.() ?? Promise.resolve(),
    ).then(() => {
      if (!alive) return
      window.setTimeout(() => {
        if (alive) onCompleteRef.current()
      }, 200)
    })

    return () => {
      alive = false
    }
  }, [])

  const otherHeroes = CHARACTERS.filter((c) => c.id !== playerHero.id)
  const blueTeam: RosterSlot[] = [
    { name: callsign || 'PROTOCOL', role: playerHero.role, heroId: playerHero.id, isPlayer: true },
    ...BLUE_BOTS.map((name, i) => {
      const h = otherHeroes[i % otherHeroes.length]
      return { name, role: h.role, heroId: h.id }
    }),
  ]

  const redTeam: RosterSlot[] = RED_BOTS.map((name, i) => {
    const h = CHARACTERS[(i + 1) % CHARACTERS.length]
    return { name, role: h.role, heroId: h.id }
  })

  return (
    <div className="esports-ui safe-area fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col justify-between overflow-hidden bg-[#0F1923] text-[#ECE8E1] select-none">
      {/* Darkened Diagonal Tech Outpost Atmospheric Backdrop */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(45, 78, 108, 0.30) 0%, rgba(15, 25, 35, 0.94) 68%), linear-gradient(116deg, rgba(15,25,35,0.96) 0%, rgba(15,25,35,0.92) 45%, rgba(28,44,62,0.52) 45.2%, rgba(28,44,62,0.36) 55%, rgba(15,25,35,0.94) 55.2%, rgba(15,25,35,0.98) 100%)',
        }}
      />
      <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-20">
        <div className="absolute left-[46%] top-[-15%] h-[130%] w-px rotate-[24deg] bg-[#ECE8E1]/35" />
        <div className="absolute left-[54%] top-[-15%] h-[130%] w-px rotate-[24deg] bg-[#FF4655]/45" />
      </div>

      {/* Main 3-Column VS Layout (vertically centered, responsive on 740x360 & 844x390 landscape phones) */}
      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-between px-3 py-2 sm:px-8 sm:py-6 lg:px-14">
        {/* LEFT: BLUE TEAM */}
        <div className="flex w-[36%] max-w-[380px] flex-col sm:w-[33%]">
          <div className="mb-2 sm:mb-4">
            <h2 className="display text-xl font-extrabold uppercase tracking-[0.05em] text-[#ECE8E1] sm:text-4xl">BLUE TEAM</h2>
            <div className="mt-1 h-[2px] w-full bg-[#00E5FF] sm:mt-2" />
          </div>
          <div className="space-y-1 sm:space-y-[10px]">
            {blueTeam.map((m, i) => (
              <div
                key={m.name}
                style={{ transitionDelay: `${i * 60}ms` }}
                className={`flex h-[40px] items-center gap-2 border border-[#ECE8E1]/14 border-l-2 border-l-[#00E5FF] bg-[#162331]/85 pr-2 backdrop-blur-sm transition-all duration-300 sm:h-[64px] sm:gap-3.5 sm:pr-4 ${
                  entered ? 'translate-x-0 opacity-100' : '-translate-x-10 opacity-0'
                }`}
              >
                <div className="h-[40px] w-[36px] shrink-0 overflow-hidden bg-[#1A2733] sm:h-[64px] sm:w-[56px]">
                  <img
                    src={portraits[m.heroId]}
                    alt={m.name}
                    className="h-full w-full object-cover object-top"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <span className="display truncate text-base font-extrabold uppercase leading-none tracking-[0.04em] text-[#ECE8E1] sm:text-2xl">
                      {m.name}
                    </span>
                    {m.isPlayer && (
                      <span className="mono bg-[#00E5FF] px-1 py-0.5 text-[8px] font-bold uppercase text-[#0F1923] sm:px-1.5 sm:text-[9px]">
                        YOU
                      </span>
                    )}
                  </div>
                  <p className="mono mt-0.5 truncate text-[8px] uppercase tracking-[0.14em] text-[#ECE8E1]/55 sm:mt-1 sm:text-[10px]">
                    {m.role}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CENTER: TECH OUTPOST | VS | 5V5 TDM // 05:00 */}
        <div className="flex flex-col items-center justify-center px-2 text-center sm:px-4">
          <p className="display text-lg font-extrabold uppercase tracking-[0.1em] text-[#ECE8E1] sm:text-3xl md:text-4xl">
            TECH OUTPOST
          </p>
          <div className="my-2 flex items-center gap-3 sm:my-4 sm:gap-6">
            <span className="h-12 w-[2px] bg-[#00E5FF] sm:h-24 sm:w-[3px]" />
            <span
              className={`display text-5xl font-extrabold leading-none tracking-[0.04em] text-[#ECE8E1] transition-transform duration-300 sm:text-[96px] md:text-[116px] ${
                vsPulse ? 'scale-100' : 'scale-110'
              }`}
            >
              VS
            </span>
            <span className="h-12 w-[2px] bg-[#FF4655] sm:h-24 sm:w-[3px]" />
          </div>
          <p className="mono text-[9px] font-bold uppercase tracking-[0.2em] text-[#ECE8E1]/80 sm:text-xs sm:tracking-[0.26em]">
            5V5 TDM // 05:00
          </p>
        </div>

        {/* RIGHT: RED TEAM */}
        <div className="flex w-[36%] max-w-[380px] flex-col sm:w-[33%]">
          <div className="mb-2 text-right sm:mb-4">
            <h2 className="display text-xl font-extrabold uppercase tracking-[0.05em] text-[#FF4655] sm:text-4xl">RED TEAM</h2>
            <div className="mt-1 h-[2px] w-full bg-[#FF4655] sm:mt-2" />
          </div>
          <div className="space-y-1 sm:space-y-[10px]">
            {redTeam.map((m, i) => (
              <div
                key={m.name}
                style={{ transitionDelay: `${i * 60}ms` }}
                className={`flex h-[40px] flex-row-reverse items-center gap-2 border border-[#ECE8E1]/14 border-r-2 border-r-[#FF4655] bg-[#162331]/85 pl-2 text-right backdrop-blur-sm transition-all duration-300 sm:h-[64px] sm:gap-3.5 sm:pl-4 ${
                  entered ? 'translate-x-0 opacity-100' : 'translate-x-10 opacity-0'
                }`}
              >
                <div className="h-[40px] w-[36px] shrink-0 overflow-hidden bg-[#1A2733] sm:h-[64px] sm:w-[56px]">
                  <img
                    src={portraits[m.heroId]}
                    alt={m.name}
                    className="h-full w-full object-cover object-top"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="display block truncate text-base font-extrabold uppercase leading-none tracking-[0.04em] text-[#ECE8E1] sm:text-2xl">
                    {m.name}
                  </span>
                  <p className="mono mt-0.5 truncate text-[8px] uppercase tracking-[0.14em] text-[#ECE8E1]/55 sm:mt-1 sm:text-[10px]">
                    {m.role}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Thin #FF4655 Real Loading Progress Bar */}
      <div className="relative z-10 px-8 pb-7 lg:px-14">
        <div className="h-[5px] w-full bg-[#ECE8E1]/15">
          <div
            className="h-full bg-[#FF4655] transition-[width] duration-150"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mono mt-3 text-center text-xs font-bold uppercase tracking-[0.22em] text-[#ECE8E1]/85">
          {statusLabel} · {progress}%
        </p>
      </div>
    </div>
  )
}
