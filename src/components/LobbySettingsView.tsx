import { useState } from 'react'
import type { Quality } from '@/game/renderSetup'
import { MobileHudCustomizerModal } from './MobileControls'
import {
  DEFAULT_SETTINGS,
  resetSettings,
  toEngineQuality,
  updateSettings,
  useSettings,
  type BotDifficulty,
  type CrosshairColor,
  type FpsCap,
  type GraphicsPreset,
} from '@/lib/settings'

type SettingsCategory = 'general' | 'graphics' | 'audio' | 'controls'

interface Props {
  onQuality: (q: Quality) => void
}

const CATEGORIES: { id: SettingsCategory; label: string }[] = [
  { id: 'general', label: 'GENERAL' },
  { id: 'graphics', label: 'GRAPHICS' },
  { id: 'audio', label: 'AUDIO' },
  { id: 'controls', label: 'CONTROLS' },
]

const CROSSHAIR_COLORS: { color: CrosshairColor; label: string }[] = [
  { color: '#39ff88', label: 'GREEN' },
  { color: '#38bdf8', label: 'CYAN' },
  { color: '#f59e0b', label: 'AMBER' },
  { color: '#ffffff', label: 'WHITE' },
]

/**
 * Ref 3 — Full-screen Settings screen with left vertical tabs and flat hairline right panel.
 */
export function LobbySettingsView({ onQuality }: Props) {
  const settings = useSettings()
  const [cat, setCat] = useState<SettingsCategory>('graphics')
  const [savedFlash, setSavedFlash] = useState(false)
  const [hudEditor, setHudEditor] = useState(false)

  const setGfx = (preset: GraphicsPreset) => {
    updateSettings({ graphicsQuality: preset })
    onQuality(toEngineQuality(preset))
  }

  const handleSave = () => {
    updateSettings(settings)
    onQuality(toEngineQuality(settings.graphicsQuality))
    setSavedFlash(true)
    window.setTimeout(() => setSavedFlash(false), 1600)
  }

  const handleReset = () => {
    resetSettings()
    onQuality(toEngineQuality(DEFAULT_SETTINGS.graphicsQuality))
  }

  return (
    <div className="pointer-events-auto absolute inset-0 flex bg-[#0F1923]/96 backdrop-blur-md">
      {hudEditor && <MobileHudCustomizerModal onClose={() => setHudEditor(false)} />}
      {/* LEFT VERTICAL CATEGORY TABS */}
      <aside className="flex w-36 shrink-0 flex-col border-r border-[#ECE8E1]/15 px-3 py-4 sm:w-60 sm:px-6 sm:py-8">
        <div className="space-y-2 sm:space-y-4">
          {CATEGORIES.map((c) => {
            const active = cat === c.id
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCat(c.id)}
                className={`display relative flex min-h-[44px] w-full items-center py-1 pl-3 text-left text-xl font-extrabold uppercase tracking-[0.05em] transition-colors sm:pl-4 sm:text-3xl ${
                  active ? 'text-[#ECE8E1]' : 'text-[#ECE8E1]/50 hover:text-[#ECE8E1]/85'
                }`}
              >
                {active && <span className="absolute left-0 top-1 bottom-1 w-[4px] bg-[#FF4655]" />}
                {c.label}
              </button>
            )
          })}
        </div>
      </aside>

      {/* RIGHT SETTINGS PANEL */}
      <div className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto px-4 py-4 sm:px-10 sm:py-8 lg:px-14">
        <div className="max-w-4xl divide-y divide-[#ECE8E1]/16">
          {/* BOT DIFFICULTY (General tab) */}
          {cat === 'general' && (
            <div className="flex flex-wrap items-center justify-between gap-4 py-5">
              <div className="w-56">
                <span className="display block text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1]">
                  BOT DIFFICULTY
                </span>
                <span className="mono text-[10px] uppercase tracking-[0.14em] text-[#ECE8E1]/50">
                  REACTION · ACCURACY · TACTICS
                </span>
              </div>
              <div className="grid max-w-xl flex-1 grid-cols-3 gap-3">
                {(['easy', 'normal', 'hard'] as BotDifficulty[]).map((diff) => {
                  const active = settings.botDifficulty === diff
                  return (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => updateSettings({ botDifficulty: diff })}
                      className={`display min-h-[44px] border px-4 py-2 text-lg font-extrabold uppercase tracking-[0.08em] transition-colors ${
                        active
                          ? 'border-[#FF4655] bg-[#FF4655]/20 text-[#ECE8E1]'
                          : 'border-[#ECE8E1]/20 bg-[#ECE8E1]/[0.03] text-[#ECE8E1]/65 hover:border-[#ECE8E1]/45 hover:text-[#ECE8E1]'
                      }`}
                    >
                      {diff}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* GRAPHICS QUALITY (shown in Graphics & General) */}
          {(cat === 'graphics' || cat === 'general') && (
            <div className="flex flex-wrap items-center justify-between gap-4 py-5">
              <span className="display w-56 text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1]">
                GRAPHICS QUALITY
              </span>
              <div className="grid flex-1 grid-cols-3 gap-3 max-w-xl">
                {(['low', 'medium', 'high'] as GraphicsPreset[]).map((preset) => {
                  const active = settings.graphicsQuality === preset
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setGfx(preset)}
                      className={`mono h-11 border text-xs font-bold uppercase tracking-[0.18em] transition-colors ${
                        active
                          ? 'border-[#FF4655] bg-[#FF4655] text-[#ECE8E1]'
                          : 'border-[#ECE8E1]/35 bg-transparent text-[#ECE8E1]/80 hover:border-[#ECE8E1]'
                      }`}
                    >
                      {preset}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* FPS CAP (shown in Graphics) */}
          {cat === 'graphics' && (
            <div className="flex flex-wrap items-center justify-between gap-4 py-5">
              <span className="display w-56 text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1]">
                FPS CAP
              </span>
              <div className="grid flex-1 grid-cols-3 gap-3 max-w-xl">
                {([60, 120, 0] as FpsCap[]).map((cap) => {
                  const active = settings.fpsCap === cap
                  return (
                    <button
                      key={cap}
                      type="button"
                      onClick={() => updateSettings({ fpsCap: cap })}
                      className={`mono h-11 border text-xs font-bold uppercase tracking-[0.18em] transition-colors ${
                        active
                          ? 'border-[#FF4655] bg-[#FF4655] text-[#ECE8E1]'
                          : 'border-[#ECE8E1]/35 bg-transparent text-[#ECE8E1]/80 hover:border-[#ECE8E1]'
                      }`}
                    >
                      {cap === 0 ? 'UNLIMITED' : cap}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* MOUSE SENSITIVITY (shown in Graphics & Controls) */}
          {(cat === 'graphics' || cat === 'controls') && (
            <div className="flex flex-wrap items-center justify-between gap-4 py-5">
              <span className="display w-56 text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1]">
                MOUSE SENSITIVITY
              </span>
              <div className="flex flex-1 items-center gap-6 max-w-xl">
                <input
                  type="range"
                  min={0.2}
                  max={3.0}
                  step={0.05}
                  value={settings.mouse}
                  onChange={(e) => updateSettings({ mouse: Number(e.target.value) })}
                  className="h-1.5 flex-1 cursor-pointer appearance-none bg-[#ECE8E1]/25 accent-[#FF4655]"
                />
                <span className="mono w-14 text-right text-sm font-bold tabular-nums text-[#ECE8E1]">
                  {settings.mouse.toFixed(2)}
                </span>
              </div>
            </div>
          )}

          {/* ADS ZOOM SENSITIVITY & MOBILE TOUCH CONTROLS (Controls tab) */}
          {cat === 'controls' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 py-4 sm:py-5">
                <span className="display w-56 text-lg font-bold uppercase tracking-[0.06em] text-[#ECE8E1] sm:text-xl">
                  TOUCH LOOK SENSITIVITY
                </span>
                <div className="flex flex-1 items-center gap-6 max-w-xl">
                  <input
                    type="range"
                    min={0.3}
                    max={3.0}
                    step={0.05}
                    value={settings.touchSensitivity}
                    onChange={(e) => updateSettings({ touchSensitivity: Number(e.target.value) })}
                    className="h-1.5 flex-1 cursor-pointer appearance-none bg-[#ECE8E1]/25 accent-[#FF4655]"
                  />
                  <span className="mono w-14 text-right text-sm font-bold tabular-nums text-[#ECE8E1]">
                    {settings.touchSensitivity.toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 py-4 sm:py-5">
                <span className="display w-56 text-lg font-bold uppercase tracking-[0.06em] text-[#ECE8E1] sm:text-xl">
                  AUTO-FIRE (MOBILE)
                </span>
                <div className="grid flex-1 grid-cols-2 gap-3 max-w-xs">
                  {[true, false].map((on) => {
                    const active = settings.autoFire === on
                    return (
                      <button
                        key={String(on)}
                        type="button"
                        onClick={() => updateSettings({ autoFire: on })}
                        className={`mono h-11 border text-xs font-bold uppercase tracking-[0.18em] transition-colors ${
                          active
                            ? 'border-[#FF4655] bg-[#FF4655] text-[#ECE8E1]'
                            : 'border-[#ECE8E1]/35 bg-transparent text-[#ECE8E1]/80 hover:border-[#ECE8E1]'
                        }`}
                      >
                        {on ? 'ON' : 'OFF'}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 py-4 sm:py-5">
                <span className="display w-56 text-lg font-bold uppercase tracking-[0.06em] text-[#ECE8E1] sm:text-xl">
                  TOUCH HUD LAYOUT
                </span>
                <button
                  type="button"
                  onClick={() => setHudEditor(true)}
                  className="mono h-11 border border-[#FF4655] bg-[#FF4655]/15 px-6 text-xs font-bold uppercase tracking-[0.18em] text-[#ECE8E1] transition-colors hover:bg-[#FF4655]"
                >
                  CUSTOMIZE HUD
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 py-4 sm:py-5">
                <span className="display w-56 text-lg font-bold uppercase tracking-[0.06em] text-[#ECE8E1] sm:text-xl">
                  ADS ZOOM RATIO
                </span>
                <div className="flex flex-1 items-center gap-6 max-w-xl">
                  <input
                    type="range"
                    min={0.3}
                    max={1.8}
                    step={0.05}
                    value={settings.zoom}
                    onChange={(e) => updateSettings({ zoom: Number(e.target.value) })}
                    className="h-1.5 flex-1 cursor-pointer appearance-none bg-[#ECE8E1]/25 accent-[#FF4655]"
                  />
                  <span className="mono w-14 text-right text-sm font-bold tabular-nums text-[#ECE8E1]">
                    {settings.zoom.toFixed(2)}
                  </span>
                </div>
              </div>
            </>
          )}

          {/* FOV (shown in Graphics & General) */}
          {(cat === 'graphics' || cat === 'general') && (
            <div className="flex flex-wrap items-center justify-between gap-4 py-5">
              <span className="display w-56 text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1]">
                FOV
              </span>
              <div className="flex flex-1 items-center gap-6 max-w-xl">
                <input
                  type="range"
                  min={75}
                  max={110}
                  step={1}
                  value={settings.fov}
                  onChange={(e) => updateSettings({ fov: Number(e.target.value) })}
                  className="h-1.5 flex-1 cursor-pointer appearance-none bg-[#ECE8E1]/25 accent-[#FF4655]"
                />
                <span className="mono w-14 text-right text-sm font-bold tabular-nums text-[#ECE8E1]">
                  {Math.round(settings.fov)}
                </span>
              </div>
            </div>
          )}

          {/* MASTER VOLUME (shown in Graphics & Audio) */}
          {(cat === 'graphics' || cat === 'audio') && (
            <div className="flex flex-wrap items-center justify-between gap-4 py-5">
              <span className="display w-56 text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1]">
                MASTER VOLUME
              </span>
              <div className="flex flex-1 items-center gap-6 max-w-xl">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.music}
                  onChange={(e) => updateSettings({ music: Number(e.target.value) })}
                  className="h-1.5 flex-1 cursor-pointer appearance-none bg-[#ECE8E1]/25 accent-[#FF4655]"
                />
                <span className="mono w-14 text-right text-sm font-bold tabular-nums text-[#ECE8E1]">
                  {Math.round(settings.music * 100)}%
                </span>
              </div>
            </div>
          )}

          {/* MUSIC VOLUME & SFX VOLUME (Audio tab) */}
          {cat === 'audio' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 py-5">
                <span className="display w-56 text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1]">
                  MUSIC VOLUME
                </span>
                <div className="flex flex-1 items-center gap-6 max-w-xl">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.musicVolume}
                    onChange={(e) => updateSettings({ musicVolume: Number(e.target.value) })}
                    className="h-1.5 flex-1 cursor-pointer appearance-none bg-[#ECE8E1]/25 accent-[#FF4655]"
                  />
                  <span className="mono w-14 text-right text-sm font-bold tabular-nums text-[#ECE8E1]">
                    {Math.round(settings.musicVolume * 100)}%
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 py-5">
                <span className="display w-56 text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1]">
                  SFX VOLUME
                </span>
                <div className="flex flex-1 items-center gap-6 max-w-xl">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.sfxVolume}
                    onChange={(e) => updateSettings({ sfxVolume: Number(e.target.value) })}
                    className="h-1.5 flex-1 cursor-pointer appearance-none bg-[#ECE8E1]/25 accent-[#FF4655]"
                  />
                  <span className="mono w-14 text-right text-sm font-bold tabular-nums text-[#ECE8E1]">
                    {Math.round(settings.sfxVolume * 100)}%
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 py-5">
                <span className="display w-56 text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1]">
                  VOICE VOLUME
                </span>
                <div className="flex flex-1 items-center gap-6 max-w-xl">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.voiceVolume}
                    onChange={(e) => updateSettings({ voiceVolume: Number(e.target.value) })}
                    className="h-1.5 flex-1 cursor-pointer appearance-none bg-[#ECE8E1]/25 accent-[#FF4655]"
                  />
                  <span className="mono w-14 text-right text-sm font-bold tabular-nums text-[#ECE8E1]">
                    {Math.round(settings.voiceVolume * 100)}%
                  </span>
                </div>
              </div>
            </>
          )}

          {/* SHOW FPS & PING (shown in Graphics & General) */}
          {(cat === 'graphics' || cat === 'general') && (
            <div className="flex flex-wrap items-center justify-between gap-4 py-5">
              <span className="display w-56 text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1]">
                SHOW FPS & PING
              </span>
              <div className="grid flex-1 grid-cols-2 gap-3 max-w-xs">
                {[true, false].map((on) => {
                  const active = settings.showFpsPing === on
                  return (
                    <button
                      key={String(on)}
                      type="button"
                      onClick={() => updateSettings({ showFpsPing: on })}
                      className={`mono h-11 border text-xs font-bold uppercase tracking-[0.18em] transition-colors ${
                        active
                          ? 'border-[#FF4655] bg-[#FF4655] text-[#ECE8E1]'
                          : 'border-[#ECE8E1]/35 bg-transparent text-[#ECE8E1]/80 hover:border-[#ECE8E1]'
                      }`}
                    >
                      {on ? 'ON' : 'OFF'}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* CROSSHAIR COLOR (shown in General & Controls) */}
          {(cat === 'general' || cat === 'controls') && (
            <div className="flex flex-wrap items-center justify-between gap-4 py-5">
              <span className="display w-56 text-xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1]">
                CROSSHAIR COLOR
              </span>
              <div className="grid flex-1 grid-cols-4 gap-2 max-w-xl">
                {CROSSHAIR_COLORS.map((c) => {
                  const active = settings.crosshairColor === c.color
                  return (
                    <button
                      key={c.color}
                      type="button"
                      onClick={() => updateSettings({ crosshairColor: c.color })}
                      className={`mono flex h-11 items-center justify-center gap-2 border text-[11px] font-bold uppercase tracking-[0.14em] transition-colors ${
                        active
                          ? 'border-[#FF4655] bg-[#FF4655]/15 text-[#ECE8E1]'
                          : 'border-[#ECE8E1]/25 text-[#ECE8E1]/70 hover:border-[#ECE8E1]'
                      }`}
                    >
                      <span className="h-2.5 w-2.5" style={{ background: c.color }} />
                      {c.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* AUDIO CREDITS (General tab — CC-BY-SA 4.0 attribution) */}
          {cat === 'general' && (
            <div className="py-5">
              <p className="mono mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#FF4655]">
                CREDITS // AUDIO LICENSES
              </p>
              <div className="mono space-y-1.5 border border-[#ECE8E1]/15 bg-[#162331]/55 p-3 text-[11px] leading-relaxed text-[#ECE8E1]/75">
                <p>
                  <span className="text-[#ECE8E1]">Killstreak Announcer Voices</span> by{' '}
                  <span className="text-[#ECE8E1]">Salatiel</span> (OpenGameArt.org) — Licensed under{' '}
                  <span className="text-[#FF4655]">CC-BY-SA 4.0</span>.
                </p>
                <p>
                  <span className="text-[#ECE8E1]">Arena Weapons, Impacts, UI &amp; Fighter Voices</span> —{' '}
                  CC0-Public-Domain-Sounds (Warfork CC0, Kenney, Micro Pack) — <span className="text-[#38bdf8]">CC0 1.0 Public Domain</span>.
                </p>
              </div>
            </div>
          )}

          {/* KEYBINDS REFERENCE (Controls tab) */}
          {cat === 'controls' && (
            <div className="py-5">
              <p className="mono mb-3 text-[11px] font-bold uppercase tracking-[0.2em] text-[#FF4655]">
                KEYBINDS // 5V5 TDM
              </p>
              <div className="mono grid grid-cols-2 gap-2 text-xs uppercase tracking-[0.14em] text-[#ECE8E1]/75 sm:grid-cols-3">
                <div className="border border-[#ECE8E1]/15 bg-[#162331]/55 px-3 py-2">WASD — MOVE</div>
                <div className="border border-[#ECE8E1]/15 bg-[#162331]/55 px-3 py-2">2×SPACE — JETPACK</div>
                <div className="border border-[#ECE8E1]/15 bg-[#162331]/55 px-3 py-2">E — KIOSK / RADAR</div>
                <div className="border border-[#ECE8E1]/15 bg-[#162331]/55 px-3 py-2">1–5 — WEAPONS</div>
                <div className="border border-[#ECE8E1]/15 bg-[#162331]/55 px-3 py-2">R — RELOAD</div>
                <div className="border border-[#ECE8E1]/15 bg-[#162331]/55 px-3 py-2">ESC — PAUSE</div>
              </div>
            </div>
          )}
        </div>

        {/* BOTTOM ACTION ROW: SAVE CHANGES (corner-bracket red) + RESET DEFAULT */}
        <div className="mt-6 flex items-center justify-end gap-4 pt-4">
          <div className="relative p-[5px]">
            <span className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l border-t border-[#ECE8E1]/85" />
            <span className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r border-t border-[#ECE8E1]/85" />
            <span className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l border-[#ECE8E1]/85" />
            <span className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b border-r border-[#ECE8E1]/85" />
            <button
              type="button"
              onClick={handleSave}
              className="display flex h-12 min-w-[210px] items-center justify-center bg-[#FF4655] px-8 text-2xl font-extrabold uppercase tracking-[0.06em] text-[#ECE8E1] transition-colors hover:bg-[#ff5b69]"
            >
              {savedFlash ? 'SAVED ✓' : 'SAVE CHANGES'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="display flex h-12 min-w-[190px] items-center justify-center border border-[#ECE8E1]/40 bg-transparent px-7 text-2xl font-bold uppercase tracking-[0.06em] text-[#ECE8E1] transition-colors hover:border-[#ECE8E1] hover:bg-[#ECE8E1]/10"
          >
            RESET DEFAULT
          </button>
        </div>
      </div>
    </div>
  )
}
