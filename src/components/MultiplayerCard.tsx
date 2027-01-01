import { useState } from 'react'
import { Globe, KeyRound, Loader2, Plus, UserPlus, Users } from 'lucide-react'
import type { UserAccount } from '@/lib/account'
import { Avatar } from './Avatar'

export type OnlineKind = 'global' | 'create' | 'join'

interface Props {
  busy: boolean
  error: string | null
  account: UserAccount | null
  onOpenAccount: () => void
  onPlay: (kind: OnlineKind, code?: string) => void
}

/** Online play: open matchmaking or a private room with a four-letter code. */
export function MultiplayerCard({ busy, error, account, onOpenAccount, onPlay }: Props) {
  const [code, setCode] = useState('')
  const play = (kind: OnlineKind) => onPlay(kind, code)

  return (
    <section className="glass rounded-3xl p-6 shadow-2xl" aria-labelledby="online-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="online-title" className="display flex items-center gap-2 text-2xl font-semibold">
            <Users size={20} className="text-[var(--accent)]" /> Play Online
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Free-for-all deathmatch for up to 8 players. First to 15 eliminations wins.</p>
        </div>
      </div>

      {account ? (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2">
          <Avatar seed={account.username} size={32} />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--subtle)]">Playing as</p>
            <p className="display truncate text-sm font-bold uppercase text-white">{account.username}</p>
          </div>
        </div>
      ) : (
        <button type="button" onClick={onOpenAccount} className="btn-primary mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl text-sm">
          <UserPlus size={16} /> Sign In / Create Account to Play Online
        </button>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" disabled={busy || !account} onClick={() => play('global')} className="btn-ghost flex min-h-[48px] items-center justify-center gap-2 rounded-2xl text-sm">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Globe size={16} />} Global match
        </button>
        <button type="button" disabled={busy || !account} onClick={() => play('create')} className="btn-ghost flex min-h-[48px] items-center justify-center gap-2 rounded-2xl text-sm">
          <Plus size={16} /> Create room
        </button>
      </div>

      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (code.length === 4) play('join')
        }}
      >
        <div className="relative flex-1">
          <KeyRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--subtle)]" />
          <input
            aria-label="Room code"
            value={code}
            maxLength={4}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            placeholder="ROOM CODE"
            autoComplete="off"
            className="mono min-h-[48px] w-full rounded-xl border border-white/15 bg-white/5 pl-9 pr-3 text-sm uppercase tracking-[0.2em] text-[var(--ink)] placeholder:tracking-normal placeholder:text-[var(--subtle)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>
        <button type="submit" disabled={busy || !account || code.length !== 4} className="btn-ghost min-h-[48px] rounded-2xl px-5 text-sm">
          Join
        </button>
      </form>

      {error && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{error}</p>}
    </section>
  )
}
