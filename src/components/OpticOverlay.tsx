/**
 * Razor-sharp, full-screen 2D Tactical Scope overlay matching the Meshy Strike
 * `#0F1923` / `#ECE8E1` / `#FF4655` visual theme.
 * Wide 100% transparent center viewing circle, subtle outer slate-navy vignette,
 * ultra-thin 1px hairline crosshairs, and a crisp `#FF4655` center dot.
 */
export function OpticOverlay({ aimingEnemy = false }: { optic?: 'holo' | 'sniper'; aimingEnemy?: boolean }) {
  const radius = 'min(44vw, 44vh)'

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none" aria-hidden="true">
      {/* Subtle outer dark #0F1923 vignette outside the wide transparent viewing circle */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(circle at center, transparent calc(${radius} - 1px), rgba(15, 25, 35, 0.92) calc(${radius} + 2px), rgba(15, 25, 35, 0.98) 100%)`,
        }}
      />

      {/* Crisp 1px tactical scope ring */}
      <div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#ECE8E1]/35"
        style={{ width: `calc(${radius} * 2)`, height: `calc(${radius} * 2)` }}
      />

      {/* Full-viewport ultra-thin 1px crosshair lines + range ticks */}
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice">
        {/* Horizontal hairlines */}
        <line x1="0" y1="500" x2="486" y2="500" stroke="#ECE8E1" strokeOpacity="0.6" strokeWidth="0.7" />
        <line x1="514" y1="500" x2="1000" y2="500" stroke="#ECE8E1" strokeOpacity="0.6" strokeWidth="0.7" />
        {/* Vertical hairlines */}
        <line x1="500" y1="0" x2="500" y2="486" stroke="#ECE8E1" strokeOpacity="0.6" strokeWidth="0.7" />
        <line x1="500" y1="514" x2="500" y2="1000" stroke="#ECE8E1" strokeOpacity="0.6" strokeWidth="0.7" />

        {/* Subtle rangefinder mil-ticks */}
        {[35, 70, 105].map((d) => (
          <g key={d} stroke="#ECE8E1" strokeOpacity="0.45" strokeWidth="0.7">
            <line x1={500 - d} y1="495" x2={500 - d} y2="505" />
            <line x1={500 + d} y1="495" x2={500 + d} y2="505" />
            <line x1="495" y1={500 + d} x2="505" y2={500 + d} />
          </g>
        ))}

        {/* Crisp #FF4655 center dot */}
        <circle
          cx="500"
          cy="500"
          r={aimingEnemy ? '3.4' : '2.4'}
          fill="#FF4655"
        />
      </svg>

      {/* Subtle corner tactical zoom tag */}
      <div className="mono absolute bottom-24 left-1/2 -translate-x-1/2 text-[10px] font-bold uppercase tracking-[0.26em] text-[#ECE8E1]/55">
        OPTIC // 3.0× LOCKED
      </div>
    </div>
  )
}
