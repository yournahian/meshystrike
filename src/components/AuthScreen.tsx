import { useState, type FormEvent } from 'react'
import { signInCloud, signUpCloud, useAccount } from '@/lib/account'
import { loadCallsign, saveCallsign } from '@/lib/settings'

interface Props {
  onEnter: (callsign: string) => void
}

function MeshyEmblem() {
  return (
    <svg viewBox="0 0 40 40" className="h-8 w-8 shrink-0" aria-hidden="true">
      <polygon points="4,4 20,19 36,4 36,13 20,28 4,13" fill="#FF4655" />
      <polygon points="4,15 11,22 11,36 4,31" fill="#ECE8E1" />
      <polygon points="36,15 29,22 29,36 36,31" fill="#ECE8E1" />
      <polygon points="20,26 15,21 20,36 25,21" fill="#FF4655" />
    </svg>
  )
}

/**
 * Ref 1 — Full-screen Sign Up / Login Entry Screen over live 3D Cryo Nova on the red-ring dark stage.
 */
export function AuthScreen({ onEnter }: Props) {
  const account = useAccount()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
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
      {/* Main Split: Left 5-Hero Squad Key Art, Right Auth Panel */}
      <div className="relative flex min-h-0 flex-1">
        {/* Top-left brand */}
        <div className="pointer-events-none absolute left-7 top-6 z-20 flex items-center gap-3">
          <MeshyEmblem />
          <span className="display text-2xl font-extrabold uppercase tracking-[0.06em] text-[#ECE8E1]">
            MESHY STRIKE
          </span>
        </div>

        {/* Left 5-Hero AAA Squad Key-Art Showcase (Zero 3D Glitch) */}
        <div className="relative hidden flex-1 overflow-hidden bg-[#0F1923] lg:block">
          <img
            src="/images/auth-squad-keyart.jpg"
            alt="Meshy Strike 5-Hero Squad: Solarflare, Phantom Veil, Titan Volt, Aether Blade, Cryo Nova"
            className="h-full w-full object-cover object-center"
          />
          {/* Subtle top/bottom/right #0F1923 gradient blending seamlessly into the Auth panel */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(15,25,35,0.22) 0%, rgba(15,25,35,0.0) 45%, rgba(15,25,35,0.85) 92%, #0F1923 100%), linear-gradient(180deg, rgba(15,25,35,0.68) 0%, rgba(15,25,35,0.0) 20%, rgba(15,25,35,0.0) 76%, rgba(15,25,35,0.92) 100%)',
            }}
          />
          {/* Bottom-left Squad Roster Lineup Tag */}
          <div className="pointer-events-none absolute bottom-6 left-7 z-10 border-l-2 border-[#FF4655] pl-3.5">
            <p className="mono text-[10px] font-bold uppercase tracking-[0.26em] text-[#FF4655]">
              5V5 TACTICAL HERO ARENA // FULL SQUAD
            </p>
            <p className="mono mt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#ECE8E1]/85">
              SOLARFLARE · PHANTOM VEIL · TITAN VOLT · AETHER BLADE · CRYO NOVA
            </p>
          </div>
        </div>

        {/* Right Auth Column */}
        <div className="flex w-full flex-col justify-center overflow-y-auto border-l border-[#ECE8E1]/18 bg-[#0F1923]/92 px-5 py-3 backdrop-blur-md sm:px-12 lg:w-[44%] lg:max-w-[560px]">
          <div className="mx-auto w-full max-w-[380px]">
            {/* Tabs: SIGN IN | CREATE ACCOUNT */}
            <div className="mb-4 flex items-center gap-6 border-b border-[#ECE8E1]/14 sm:mb-8 sm:gap-8">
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

      {/* Bottom Status Footer */}
      <footer className="flex h-10 shrink-0 items-center justify-between border-t border-[#ECE8E1]/15 bg-[#0F1923]/92 px-6 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#ECE8E1]/65">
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
