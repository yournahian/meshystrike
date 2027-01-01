import { useState } from 'react'
import { Flame, Heart, LogOut, Shield, SlidersHorizontal, Zap } from 'lucide-react'
import { useHeroPortraits } from '@/game/portraits/renderHeroPortrait'
import { WEAPONS, WEAPON_ORDER, type Snapshot } from '@/game/types'
import { useSettings } from '@/lib/settings'
import { DamageFX } from './DamageFX'
import { LockPulse } from './LockPulse'
import { OpticOverlay } from './OpticOverlay'
import { PvpHud } from './PvpHud'
import { SettingsPanel } from './SettingsPanel'

function fmt(sec: number) {
  const s = Math.max(0, Math.ceil(sec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

function Bar({ value, max = 100, color }: { value: number; max?: number; color: string }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100))
  return (
    <div className="h-[4px] w-28 bg-[#ECE8E1]/12">
      <div className="h-full transition-[width] duration-150" style={{ width: `${pct}%`, background: color }} />
    </div>
  )
}

/** Sharp Valorant-style Tech Outpost minimap radar. */
function Minimap({ snap }: { snap: Snapshot }) {
  // Tech Outpost bounds: X in [-48, 50], Z in [-42, 40]
  const toX = (x: number) => ((x + 48) / 98) * 100
  const toY = (z: number) => ((z + 42) / 82) * 100
  const px = toX(snap.playerX)
  const py = toY(snap.playerZ)
  const deg = (-snap.playerYaw * 180) / Math.PI

  return (
    <div className="relative h-[112px] w-[144px] border border-[#ECE8E1]/20 bg-[#0F1923]/88 backdrop-blur-sm">
      {/* Subtle tactical grid + team spawn zones */}
      <div className="absolute inset-y-2 left-1 w-[18%] border border-[#38bdf8]/40 bg-[#38bdf8]/12" />
      <div className="absolute inset-y-2 right-1 w-[18%] border border-[#FF4655]/40 bg-[#FF4655]/12" />
      <div className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 border border-[#ECE8E1]/15" />

      {/* Pickups, Supply Pod, Radar & Revealed Enemies */}
      {snap.minimap.map((e, idx) => (
        <span
          key={idx}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${toX(e.x)}%`, top: `${toY(e.z)}%` }}
        >
          {e.kind === 'ally' && <span className="block h-2 w-2 rounded-full bg-[#00E5FF] shadow-[0_0_5px_#00E5FF]" />}
          {e.kind === 'enemy' && <span className="block h-2 w-2 rounded-full bg-[#FF4655] shadow-[0_0_6px_#FF4655]" />}
          {e.kind === 'pod' && <span className="block h-2.5 w-2.5 border border-[#ffd35c] bg-[#ffd35c]/70" />}
          {e.kind === 'medkit' && <span className="block h-1.5 w-1.5 bg-[#39ff88]/80" />}
          {e.kind === 'radar' && <span className="block h-2 w-2 border border-[#38e8ff]" />}
        </span>
      ))}

      {/* Player directional arrow */}
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${px}%`, top: `${py}%`, transform: `translate(-50%, -50%) rotate(${deg}deg)` }}
      >
        <div className="h-0 w-0 border-b-[8px] border-l-[4px] border-r-[4px] border-b-[#ECE8E1] border-l-transparent border-r-transparent" />
      </div>

      <div className="mono absolute bottom-0.5 left-1.5 text-[8px] uppercase tracking-[0.16em] text-[#ECE8E1]/55">
        {snap.radarTimer > 0 ? `SCAN ${Math.ceil(snap.radarTimer)}S` : 'TECH OUTPOST'}
      </div>
    </div>
  )
}

export function Hud({ snap, heroId = 'cryo-nova', onResume, onLeave }: { snap: Snapshot; heroId?: string; onResume: () => void; onLeave: () => void }) {
  const def = WEAPONS[snap.weapon]
  const settings = useSettings()
  const portraits = useHeroPortraits()
  const [showSettings, setShowSettings] = useState(false)
  const low = snap.ammo <= Math.ceil(def.mag * 0.25)
  const live = snap.phase === 'live' || snap.phase === 'roundEnd'

  return (
    <div className="esports-ui pointer-events-none fixed inset-0 z-20 select-none text-[#ECE8E1]">
      <LockPulse pulse={snap.lockPulse} />

      {live && snap.scoped && <OpticOverlay optic={snap.optic === 'sniper' ? 'sniper' : 'holo'} aimingEnemy={snap.aimingEnemy} />}

      {live && snap.respawnTimer <= 0 && !snap.scoped && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div
            key={snap.hurtPulse}
            className={`relative transition-all duration-100 ${snap.ads ? 'h-5 w-5' : 'h-7 w-7'} ${snap.hurtPulse > 0 ? 'crosshair-jolt' : ''}`}
          >
            {/* Always-visible crisp center dot */}
            <span
              className="absolute left-1/2 top-1/2 h-[2px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_3px_rgba(0,0,0,0.95)]"
              style={{ background: snap.aimingEnemy ? '#FF4655' : '#ECE8E1' }}
            />
            <span
              className={`absolute left-1/2 top-0 w-[2px] -translate-x-1/2 shadow-[0_0_3px_rgba(0,0,0,0.9)] transition-all duration-100 ${snap.ads ? 'h-1.5' : 'h-2'}`}
              style={{ background: snap.aimingEnemy ? '#FF4655' : '#ECE8E1' }}
            />
            <span
              className={`absolute bottom-0 left-1/2 w-[2px] -translate-x-1/2 shadow-[0_0_3px_rgba(0,0,0,0.9)] transition-all duration-100 ${snap.ads ? 'h-1.5' : 'h-2'}`}
              style={{ background: snap.aimingEnemy ? '#FF4655' : '#ECE8E1' }}
            />
            <span
              className={`absolute left-0 top-1/2 h-[2px] -translate-y-1/2 shadow-[0_0_3px_rgba(0,0,0,0.9)] transition-all duration-100 ${snap.ads ? 'w-1.5' : 'w-2'}`}
              style={{ background: snap.aimingEnemy ? '#FF4655' : '#ECE8E1' }}
            />
            <span
              className={`absolute right-0 top-1/2 h-[2px] -translate-y-1/2 shadow-[0_0_3px_rgba(0,0,0,0.9)] transition-all duration-100 ${snap.ads ? 'w-1.5' : 'w-2'}`}
              style={{ background: snap.aimingEnemy ? '#FF4655' : '#ECE8E1' }}
            />
          </div>
        </div>
      )}

      {snap.hitMarker > 0 && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ opacity: Math.min(1, snap.hitMarker * 6) }}>
          <svg width="32" height="32" viewBox="0 0 32 32" stroke={snap.headMarker ? '#FF4655' : '#ECE8E1'} strokeWidth="2.4" strokeLinecap="square">
            <path d="M6 6l6 6M26 6l-6 6M6 26l6-6M26 26l-6-6" />
          </svg>
        </div>
      )}

      <DamageFX flash={snap.damageFlash} dir={snap.damageDir} pulse={snap.hurtPulse} hp={snap.hp} />

      {live && (
        <>
          {/* TOP-CENTER SHARP VALORANT 5v5 TDM SCOREBOARD */}
          {!snap.pvp && (
            <div className="absolute left-1/2 top-3 -translate-x-1/2">
              <div className="flex items-stretch border border-[#ECE8E1]/20 bg-[#0F1923]/90 backdrop-blur-sm">
                <div className="flex min-w-[82px] flex-col items-center justify-center border-r border-[#ECE8E1]/15 border-t-2 border-t-[#38bdf8] px-4 py-1.5">
                  <span className="mono text-[9px] font-bold uppercase tracking-[0.2em] text-[#38bdf8]">BLUE</span>
                  <span className="display text-3xl font-extrabold leading-none tabular-nums text-[#ECE8E1]">{snap.blueKills}</span>
                </div>
                <div className="flex min-w-[96px] flex-col items-center justify-center px-4 py-1.5">
                  <span className="mono text-[9px] uppercase tracking-[0.18em] text-[#ECE8E1]/50">5V5 TDM</span>
                  <span className={`display text-2xl font-extrabold leading-none tabular-nums ${snap.timer < 30 ? 'text-[#FF4655]' : 'text-[#ECE8E1]'}`}>
                    {fmt(snap.timer)}
                  </span>
                </div>
                <div className="flex min-w-[82px] flex-col items-center justify-center border-l border-[#ECE8E1]/15 border-t-2 border-t-[#FF4655] px-4 py-1.5">
                  <span className="mono text-[9px] font-bold uppercase tracking-[0.2em] text-[#FF4655]">RED</span>
                  <span className="display text-3xl font-extrabold leading-none tabular-nums text-[#ECE8E1]">{snap.redKills}</span>
                </div>
              </div>
            </div>
          )}

          {/* TOP-LEFT MINIMAP RADAR + ESC HINT */}
          {!snap.pvp && (
            <div className="absolute left-4 top-3 flex flex-col gap-1.5">
              <Minimap snap={snap} />
              <p className="mono text-[10px] uppercase tracking-[0.14em] text-[#ECE8E1]/55">
                <span className="text-[#ECE8E1]">ESC</span> MENU · <span className="text-[#ECE8E1]">2×SPACE</span> JETPACK · <span className="text-[#ECE8E1]">G</span> BOMB
              </p>
            </div>
          )}

          {/* TOP-RIGHT FPS & KILL FEED */}
          <div className="absolute right-4 top-3 flex flex-col items-end gap-1.5">
            {settings.showFpsPing && (
              <div className="border border-[#ECE8E1]/15 bg-[#0F1923]/85 px-2.5 py-1">
                <p className="mono text-[11px] tabular-nums text-[#ECE8E1]/75">
                  {snap.fps} FPS · 14 MS · {Math.round((snap.renderScale || 1) * 100)}% · K/D {snap.kills}/{snap.deaths}
                </p>
              </div>
            )}
            {snap.feed.map((f) => (
              <div key={f.id} className="flex items-center gap-2 border-l-2 border-[#FF4655] bg-[#0F1923]/90 py-1 pl-1.5 pr-3 text-xs font-semibold uppercase tracking-[0.08em]">
                <img src={portraits[heroId]} alt="" className="h-5 w-5 border border-[#00E5FF]/60 bg-[#1A2733] object-cover object-top" />
                <span>{f.text}</span>
                {f.hs && <span className="ml-1 text-[#FF4655]">HS</span>}
              </div>
            ))}
          </div>

          {/* INTERACT [E] PROMPT */}
          {snap.interactPrompt && snap.respawnTimer <= 0 && (
            <div className="absolute bottom-28 left-1/2 -translate-x-1/2 border border-[#FF4655] bg-[#0F1923]/92 px-4 py-2">
              <p className="mono text-xs font-bold uppercase tracking-[0.16em] text-[#ECE8E1]">{snap.interactPrompt}</p>
            </div>
          )}

          {/* BOTTOM-LEFT HEALTH, SHIELD, JETPACK & ACTIVE BUFFS */}
          <div className="absolute bottom-5 left-5 flex flex-col gap-2">
            {(snap.invulnTimer > 0 || snap.speedBoostTimer > 0 || snap.damageBoostTimer > 0) && (
              <div className="flex gap-1.5">
                {snap.invulnTimer > 0 && (
                  <span className="mono border border-[#38bdf8] bg-[#38bdf8]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#38bdf8]">
                    SPAWN SHIELD {snap.invulnTimer.toFixed(1)}S
                  </span>
                )}
                {snap.speedBoostTimer > 0 && (
                  <span className="mono border border-[#39ff88] bg-[#39ff88]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#39ff88]">
                    SPEED BOOST {snap.speedBoostTimer.toFixed(1)}S
                  </span>
                )}
                {snap.damageBoostTimer > 0 && (
                  <span className="mono border border-[#FF4655] bg-[#FF4655]/20 px-2 py-0.5 text-[10px] font-bold uppercase text-[#FF4655]">
                    DMG BOOST {snap.damageBoostTimer.toFixed(1)}S
                  </span>
                )}
              </div>
            )}

            <div className="flex items-stretch gap-2">
              <div className="flex items-center gap-3 border border-[#ECE8E1]/18 bg-[#0F1923]/90 px-4 py-2.5">
                <Heart size={16} className="text-[#FF4655]" />
                <span className="display w-11 text-3xl font-extrabold tabular-nums">{snap.hp}</span>
                <div className="space-y-1.5">
                  <Bar value={snap.hp} color={snap.hp < 35 ? '#FF4655' : '#ECE8E1'} />
                  <Bar value={snap.armor} max={snap.maxArmor} color="#38bdf8" />
                </div>
                <Shield size={15} className="text-[#38bdf8]" />
                <span className="mono text-xs font-bold tabular-nums text-[#38bdf8]">{snap.armor}</span>
              </div>

              <div className="flex flex-col justify-center border border-[#ECE8E1]/18 bg-[#0F1923]/90 px-3 py-1.5">
                <span className="mono flex items-center gap-1 text-[9px] uppercase tracking-[0.16em] text-[#ECE8E1]/55">
                  <Zap size={10} className="text-[#38e8ff]" /> JETPACK
                </span>
                <span className="mono text-xs font-bold tabular-nums text-[#38e8ff]">
                  {snap.jetpackCd > 0 ? `${snap.jetpackCd.toFixed(1)}S` : 'READY'}
                </span>
              </div>

              <div className="flex flex-col justify-center border border-[#ECE8E1]/18 bg-[#0F1923]/90 px-3 py-1.5">
                <span className="mono flex items-center gap-1 text-[9px] uppercase tracking-[0.16em] text-[#ECE8E1]/55">
                  <Flame size={10} className="text-[#FF4655]" /> [G] BOMB
                </span>
                <span className="mono text-xs font-bold tabular-nums text-[#FF4655]">
                  ×{snap.grenades}
                </span>
              </div>

              {!snap.pvp && (
                <div className="flex flex-col justify-center border border-[#ECE8E1]/18 bg-[#0F1923]/90 px-3 py-1.5">
                  <span className="mono text-[9px] uppercase tracking-[0.16em] text-[#ECE8E1]/55">POINTS</span>
                  <span className="display text-xl font-extrabold leading-none tabular-nums text-[#ffd35c]">${snap.money}</span>
                </div>
              )}
            </div>
          </div>

          {/* BOTTOM-RIGHT WEAPON SLOTS & AMMO */}
          <div className="absolute bottom-5 right-5 flex flex-col items-end gap-2">
            <div className="flex gap-1">
              {WEAPON_ORDER.map((id) => {
                const w = WEAPONS[id]
                const active = id === snap.weapon
                return (
                  <div
                    key={id}
                    className={`mono flex h-7 items-center border px-2 text-[10px] font-bold uppercase tracking-[0.08em] ${
                      active
                        ? 'border-[#FF4655] bg-[#FF4655]/20 text-[#ECE8E1]'
                        : 'border-[#ECE8E1]/15 bg-[#0F1923]/75 text-[#ECE8E1]/55'
                    }`}
                  >
                    {w.slot} {w.name.split(' ')[0]}
                  </div>
                )
              })}
            </div>
            <div className="border border-[#ECE8E1]/18 bg-[#0F1923]/90 px-5 py-2.5 text-right">
              <p className="mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#FF4655]">{def.name}</p>
              <p className="display text-4xl font-extrabold leading-none tabular-nums">
                <span className={low ? 'text-[#FF4655]' : 'text-[#ECE8E1]'}>{snap.reloading ? '--' : snap.ammo}</span>
                <span className="text-xl text-[#ECE8E1]/45"> / {snap.reserve}</span>
              </p>
            </div>
          </div>
        </>
      )}

      {/* 3-SECOND AUTO-RESPAWN OVERLAY */}
      {live && snap.respawnTimer > 0 && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0F1923]/65 backdrop-blur-sm">
          <div className="border border-[#FF4655] bg-[#0F1923]/95 px-10 py-6 text-center">
            <p className="mono text-xs font-bold uppercase tracking-[0.26em] text-[#FF4655]">ELIMINATED</p>
            <p className="display mt-1 text-5xl font-extrabold uppercase tracking-[0.04em] text-[#ECE8E1]">
              RESPAWNING IN {Math.ceil(snap.respawnTimer)}
            </p>
            <p className="mono mt-2 text-[10px] uppercase tracking-[0.2em] text-[#ECE8E1]/55">
              SPAWN_BLUE // 2S PROTECTION SHIELD READY
            </p>
          </div>
        </div>
      )}

      {snap.pvp && <PvpHud snap={snap.pvp} onLeave={onLeave} />}

      {snap.banner && snap.respawnTimer <= 0 && (
        <div className="absolute left-1/2 top-[16%] -translate-x-1/2 border-y border-[#FF4655]/70 bg-[#0F1923]/85 px-8 py-2 text-center backdrop-blur-sm">
          <p className="display text-2xl font-extrabold uppercase tracking-[0.08em] text-[#ECE8E1] md:text-3xl">{snap.banner}</p>
        </div>
      )}

      {snap.paused && live && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#0F1923]/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-md border border-[#ECE8E1]/20 bg-[#0F1923] p-6 shadow-2xl">
            <p className="mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#FF4655]">MESHY STRIKE // 5V5 TDM</p>
            <h2 className="display mt-1 text-4xl font-extrabold uppercase">PAUSED</h2>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowSettings(false)
                  onResume()
                }}
                className="display h-12 w-full bg-[#FF4655] text-xl font-extrabold uppercase tracking-[0.08em] text-[#ECE8E1] hover:bg-[#ff5b69]"
              >
                RESUME MATCH
              </button>
              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                className="mono flex h-11 w-full items-center justify-center gap-2 border border-[#ECE8E1]/20 text-xs font-bold uppercase tracking-[0.16em] text-[#ECE8E1]/80 hover:border-[#ECE8E1]/50"
              >
                <SlidersHorizontal size={14} /> {showSettings ? 'HIDE SETTINGS' : 'SETTINGS'}
              </button>
              <button
                type="button"
                onClick={onLeave}
                className="mono flex h-11 w-full items-center justify-center gap-2 border border-[#ECE8E1]/20 text-xs font-bold uppercase tracking-[0.16em] text-[#ECE8E1]/80 hover:border-[#FF4655] hover:text-[#FF4655]"
              >
                <LogOut size={14} /> LEAVE TO LOBBY
              </button>
            </div>
            {showSettings && (
              <div className="mt-4 max-h-[45vh] overflow-y-auto border-t border-[#ECE8E1]/15 pt-4">
                <SettingsPanel />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
