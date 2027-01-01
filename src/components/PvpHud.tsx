import { useEffect, useState } from 'react'
import { Check, Copy, Crown, LogOut } from 'lucide-react'
import type { PvpSnapshot } from '@/game/types'

function mmss(sec: number) {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
}

function Board({ snap, limit }: { snap: PvpSnapshot; limit?: number }) {
  const rows = limit ? snap.scores.slice(0, limit) : snap.scores
  return (
    <table className="w-full text-sm tabular-nums">
      <thead>
        <tr className="text-left text-[10px] uppercase tracking-[0.1em] text-[var(--subtle)]">
          <th className="pb-1 pr-4 font-semibold">Player</th>
          <th className="pb-1 pr-3 text-right font-semibold">K</th>
          <th className="pb-1 text-right font-semibold">D</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.id} className={r.id === snap.myId ? 'text-[var(--accent)]' : ''}>
            <td className="py-0.5 pr-4">
              <span className="mono mr-2 text-xs text-[var(--subtle)]">{i + 1}</span>
              {r.name}
            </td>
            <td className="py-0.5 pr-3 text-right">{r.kills}</td>
            <td className="py-0.5 text-right">{r.deaths}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Online match overlay: room tag, clock, live scoreboard, death screen and final results. */
export function PvpHud({ snap, onLeave }: { snap: PvpSnapshot; onLeave: () => void }) {
  const [board, setBoard] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault()
        setBoard(true)
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Tab') setBoard(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  const copy = () => {
    void navigator.clipboard?.writeText(snap.code).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <>
      <div className="absolute left-1/2 top-4 -translate-x-1/2">
        <div className="glass flex items-center gap-5 rounded-2xl px-5 py-2.5">
          <div className="text-center">
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--subtle)]">{snap.global ? 'Global' : 'Room'}</p>
            {snap.global ? (
              <p className="display text-lg font-semibold">Open</p>
            ) : (
              <button type="button" onClick={copy} className="pointer-events-auto mono flex items-center gap-1.5 text-lg font-semibold tracking-widest" aria-label="Copy room code">
                {snap.code}
                {copied ? <Check size={14} className="text-[var(--success)]" /> : <Copy size={14} className="text-[var(--subtle)]" />}
              </button>
            )}
          </div>
          <div className="text-center">
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--subtle)]">Time</p>
            <p className={`display text-2xl font-semibold tabular-nums ${snap.secondsLeft < 30 ? 'text-[var(--danger)]' : ''}`}>{mmss(snap.secondsLeft)}</p>
          </div>
          <div className="text-center">
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--subtle)]">First to</p>
            <p className="display text-lg font-semibold tabular-nums">{snap.killLimit}</p>
          </div>
        </div>
      </div>

      <div className="absolute left-4 top-4 w-52">
        <div className="glass rounded-2xl px-4 py-3">
          <Board snap={snap} limit={5} />
          <p className="mt-2 text-[10px] uppercase tracking-[0.1em] text-[var(--subtle)]">Hold Tab for full board</p>
        </div>
      </div>

      {board && !snap.ended && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0d1b2f]/50 p-4">
          <div className="glass w-full max-w-sm rounded-3xl p-5">
            <h3 className="display mb-3 text-xl font-semibold">Scoreboard</h3>
            <Board snap={snap} />
          </div>
        </div>
      )}

      {snap.dead && !snap.ended && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[radial-gradient(circle,rgba(186,43,76,0.1),rgba(60,10,20,0.55))]">
          <p className="display text-4xl font-semibold">Eliminated</p>
          <p className="mt-1 text-[var(--muted)]">by {snap.killedBy}</p>
          <p className="display mt-4 text-5xl font-semibold tabular-nums text-[var(--accent)]">{Math.max(1, snap.respawnIn)}</p>
          <p className="text-xs uppercase tracking-[0.1em] text-[var(--subtle)]">Respawning</p>
        </div>
      )}

      {snap.ended && (
        <div className="pointer-events-auto absolute inset-0 flex items-center justify-center overflow-y-auto bg-[#0d1b2f]/80 p-4 backdrop-blur-md">
          <div className="glass w-full max-w-sm rounded-3xl p-6 shadow-2xl">
            <div className="spectral -mx-6 -mt-6 mb-5 h-[3px] rounded-t-3xl" />
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.1em] text-[var(--subtle)]">
              <Crown size={14} /> Match over
            </p>
            <h2 className="display text-4xl font-semibold">{snap.winnerIsMe ? 'You won' : `${snap.winnerName} wins`}</h2>
            <div className="mt-4 rounded-2xl bg-white/5 p-4">
              <Board snap={snap} />
            </div>
            <p className="mt-4 text-sm text-[var(--muted)]">Next match in <span className="mono tabular-nums">{snap.nextIn}</span>s. Click the screen to jump back in.</p>
            <button type="button" onClick={onLeave} className="btn-ghost mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl text-sm">
              <LogOut size={16} /> Leave match
            </button>
          </div>
        </div>
      )}
    </>
  )
}
