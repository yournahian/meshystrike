/**
 * Full-screen landscape enforcement overlay shown on mobile phones when held in portrait during a match.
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
        MESHY STRIKE // LANDSCAPE MODE
      </p>
      <h1 className="display mt-2 text-5xl font-extrabold uppercase tracking-[0.06em] text-[#ECE8E1]">
        ROTATE YOUR PHONE
      </h1>
      <p className="mono mt-3 max-w-xs text-xs uppercase tracking-[0.14em] text-[#ECE8E1]/65">
        TURN YOUR DEVICE SIDEWAYS TO DEPLOY INTO TECH OUTPOST 5V5 ARENA.
      </p>
    </div>
  )
}
