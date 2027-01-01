import { useState, type FormEvent } from 'react'
import { signInCloud, signUpCloud, useAccount } from '@/lib/account'
import { loadCallsign, saveCallsign } from '@/lib/settings'

interface Props {
  onEnter: (callsign: string) => void
}

function MeshyEmblem() {
  return (
    <svg viewBox="0 0 40 40" className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" aria-hidden="true">
      <polygon points="4,4 20,19 36,4 36,13 20,28 4,13" fill="#FF4655" />
      <polygon points="4,15 11,22 11,36 4,31" fill="#ECE8E1" />
      <polygon points="36,15 29,22 29,36 36,31" fill="#ECE8E1" />
      <polygon points="20,26 15,21 20,36 25,21" fill="#FF4655" />
    </svg>
  )
}

/**
 * Auth Screen:
 * - Mobile (< lg): COD Mobile-style full-screen 5-Hero Squad Key Art with compact bottom-docked login bar/modal
 * - Desktop (lg+): Sharp Valorant split screen (left 5-Hero key art + right auth panel)
 */
export function AuthScreen({ onEnter }: Props) {
  const account = useAccount()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [mobileFormOpen, setMobileFormOpen] = useState(false)
  const [callsign, setCallsign] = useState(() => loadCallsign() || '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setError('')
    setNotice('')
    setSubmitting(true)
    try {
      if (mode === 'signup') {
        const res = await signUpCloud(callsign, email, password)
        if (!res.ok) {
          setError(res.error)
          return
        }
        saveCallsign(res.account.username)
        if (res.needsConfirm) {
          setNotice('ACCOUNT CREATED — CHECK YOUR EMAIL TO CONFIRM, OR PLAY AS GUEST.')
          return
        }
        onEnter(res.account.username)
      } else {
        const res = await signInCloud(email, password)
        if (!res.ok) {
          setError(res.error)
          return
        }
        saveCallsign(res.account.username)
        onEnter(res.account.username)
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleGuest = () => {
    const guestName = callsign.trim().toUpperCase() || 'PROTOCOL'
    saveCallsign(guestName)
    onEnter(guestName)
  }

  return (
    <div className="esports-ui safe-area fixed inset-0 z-30 flex h-[100dvh] w-screen flex-col justify-between overflow-hidden bg-[#0F1923] text-[#ECE8E1] select-none">
      {/* Main Area: Full-bleed COD Mobile Key Art on Mobile (< lg), Split on Desktop (lg+) */}
      <div className="relative flex min-h-0 flex-1">
        {/* Top-left Brand */}
        <div className="pointer-events-none absolute left-4 top-3 z-20 flex items-center gap-2.5 sm:left-7 sm:top-6 sm:gap-3">
          <MeshyEmblem />
          <span className="display text-xl font-extrabold uppercase tracking-[0.06em] text-[#ECE8E1] drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] sm:text-2xl">
            MESHY STRIKE
          </span>
        </div>

        {/* 5-Hero AAA Squad Key-Art Showcase (100% full-bleed on phones, left showcase on desktop) */}
        <div className="relative flex-1 overflow-hidden bg-[#0F1923]">
          <img
            src="/images/auth-squad-keyart.jpg"
            alt="Meshy Strike 5-Hero Squad: Solarflare, Phantom Veil, Titan Volt, Aether Blade, Cryo Nova"
            className="h-full w-full object-cover object-center"
          />
          {/* Subtle top/bottom vignette (plus right fade on desktop) */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(15,25,35,0.55) 0%, rgba(15,25,35,0.0) 22%, rgba(15,25,35,0.0) 58%, rgba(15,25,35,0.92) 100%)',
            }}
          />
          <div
            className="pointer-events-none absolute inset-0 hidden lg:block"
            style={{
              background:
                'linear-gradient(90deg, rgba(15,25,35,0.22) 0%, rgba(15,25,35,0.0) 45%, rgba(15,25,35,0.85) 92%, #0F1923 100%)',
            }}
          />

          {/* Desktop Bottom-left Squad Roster Lineup Tag */}
          <div className="pointer-events-none absolute bottom-6 left-7 z-10 hidden border-l-2 border-[#FF4655] pl-3.5 lg:block">
            <p className="mono text-[10px] font-bold uppercase tracking-[0.26em] text-[#FF4655]">
              5V5 TACTICAL HERO ARENA // FULL SQUAD
            </p>
            <p className="mono mt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#ECE8E1]/85">
              SOLARFLARE · PHANTOM VEIL · TITAN VOLT · AETHER BLADE · CRYO NOVA
            </p>
          </div>

          {/* ─── MOBILE COD-MOBILE STYLE BOTTOM LOGIN DOCK (< lg) ─── */}
          <div className="absolute inset-x-0 bottom-3 z-20 flex flex-col items-center px-4 lg:hidden">
            {!mobileFormOpen ? (
              <div className="flex w-full max-w-xl flex-col items-center gap-2.5">
                {account?.cloud && (
                  <button
                    type="button"
                    onClick={() => {
                      saveCallsign(account.username)
                      onEnter(account.username)
                    }}
                    className="mono flex h-11 w-full max-w-md items-center justify-between border border-[#FF4655] bg-[#0F1923]/88 px-4 text-xs font-bold uppercase tracking-[0.14em] text-[#ECE8E1] backdrop-blur-md"
                  >
                    <span>CONTINUE AS {account.username}</span>
                    <span className="text-[#FF4655]">CLOUD SYNC ✓</span>
                  </button>
                )}

                <div className="flex w-full items-center justify-center gap-3">
                  {/* Guest Button */}
                  <button
                    type="button"
                    onClick={handleGuest}
                    className="display flex h-12 min-w-[130px] flex-1 max-w-[180px] items-center justify-center border border-[#ECE8E1]/50 bg-[#0F1923]/80 px-4 text-xl font-bold uppercase tracking-[0.08em] text-[#ECE8E1] backdrop-blur-md active:border-[#ECE8E1] active:bg-[#ECE8E1]/15"
                  >
                    GUEST
                  </button>

                  {/* Primary Sign In CTA (COD Mobile style center-right red button) */}
                  <div className="relative flex-1 max-w-[220px] p-[4px]">
                    <span className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l border-t border-[#ECE8E1]/90" />
                    <span className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r border-t border-[#ECE8E1]/90" />
                    <span className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l border-[#ECE8E1]/90" />
                    <span className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b border-r border-[#ECE8E1]/90" />
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin')
                        setMobileFormOpen(true)
                      }}
                      className="display flex h-12 w-full items-center justify-center bg-[#FF4655] px-5 text-2xl font-extrabold uppercase tracking-[0.08em] text-[#ECE8E1] active:bg-[#ff5b69]"
                    >
                      SIGN IN
                    </button>
                  </div>

                  {/* Create Account Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup')
                      setMobileFormOpen(true)
                    }}
                    className="display flex h-12 min-w-[140px] flex-1 max-w-[190px] items-center justify-center border border-[#FF4655]/70 bg-[#0F1923]/80 px-4 text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1] backdrop-blur-md active:bg-[#FF4655]/25"
                  >
                    REGISTER
                  </button>
                </div>
              </div>
            ) : (
              /* Compact Modal Overlay when user taps SIGN IN / REGISTER on mobile */
              <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0F1923]/82 px-4 backdrop-blur-md">
                <div className="w-full max-w-md border border-[#ECE8E1]/20 bg-[#0F1923] p-4 shadow-2xl">
                  <div className="mb-3 flex items-center justify-between border-b border-[#ECE8E1]/15 pb-2">
                    <div className="flex items-center gap-5">
                      <button
                        type="button"
                        onClick={() => { setMode('signin'); setError('') }}
                        className={`display relative pb-1 text-xl font-extrabold uppercase tracking-[0.06em] ${mode === 'signin' ? 'text-[#ECE8E1]' : 'text-[#ECE8E1]/45'}`}
                      >
                        SIGN IN
                        {mode === 'signin' && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FF4655]" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setMode('signup'); setError('') }}
                        className={`display relative pb-1 text-xl font-extrabold uppercase tracking-[0.06em] ${mode === 'signup' ? 'text-[#ECE8E1]' : 'text-[#ECE8E1]/45'}`}
                      >
                        CREATE ACCOUNT
                        {mode === 'signup' && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FF4655]" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileFormOpen(false)}
                      className="mono border border-[#ECE8E1]/25 px-2.5 py-1 text-[10px] font-bold text-[#ECE8E1]/75"
                    >
                      BACK
                    </button>
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      {mode === 'signup' && (
                        <input
                          type="text"
                          value={callsign}
                          onChange={(e) => setCallsign(e.target.value)}
                          placeholder="CALLSIGN"
                          maxLength={18}
                          required
                          className="mono col-span-2 h-10 w-full border border-[#ECE8E1]/35 bg-[#152230] px-3 text-xs uppercase tracking-[0.12em] text-[#ECE8E1] placeholder:text-[#ECE8E1]/40 focus:border-[#FF4655] focus:outline-none"
                        />
                      )}
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="EMAIL"
                        required
                        className="mono h-10 w-full border border-[#ECE8E1]/35 bg-[#152230] px-3 text-xs text-[#ECE8E1] placeholder:uppercase placeholder:text-[#ECE8E1]/40 focus:border-[#FF4655] focus:outline-none"
                      />
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="PASSWORD"
                        minLength={6}
                        required
                        className="mono h-10 w-full border border-[#ECE8E1]/35 bg-[#152230] px-3 text-xs text-[#ECE8E1] placeholder:uppercase placeholder:text-[#ECE8E1]/40 focus:border-[#FF4655] focus:outline-none"
                      />
                    </div>

                    {error && (
                      <p className="mono border-l-2 border-[#FF4655] bg-[#FF4655]/10 px-2.5 py-1 text-[10px] font-bold uppercase text-[#FF4655]">
                        {error}
                      </p>
                    )}
                    {notice && (
                      <p className="mono border-l-2 border-[#00E5FF] bg-[#00E5FF]/10 px-2.5 py-1 text-[10px] font-bold uppercase text-[#00E5FF]">
                        {notice}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="display flex h-11 w-full items-center justify-center bg-[#FF4655] text-2xl font-extrabold uppercase tracking-[0.06em] text-[#ECE8E1] disabled:opacity-60"
                    >
                      {submitting ? 'CONNECTING...' : mode === 'signin' ? 'ENTER ARENA' : 'CREATE & DEPLOY'}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ─── DESKTOP RIGHT AUTH COLUMN (lg+ UNCHANGED) ─── */}
        <div className="hidden w-[44%] max-w-[560px] flex-col justify-center border-l border-[#ECE8E1]/18 bg-[#0F1923]/92 px-12 backdrop-blur-md lg:flex">
          <div className="mx-auto w-full max-w-[380px]">
            {/* Tabs: SIGN IN | CREATE ACCOUNT */}
            <div className="mb-8 flex items-center gap-8 border-b border-[#ECE8E1]/14">
              <button
                type="button"
                onClick={() => {
                  setMode('signin')
                  setError('')
                }}
                className={`display relative pb-3 text-2xl font-extrabold uppercase tracking-[0.06em] transition-colors ${
                  mode === 'signin' ? 'text-[#ECE8E1]' : 'text-[#ECE8E1]/45 hover:text-[#ECE8E1]/80'
                }`}
              >
                SIGN IN
                {mode === 'signin' && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#FF4655]" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('signup')
                  setError('')
                }}
                className={`display relative pb-3 text-2xl font-extrabold uppercase tracking-[0.06em] transition-colors ${
                  mode === 'signup' ? 'text-[#ECE8E1]' : 'text-[#ECE8E1]/45 hover:text-[#ECE8E1]/80'
                }`}
              >
                CREATE ACCOUNT
                {mode === 'signup' && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#FF4655]" />}
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {account?.cloud && (
                <button
                  type="button"
                  onClick={() => {
                    saveCallsign(account.username)
                    onEnter(account.username)
                  }}
                  className="mono flex w-full items-center justify-between border border-[#FF4655]/60 bg-[#FF4655]/12 px-4 py-3 text-left text-xs font-bold uppercase tracking-[0.14em] text-[#ECE8E1] transition-colors hover:bg-[#FF4655]/22"
                >
                  <span>CONTINUE AS {account.username}</span>
                  <span className="text-[#FF4655]">CLOUD SYNC ✓</span>
                </button>
              )}

              {mode === 'signup' && (
                <div>
                  <input
                    type="text"
                    value={callsign}
                    onChange={(e) => setCallsign(e.target.value)}
                    placeholder="CALLSIGN"
                    maxLength={18}
                    required
                    className="mono h-12 w-full border border-[#ECE8E1]/35 bg-[#152230]/85 px-4 text-sm uppercase tracking-[0.14em] text-[#ECE8E1] placeholder:text-[#ECE8E1]/40 focus:border-[#FF4655] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="EMAIL"
                  required
                  className="mono h-12 w-full border border-[#ECE8E1]/35 bg-[#152230]/85 px-4 text-sm tracking-[0.1em] text-[#ECE8E1] placeholder:uppercase placeholder:text-[#ECE8E1]/40 focus:border-[#FF4655] focus:outline-none"
                />
              </div>

              <div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="PASSWORD"
                  minLength={6}
                  required
                  className="mono h-12 w-full border border-[#ECE8E1]/35 bg-[#152230]/85 px-4 text-sm tracking-[0.14em] text-[#ECE8E1] placeholder:uppercase placeholder:text-[#ECE8E1]/40 focus:border-[#FF4655] focus:outline-none"
                />
              </div>

              {error && (
                <p className="mono border-l-2 border-[#FF4655] bg-[#FF4655]/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#FF4655]">
                  {error}
                </p>
              )}

              {notice && (
                <p className="mono border-l-2 border-[#00E5FF] bg-[#00E5FF]/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#00E5FF]">
                  {notice}
                </p>
              )}

              {/* Corner-Bracket Coral-Red ENTER ARENA CTA */}
              <div className="pt-2">
                <div className="relative p-[6px]">
                  <span className="pointer-events-none absolute left-0 top-0 h-3 w-3 border-l border-t border-[#ECE8E1]/85" />
                  <span className="pointer-events-none absolute right-0 top-0 h-3 w-3 border-r border-t border-[#ECE8E1]/85" />
                  <span className="pointer-events-none absolute bottom-0 left-0 h-3 w-3 border-b border-l border-[#ECE8E1]/85" />
                  <span className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 border-b border-r border-[#ECE8E1]/85" />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="group relative flex h-14 w-full items-center justify-center overflow-hidden bg-[#FF4655] text-[#ECE8E1] transition-colors hover:bg-[#ff5b69] disabled:opacity-60"
                  >
                    <span className="pointer-events-none absolute inset-0 -translate-x-full bg-white/15 transition-transform duration-300 group-hover:translate-x-0" />
                    <span className="display relative text-3xl font-extrabold uppercase tracking-[0.06em]">
                      {submitting ? 'CONNECTING...' : mode === 'signin' ? 'ENTER ARENA' : 'CREATE & DEPLOY'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Outlined PLAY AS GUEST button */}
              <button
                type="button"
                onClick={handleGuest}
                className="display flex h-12 w-full items-center justify-center border border-[#ECE8E1]/40 bg-transparent text-2xl font-bold uppercase tracking-[0.08em] text-[#ECE8E1] transition-colors hover:border-[#ECE8E1] hover:bg-[#ECE8E1]/8"
              >
                PLAY AS GUEST
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Bottom Status Footer (Desktop; compact on mobile) */}
      <footer className="hidden h-10 shrink-0 items-center justify-between border-t border-[#ECE8E1]/15 bg-[#0F1923]/92 px-6 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#ECE8E1]/65 lg:flex">
        <div className="flex items-center gap-5">
          <span className="text-[#ECE8E1]">PROTOCOL // 5V5</span>
          <span className="h-3 w-px bg-[#ECE8E1]/20" />
          <span>PATCH 1.0</span>
        </div>
        <span className="mono text-[10px] tracking-[0.18em] text-[#ECE8E1]/80">MADE WITH MESHY</span>
      </footer>
    </div>
  )
}
