import { useState } from 'react'
import { Globe, KeyRound, Loader2, Plus, Users } from 'lucide-react'
import type { UserAccount } from '@/lib/account'

export type OnlineKind = 'global' | 'create' | 'join'

interface Props {
  busy: boolean
  error: string | null
  account: UserAccount | null
  callsign?: string
  onOpenAccount: () => void
  onPlay: (kind: OnlineKind, code?: string) => void
}

/** Online multiplayer panel: Global Quick Match or 4-letter Private Squad Room (up to 10 players). */
export function MultiplayerCard({ busy, error, account, callsign, onOpenAccount, onPlay }: Props) {
  const [code, setCode] = useState('')
  const play = (kind: OnlineKind) => onPlay(kind, code)
  const displayName = account?.username || callsign || 'OPERATOR'

  return (
    <section className="space-y-4" aria-labelledby="online-title">
      <div>
        <h3 id="online-title" className="display flex items-center gap-2 text-2xl font-extrabold uppercase tracking-[0.04em] text-[#ECE8E1]">
          <Users size={18} className="text-[#FF4655]" /> LIVE ARENA PVP
        </h3>
        <p className="mono mt-1 text-[11px] uppercase tracking-[0.12em] text-[#ECE8E1]/60">
          REAL-TIME MULTIPLAYER · UP TO 10 PLAYERS PER ROOM · FIRST TO 15 KILLS
        </p>
      </div>

      <div className="flex items-center justify-between border border-[#ECE8E1]/15 bg-[#152230]/80 px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="mono text-[9px] font-bold uppercase tracking-[0.18em] text-[#ECE8E1]/50">DEPLOYING AS</p>
          <p className="display truncate text-lg font-extrabold uppercase tracking-[0.04em] text-[#ECE8E1]">
            {displayName}
          </p>
        </div>
        {!account && (
          <button
            type="button"
            onClick={onOpenAccount}
            className="mono border border-[#ECE8E1]/30 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#ECE8E1]/80 hover:border-[#FF4655] hover:text-[#ECE8E1]"
          >
            SIGN IN
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => play('global')}
          className="display flex h-12 w-full items-center justify-center gap-2 bg-[#FF4655] text-xl font-extrabold uppercase tracking-[0.08em] text-[#ECE8E1] transition-colors hover:bg-[#ff5b69] disabled:opacity-50"
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Globe size={16} />}
          GLOBAL QUICK MATCH
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => play('create')}
          className="display flex h-11 w-full items-center justify-center gap-2 border border-[#ECE8E1]/35 bg-[#152230]/70 text-lg font-bold uppercase tracking-[0.08em] text-[#ECE8E1] transition-colors hover:border-[#ECE8E1] hover:bg-[#ECE8E1]/10 disabled:opacity-50"
        >
          <Plus size={16} /> CREATE PRIVATE ROOM
        </button>
      </div>

      <form
        className="flex gap-2 pt-1"
        onSubmit={(e) => {
          e.preventDefault()
          if (code.length === 4) play('join')
        }}
      >
        <div className="relative flex-1">
          <KeyRound size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#ECE8E1]/45" />
          <input
            aria-label="Room code"
            value={code}
            maxLength={4}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            placeholder="4-LETTER CODE"
            autoComplete="off"
            className="mono h-11 w-full border border-[#ECE8E1]/25 bg-[#152230]/85 pl-9 pr-3 text-xs font-bold uppercase tracking-[0.22em] text-[#ECE8E1] placeholder:tracking-[0.12em] placeholder:text-[#ECE8E1]/35 focus:border-[#FF4655] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={busy || code.length !== 4}
          className="display h-11 border border-[#FF4655] bg-[#FF4655]/15 px-5 text-lg font-extrabold uppercase tracking-[0.08em] text-[#ECE8E1] transition-colors hover:bg-[#FF4655] disabled:opacity-40"
        >
          JOIN
        </button>
      </form>

      {error && (
        <p role="alert" className="mono border-l-2 border-[#FF4655] bg-[#FF4655]/10 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.1em] text-[#FF4655]">
          {error}
        </p>
      )}
    </section>
  )
}
