import { useState } from 'react'
import { LogIn, LogOut, UserPlus, X } from 'lucide-react'
import { signInCloud, signOut, signUpCloud, type UserAccount } from '@/lib/account'
import { Avatar } from './Avatar'

interface Props {
  account: UserAccount | null
  onClose: () => void
}

export function AccountModal({ account, onClose }: Props) {
  const [mode, setMode] = useState<'signup' | 'signin'>('signup')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  const [busy, setBusy] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    setBusy(true)
    try {
      if (mode === 'signup') {
        const res = await signUpCloud(username, email, password)
        if (!res.ok) setError(res.error)
        else onClose()
      } else {
        const res = await signInCloud(email, password)
        if (!res.ok) setError(res.error)
        else onClose()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070b12]/80 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-label="Player Account">
      <div className="tac-panel relative w-full max-w-md overflow-hidden rounded-2xl p-6 shadow-2xl">
        <div className="spectral absolute inset-x-0 top-0 h-[3px]" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="mono text-[10px] font-bold uppercase tracking-[0.2em] text-amber-400">MESHY STRIKE // ACCOUNT</p>
            <h2 className="display mt-1 text-2xl font-extrabold uppercase tracking-wide text-white">
              {account ? 'Operator Profile' : mode === 'signup' ? 'Create Account' : 'Sign In'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white/75 hover:border-amber-400/60 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        {account ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5">
              <Avatar seed={account.username} size={48} />
              <div className="min-w-0 flex-1">
                <p className="display truncate text-lg font-extrabold uppercase text-white">{account.username}</p>
                <p className="truncate text-xs text-white/60">{account.email}</p>
              </div>
              <span className="mono rounded-lg bg-amber-400/15 px-2.5 py-1 text-xs font-bold text-amber-300">
                {account.credits} CR
              </span>
            </div>
            <p className="text-xs text-[var(--muted)]">
              {account.cloud
                ? 'Your callsign, stats, credits, and match history are synced to Supabase Cloud.'
                : 'Your stats, credits, and unlocked cosmetics are saved under this account on this browser.'}
            </p>
            <button
              type="button"
              onClick={() => {
                signOut()
                onClose()
              }}
              className="btn-ghost flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-rose-300 hover:border-rose-400/50"
            >
              <LogOut size={15} /> Sign Out
            </button>
          </div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-white/5 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('signup')
                  setError(null)
                }}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${
                  mode === 'signup' ? 'bg-amber-400 text-black' : 'text-white/70 hover:text-white'
                }`}
              >
                <UserPlus size={14} /> Sign Up
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signin')
                  setError(null)
                }}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${
                  mode === 'signin' ? 'bg-amber-400 text-black' : 'text-white/70 hover:text-white'
                }`}
              >
                <LogIn size={14} /> Sign In
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              {mode === 'signup' && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-white/70">Username (Callsign)</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={16}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. NovaStrike"
                    className="min-h-[44px] w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-white/35 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-white/70">
                  {mode === 'signup' ? 'Email' : 'Email or Username'}
                </label>
                <input
                  type={mode === 'signup' ? 'email' : 'text'}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={mode === 'signup' ? 'player@example.com' : 'Email or username'}
                  className="min-h-[44px] w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-white/35 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-white/70">Password</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="min-h-[44px] w-full rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-white/35 focus:border-amber-400 focus:outline-none"
                />
              </div>

              {error && (
                <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
                  {error}
                </p>
              )}

              <button type="submit" className="btn-deploy tac-clip-sm flex min-h-[48px] w-full items-center justify-center gap-2 text-sm font-black uppercase tracking-widest">
                {mode === 'signup' ? 'Create Free Account (+500 CR)' : 'Sign In & Play'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
