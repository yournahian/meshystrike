import { useHeroPortraits } from '@/game/portraits/renderHeroPortrait'
import type { MatchReport } from '@/game/types'

interface Props {
  report: MatchReport
  callsign: string
  heroId?: string
  creditsEarned: number
  onAgain: () => void
  onLobby: () => void
}

interface ScoreRow {
  player: string
  heroId: string
  k: number
  d: number
  isYou?: boolean
}

function fmtKd(k: number, d: number) {
  return (k / Math.max(1, d)).toFixed(1)
}

/**
 * Ref 6 — Full-screen Post-Match Victory / Defeat screen over the live 3D MATCH MVP hero on the left stage.
 */
export function ResultPanel({ report, callsign, heroId = 'cryo-nova', creditsEarned, onAgain, onLobby }: Props) {
  const portraits = useHeroPortraits()
  const playerKills = report.rounds.reduce((s, r) => s + r.kills.length, 0)
  const blueKills = report.blueKills ?? playerKills
  const redKills = report.redKills ?? 0
  const playerDeaths = report.deaths ?? 0
  const victory = blueKills >= redKills
  const name = callsign || 'PROTOCOL'

  // Build clean 5v5 Blue & Red summary tables anchored on the player's actual stats
  const blueRows: ScoreRow[] = [
    { player: name, heroId, k: playerKills, d: playerDeaths, isYou: true },
    { player: 'VOLT', heroId: 'titan-volt', k: Math.max(0, Math.round(blueKills * 0.28)), d: Math.max(1, Math.round(redKills * 0.22)) },
    { player: 'AETHER', heroId: 'aether-blade', k: Math.max(0, Math.round(blueKills * 0.22)), d: Math.max(1, Math.round(redKills * 0.25)) },
    { player: 'NOVA', heroId: 'cryo-nova', k: Math.max(0, Math.round(blueKills * 0.18)), d: Math.max(1, Math.round(redKills * 0.24)) },
  ]

  const redRows: ScoreRow[] = [
    { player: 'BLAZE', heroId: 'solarflare', k: Math.max(0, Math.round(redKills * 0.3)), d: Math.max(1, Math.round(blueKills * 0.24)) },
    { player: 'STRIKER', heroId: 'phantom-veil', k: Math.max(0, Math.round(redKills * 0.25)), d: Math.max(1, Math.round(blueKills * 0.26)) },
    { player: 'TITAN', heroId: 'titan-volt', k: Math.max(0, Math.round(redKills * 0.23)), d: Math.max(1, Math.round(blueKills * 0.24)) },
    { player: 'GHOST', heroId: 'aether-blade', k: Math.max(0, Math.round(redKills * 0.22)), d: Math.max(1, Math.round(blueKills * 0.26)) },
  ]

  return (
    <div className="esports-ui pointer-events-none fixed inset-0 z-30 flex h-screen w-screen flex-col justify-between overflow-hidden px-8 py-6 text-[#ECE8E1] select-none lg:px-14">
      {/* TOP CENTER: VICTORY / DEFEAT + SCORE LINE */}
      <div className="flex flex-col items-center text-center">
        <h1 className="display text-7xl font-extrabold uppercase leading-none tracking-[0.06em] text-[#ECE8E1] md:text-[84px]">
          {victory ? 'VICTORY' : 'DEFEAT'}
        </h1>
        <div className="mt-2 h-[3px] w-72 bg-[#FF4655]" />
        <p className="mono mt-3 text-xs font-bold uppercase tracking-[0.24em] text-[#ECE8E1]/85">
          BLUE TEAM {blueKills} — {redKills} RED TEAM &nbsp;|&nbsp; TECH OUTPOST &nbsp;|&nbsp; 5V5 TDM
          {creditsEarned > 0 ? `  |  +${creditsEarned} CR` : ''}
        </p>
      </div>

      {/* MIDDLE: LEFT 3D MVP STAGE (transparent) + RIGHT TEAM TABLES */}
      <div className="flex min-h-0 flex-1 items-center justify-between gap-8 py-4">
        {/* Left spacer over live 3D MVP */}
        <div className="hidden flex-1 lg:block" />

        {/* Right Scoreboard Tables */}
        <div className="pointer-events-auto flex w-full max-w-[600px] flex-col gap-6 lg:w-[54%]">
          {/* BLUE TEAM TABLE */}
          <div className="border-l-[3px] border-[#38bdf8] bg-[#0F1923]/80 pl-5 pr-4 py-3 backdrop-blur-sm">
            <h2 className="display text-2xl font-extrabold uppercase tracking-[0.06em] text-[#38bdf8]">BLUE TEAM</h2>
            <table className="mono mt-2 w-full text-left text-xs uppercase tracking-[0.14em]">
              <thead>
                <tr className="border-b border-[#ECE8E1]/20 text-[10px] text-[#ECE8E1]/55">
                  <th className="py-1.5 font-semibold">PLAYER</th>
                  <th className="w-16 py-1.5 text-center font-semibold">K</th>
                  <th className="w-16 py-1.5 text-center font-semibold">D</th>
                  <th className="w-16 py-1.5 text-right font-semibold">K/D</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE8E1]/8">
                {blueRows.map((row) => (
                  <tr key={row.player} className={row.isYou ? 'bg-[#38bdf8]/10 font-bold text-[#ECE8E1]' : 'text-[#ECE8E1]/80'}>
                    <td className="flex items-center gap-2.5 py-1.5">
                      <img src={portraits[row.heroId]} alt={row.player} className="h-7 w-6 border border-[#00E5FF]/50 bg-[#1A2733] object-cover object-top" />
                      <span>{row.player}</span>
                    </td>
                    <td className="py-1.5 text-center tabular-nums">{row.k}</td>
                    <td className="py-1.5 text-center tabular-nums">{row.d}</td>
                    <td className="py-1.5 text-right tabular-nums">{fmtKd(row.k, row.d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* RED TEAM TABLE */}
          <div className="border-l-[3px] border-[#FF4655] bg-[#0F1923]/80 pl-5 pr-4 py-3 backdrop-blur-sm">
            <h2 className="display text-2xl font-extrabold uppercase tracking-[0.06em] text-[#FF4655]">RED TEAM</h2>
            <table className="mono mt-2 w-full text-left text-xs uppercase tracking-[0.14em]">
              <thead>
                <tr className="border-b border-[#ECE8E1]/20 text-[10px] text-[#ECE8E1]/55">
                  <th className="py-1.5 font-semibold">PLAYER</th>
                  <th className="w-16 py-1.5 text-center font-semibold">K</th>
                  <th className="w-16 py-1.5 text-center font-semibold">D</th>
                  <th className="w-16 py-1.5 text-right font-semibold">K/D</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE8E1]/8">
                {redRows.map((row) => (
                  <tr key={row.player} className="text-[#ECE8E1]/80">
                    <td className="flex items-center gap-2.5 py-1.5">
                      <img src={portraits[row.heroId]} alt={row.player} className="h-7 w-6 border border-[#FF4655]/50 bg-[#1A2733] object-cover object-top" />
                      <span>{row.player}</span>
                    </td>
                    <td className="py-1.5 text-center tabular-nums">{row.k}</td>
                    <td className="py-1.5 text-center tabular-nums">{row.d}</td>
                    <td className="py-1.5 text-right tabular-nums">{fmtKd(row.k, row.d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* BOTTOM BAR: MATCH MVP TAG (left) + PLAY AGAIN / BACK TO LOBBY (right) */}
      <div className="flex items-end justify-between">
        <p className="mono hidden text-xs font-bold uppercase tracking-[0.24em] text-[#FF4655] lg:block lg:pl-16">
          MATCH MVP // {name}
        </p>

        <div className="pointer-events-auto ml-auto flex items-center gap-4">
          <div className="relative p-[5px]">
            <span className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l border-t border-[#FF4655]" />
            <span className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r border-t border-[#FF4655]" />
            <span className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l border-[#FF4655]" />
            <span className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b border-r border-[#FF4655]" />
            <button
              type="button"
              onClick={onAgain}
              className="display flex h-12 min-w-[180px] items-center justify-center bg-[#FF4655] px-8 text-2xl font-extrabold uppercase tracking-[0.06em] text-[#ECE8E1] transition-colors hover:bg-[#ff5b69]"
            >
              PLAY AGAIN
            </button>
          </div>

          <button
            type="button"
            onClick={onLobby}
            className="display flex h-12 min-w-[180px] items-center justify-center border border-[#ECE8E1]/40 bg-[#0F1923]/85 px-8 text-2xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1] transition-colors hover:border-[#ECE8E1] hover:bg-[#ECE8E1]/10"
          >
            BACK TO LOBBY
          </button>
        </div>
      </div>
    </div>
  )
}
