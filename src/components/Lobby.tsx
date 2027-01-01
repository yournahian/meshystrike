import { useEffect, useState } from 'react'
import { Check, Loader2, Settings, Smile, Users, X } from 'lucide-react'
import { useHeroPortraits } from '@/game/portraits/renderHeroPortrait'
import type { UserAccount } from '@/lib/account'
import { CHARACTERS, type CharacterDef } from '@/lib/charactersRegistry'
import { useIsMobile } from '@/lib/mobile'
import type { Quality } from '@/game/renderSetup'
import type { EmoteId } from '@/game/soldierModel'
import { WEAPONS, WEAPON_ORDER, type WeaponId } from '@/game/types'
import { LobbySettingsView } from './LobbySettingsView'
import { MultiplayerCard, type OnlineKind } from './MultiplayerCard'

export type LobbyTab = 'play' | 'heroes' | 'weapons' | 'settings' | 'rooms'

interface Props {
  account: UserAccount | null
  callsign: string
  onOpenAccount: () => void
  quality: Quality
  onQuality: (q: Quality) => void
  onPractice: () => void
  onGallery: () => void
  onPlayOnline: (kind: OnlineKind, code?: string) => void
  onlineError: string | null
  busy: boolean
  character: CharacterDef
  onSelectCharacter: (c: CharacterDef) => void
  selectedWeapon: WeaponId
  onSelectWeapon: (w: WeaponId) => void
  tab: LobbyTab
  onTabChange: (t: LobbyTab) => void
  onEmote: (emoteId: EmoteId | null) => void
}

const SHORT_HERO_NAME: Record<string, string> = {
  solarflare: 'SOLARFLARE',
  'phantom-veil': 'PHANTOM',
  'titan-volt': 'TITAN',
  'aether-blade': 'AETHER',
  'cryo-nova': 'CRYO',
}

const WEAPON_META: Record<WeaponId, { category: string; accuracy: number; mobility: number }> = {
  frostbite: { category: 'CRYO SMG', accuracy: 88, mobility: 92 },
  voltfang: { category: 'PLASMA WHIP-KATANA', accuracy: 82, mobility: 96 },
  subzero: { category: 'SONIC BASS SHOTGUN', accuracy: 72, mobility: 84 },
  voidcore: { category: 'GRAVITY LAUNCHER', accuracy: 86, mobility: 74 },
  prismarc: { category: 'SOLAR CROSSBOW', accuracy: 97, mobility: 78 },
}

const LOBBY_EMOTES: { id: EmoteId; label: string }[] = [
  { id: 'signature', label: 'SIGNATURE' },
  { id: 'hiphop', label: 'HIP HOP' },
  { id: 'boom', label: 'BOOM DANCE' },
  { id: 'victory', label: 'VICTORY' },
  { id: 'wave', label: 'BIG WAVE' },
]

/** Sharp geometric red-and-white angular M emblem matching the Meshy Strike brand spec. */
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

export function Lobby({
  account,
  callsign,
  onOpenAccount,
  onQuality,
  onPractice,
  onPlayOnline,
  onlineError,
  busy,
  character,
  onSelectCharacter,
  selectedWeapon,
  onSelectWeapon,
  tab,
  onTabChange,
  onEmote,
}: Props) {
  const [emoteOpen, setEmoteOpen] = useState(false)
  const [activeEmote, setActiveEmote] = useState<EmoteId | null>(null)
  const [previewWeapon, setPreviewWeapon] = useState<WeaponId>(selectedWeapon)
  const portraits = useHeroPortraits()
  const isMobile = useIsMobile()

  // Arrow-key hero switching inside Lobby
  useEffect(() => {
    if (tab !== 'play' && tab !== 'heroes') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      const idx = CHARACTERS.findIndex((c) => c.id === character.id)
      const next = (idx + (e.key === 'ArrowRight' ? 1 : -1) + CHARACTERS.length) % CHARACTERS.length
      onSelectCharacter(CHARACTERS[next])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tab, character.id, onSelectCharacter])

  useEffect(() => {
    setPreviewWeapon(selectedWeapon)
  }, [selectedWeapon])

  useEffect(() => {
    if (!activeEmote) return
    const timer = window.setTimeout(() => setActiveEmote(null), 6500)
    return () => window.clearTimeout(timer)
  }, [activeEmote])

  const triggerEmote = (id: EmoteId) => {
    if (activeEmote === id) {
      setActiveEmote(null)
      onEmote(null)
      return
    }
    setActiveEmote(id)
    onEmote(id)
  }

  const navItems: { id: LobbyTab; label: string }[] = [
    { id: 'play', label: 'PLAY' },
    { id: 'heroes', label: 'HEROES' },
    { id: 'weapons', label: 'WEAPONS' },
    { id: 'rooms', label: 'ONLINE' },
    { id: 'settings', label: 'SETTINGS' },
  ]

  const activeWeaponDef = WEAPONS[previewWeapon]
  const activeWeaponMeta = WEAPON_META[previewWeapon]
  const operatorLabel = account ? account.username : callsign || 'PROTOCOL'

  return (
    <div className="esports-ui safe-area pointer-events-none fixed inset-0 z-30 flex h-[100dvh] w-screen flex-col justify-between overflow-hidden text-[#ECE8E1] select-none">
      {/* ─── TOP HEADER BAR (compact on phone) ─── */}
      <header className={`pointer-events-auto flex shrink-0 items-center justify-between border-b border-[#ECE8E1]/15 bg-[#0F1923]/75 backdrop-blur-sm ${isMobile ? 'h-10 px-3' : 'h-14 px-6'}`}>
        {/* Brand Emblem + Title */}
        <div className="flex items-center gap-2 sm:gap-3.5">
          <button
            type="button"
            onClick={() => onTabChange('play')}
            className="flex items-center gap-2 text-left transition-opacity hover:opacity-90 sm:gap-3"
          >
            <MeshyEmblem />
            <span className={`display font-extrabold uppercase tracking-[0.06em] text-[#ECE8E1] ${isMobile ? 'text-lg' : 'text-2xl'}`}>
              MESHY STRIKE
            </span>
          </button>
          <span className="hidden h-px w-16 bg-[#ECE8E1]/15 lg:block" />
        </div>

        {/* Top Navigation Tabs */}
        <nav className={`flex items-center ${isMobile ? 'gap-3' : 'gap-8'}`} aria-label="Main navigation">
          {navItems.map((item) => {
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`relative flex items-center px-1 font-bold uppercase transition-colors ${
                  isMobile ? 'h-10 text-[10px] tracking-[0.14em]' : 'h-14 text-xs tracking-[0.22em]'
                } ${active ? 'text-[#ECE8E1]' : 'text-[#ECE8E1]/50 hover:text-[#ECE8E1]/90'}`}
              >
                {item.label}
                {active && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FF4655]" />}
              </button>
            )
          })}
        </nav>

        {/* Top-Right Utility Icons & Operator Identity */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onTabChange(tab === 'rooms' ? 'play' : 'rooms')}
            title="Online Rooms / Squad"
            className={`flex h-8 w-8 items-center justify-center border transition-colors ${
              tab === 'rooms'
                ? 'border-[#FF4655] bg-[#FF4655]/15 text-[#FF4655]'
                : 'border-transparent text-[#ECE8E1]/70 hover:border-[#ECE8E1]/20 hover:text-[#ECE8E1]'
            }`}
          >
            <Users size={15} />
          </button>

          <button
            type="button"
            onClick={() => setEmoteOpen((v) => !v)}
            title="Hero Emotes"
            className={`flex h-8 w-8 items-center justify-center border transition-colors ${
              emoteOpen || activeEmote
                ? 'border-[#FF4655] bg-[#FF4655]/15 text-[#FF4655]'
                : 'border-transparent text-[#ECE8E1]/70 hover:border-[#ECE8E1]/20 hover:text-[#ECE8E1]'
            }`}
          >
            <Smile size={15} />
          </button>

          <button
            type="button"
            onClick={() => onTabChange(tab === 'settings' ? 'play' : 'settings')}
            title="Settings"
            className={`flex h-8 w-8 items-center justify-center border transition-colors ${
              tab === 'settings'
                ? 'border-[#FF4655] bg-[#FF4655]/15 text-[#FF4655]'
                : 'border-transparent text-[#ECE8E1]/70 hover:border-[#ECE8E1]/20 hover:text-[#ECE8E1]'
            }`}
          >
            <Settings size={15} />
          </button>

          <span className="h-5 w-px bg-[#ECE8E1]/15" />

          <button
            type="button"
            onClick={onOpenAccount}
            className="flex items-center gap-2.5 border border-[#ECE8E1]/15 bg-[#0F1923]/90 py-1 pl-1 pr-3 transition-colors hover:border-[#FF4655]"
          >
            <img
              src={portraits[character.id]}
              alt={character.name}
              className="h-8 w-8 border border-[#FF4655] bg-[#1A2733] object-cover object-top"
            />
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-[#ECE8E1]">
              {operatorLabel}
            </span>
          </button>
        </div>
      </header>

      {/* ─── MAIN WORKSPACE (100% locked inside viewport) ─── */}
      <div className={`relative flex min-h-0 flex-1 items-stretch justify-between ${isMobile ? 'px-3 py-2' : 'px-6 py-5'}`}>
        {/* FULL-SCREEN SETTINGS VIEW (Ref 3) */}
        {tab === 'settings' && <LobbySettingsView onQuality={onQuality} />}

        {/* FULL-SCREEN WEAPONS ARMORY VIEW (Ref 2) */}
        {tab === 'weapons' && (
          <div className="pointer-events-none flex min-h-0 flex-1 items-stretch justify-between">
            {/* Bottom-Left 5-Tile Horizontal Weapon Selector */}
            <div className="pointer-events-auto mt-auto pb-2">
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.2em] text-[#ECE8E1]/55">
                <span>SELECT WEAPON</span>
                <span className="mono text-[#FF4655]">0{activeWeaponDef.slot} / 05</span>
              </div>
              <div className="flex gap-2.5">
                {WEAPON_ORDER.map((id) => {
                  const w = WEAPONS[id]
                  const active = id === previewWeapon
                  const equipped = id === selectedWeapon
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setPreviewWeapon(id)
                        onSelectWeapon(id)
                      }}
                      title={w.name}
                      className={`group relative flex flex-col overflow-hidden border bg-[#131F2C]/90 transition-all duration-150 ${
                        isMobile ? 'h-[54px] w-[66px]' : 'h-[88px] w-[104px]'
                      } ${
                        active
                          ? 'border-[#ECE8E1] -translate-y-0.5'
                          : 'border-[#ECE8E1]/18 hover:border-[#ECE8E1]/55'
                      }`}
                    >
                      <div className="relative flex-1 overflow-hidden p-1.5">
                        <img
                          src={`/images/weapons/${id}.jpg`}
                          alt={w.name}
                          className={`h-full w-full object-cover transition-transform duration-200 ${
                            active ? 'scale-105 brightness-110' : 'brightness-80 group-hover:scale-105 group-hover:brightness-100'
                          }`}
                        />
                        {equipped && (
                          <span className="mono absolute right-1 top-1 bg-[#FF4655] px-1 text-[8px] font-bold uppercase text-[#ECE8E1]">
                            EQ
                          </span>
                        )}
                      </div>
                      <div className={`h-[4px] w-full ${active ? 'bg-[#FF4655]' : 'bg-transparent'}`} />
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Right Column: Weapon Name, Category, 4 Stat Bars, Corner-Bracket EQUIP WEAPON */}
            <div className={`pointer-events-auto flex flex-col justify-center ${isMobile ? 'w-[215px]' : 'w-[340px]'}`}>
              <h2 className={`display font-extrabold uppercase leading-none tracking-[0.04em] text-[#ECE8E1] ${isMobile ? 'text-2xl' : 'text-5xl'}`}>
                {activeWeaponDef.name}
              </h2>
              <div className={`flex items-center gap-2 ${isMobile ? 'mt-1' : 'mt-2'}`}>
                <span className="inline-block h-2 w-2 bg-[#FF4655]" />
                <span className="mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#ECE8E1]/80 sm:text-xs">
                  {activeWeaponMeta.category}
                </span>
              </div>

              <div className={isMobile ? 'mt-2.5 space-y-2' : 'mt-7 space-y-5'}>
                {[
                  ['DAMAGE', Math.min(99, Math.round((activeWeaponDef.damage / 115) * 100))],
                  ['FIRE RATE', Math.min(99, Math.round((activeWeaponDef.rpm / 800) * 100))],
                  ['ACCURACY', activeWeaponMeta.accuracy],
                  ['MOBILITY', activeWeaponMeta.mobility],
                ].map(([label, val]) => (
                  <div key={String(label)} className="space-y-1.5">
                    <div className="mono flex items-center justify-between text-xs uppercase tracking-[0.18em] text-[#ECE8E1]/75">
                      <span>{label}</span>
                      <span className="font-bold tabular-nums text-[#ECE8E1]">{val}</span>
                    </div>
                    <div className="h-[4px] w-full bg-[#ECE8E1]/15">
                      <div className="h-full bg-[#ECE8E1] transition-all duration-200" style={{ width: `${val}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Corner-Bracket Coral-Red EQUIP WEAPON CTA */}
              <div className={isMobile ? 'mt-3' : 'mt-10'}>
                <div className="relative p-[4px] sm:p-[6px]">
                  <span className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l border-t border-[#ECE8E1]/85" />
                  <span className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r border-t border-[#ECE8E1]/85" />
                  <span className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l border-[#ECE8E1]/85" />
                  <span className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b border-r border-[#ECE8E1]/85" />
                  <button
                    type="button"
                    onClick={() => onSelectWeapon(previewWeapon)}
                    className={`group relative flex w-full items-center justify-center gap-2 overflow-hidden bg-[#FF4655] text-[#ECE8E1] transition-colors hover:bg-[#ff5b69] ${isMobile ? 'h-10' : 'h-16'}`}
                  >
                    <span className="pointer-events-none absolute inset-0 -translate-x-full bg-white/15 transition-transform duration-300 group-hover:translate-x-0" />
                    <span className={`display relative flex items-center gap-2 font-extrabold uppercase tracking-[0.06em] ${isMobile ? 'text-xl' : 'text-3xl'}`}>
                      {selectedWeapon === previewWeapon ? (
                        <>
                          <Check size={22} /> EQUIPPED
                        </>
                      ) : (
                        'EQUIP WEAPON'
                      )}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STANDARD LOBBY / HEROES / ROOMS SPLIT LAYOUT (Existing PLAY Lobby 100% intact) */}
        {tab !== 'settings' && tab !== 'weapons' && (
          <>
        {/* LEFT COLUMN */}
        <div className={`pointer-events-auto flex flex-col justify-between ${isMobile ? 'w-[285px] max-w-[44vw]' : 'w-[410px] max-w-[44vw]'}`}>
          {tab === 'play' && (
            <>
              {/* Giant Valorant-style Vertical Navigation Stack (desktop only; phone uses clean top nav so 3D hero has room) */}
              {!isMobile && (
                <div className="mt-2 flex flex-col">
                  {navItems.map((item) => {
                    const active = item.id === 'play'
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onTabChange(item.id)}
                        className={`group relative flex items-center border-b border-[#ECE8E1]/14 py-1.5 text-left transition-colors ${
                          active ? 'text-[#ECE8E1]' : 'text-[#ECE8E1]/55 hover:text-[#ECE8E1]'
                        }`}
                      >
                        {active && <span className="mr-4 h-12 w-1.5 shrink-0 bg-[#FF4655]" />}
                        <span
                          className={`display uppercase leading-[0.92] tracking-[0.03em] transition-transform duration-150 group-hover:translate-x-1.5 ${
                            active ? 'text-[68px] font-extrabold' : 'text-[52px] font-bold'
                          }`}
                        >
                          {item.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Instant Horizontal SELECT HERO Bust Cards (compact on phone, 72x88px on desktop) */}
              <div className={`mt-auto ${isMobile ? 'pt-1' : 'pt-4'}`}>
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.18em] text-[#ECE8E1]/55">
                  <span>SELECT HERO</span>
                  <span className="mono text-[#FF4655]">{character.codename}</span>
                </div>
                <div className={`flex items-end ${isMobile ? 'gap-1.5' : 'gap-2'}`}>
                  {CHARACTERS.map((c) => {
                    const selected = c.id === character.id
                    return (
                      <div key={c.id} className="flex flex-col items-center">
                        <button
                          type="button"
                          onClick={() => onSelectCharacter(c)}
                          title={`${c.name} — ${c.role}`}
                          className={`group relative flex flex-col overflow-hidden transition-all duration-150 ${
                            isMobile ? 'h-[62px] w-[50px]' : 'h-[88px] w-[72px]'
                          } ${
                            selected
                              ? 'border-2 border-[#FF4655] opacity-100'
                              : 'border border-[#ECE8E1]/[0.12] opacity-60 grayscale-[40%] hover:scale-105 hover:border-[#ECE8E1]/60 hover:opacity-95 hover:grayscale-0'
                          }`}
                          style={{
                            background: 'linear-gradient(180deg, #1E2E3D 0%, #141F2B 68%, #0E1720 100%)',
                          }}
                        >
                          <img
                            src={portraits[c.id]}
                            alt={c.name}
                            className="h-full w-full object-cover object-top transition-transform duration-150 group-hover:scale-105"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0F1923]/95 via-[#0F1923]/75 to-transparent px-0.5 pb-0.5 pt-2 text-center">
                            <span className={`mono block truncate font-bold uppercase tracking-[0.08em] text-[#ECE8E1] ${isMobile ? 'text-[7px]' : 'text-[9px]'}`}>
                              {SHORT_HERO_NAME[c.id] ?? c.name}
                            </span>
                          </div>
                        </button>
                        <div className={`mt-0.5 h-[2px] transition-colors ${isMobile ? 'w-[50px]' : 'mt-1 h-[3px] w-[72px]'} ${selected ? 'bg-[#FF4655]' : 'bg-transparent'}`} />
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'heroes' && (
            <div className="flex h-full flex-col border border-[#ECE8E1]/15 bg-[#0F1923]/92 p-5 backdrop-blur-md">
              <div className="mb-4 flex items-center justify-between border-b border-[#ECE8E1]/15 pb-3">
                <div>
                  <p className="mono text-[10px] uppercase tracking-[0.22em] text-[#FF4655]">MESHY STRIKE // ROSTER</p>
                  <h2 className="display text-3xl font-extrabold uppercase tracking-[0.04em]">HEROES</h2>
                </div>
                <button
                  type="button"
                  onClick={() => onTabChange('play')}
                  className="flex h-8 w-8 items-center justify-center border border-[#ECE8E1]/20 text-[#ECE8E1]/70 hover:border-[#FF4655] hover:text-[#ECE8E1]"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {CHARACTERS.map((c) => {
                  const selected = c.id === character.id
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectCharacter(c)}
                      className={`flex w-full items-center gap-3 border p-2.5 text-left transition-colors ${
                        selected
                          ? 'border-[#FF4655] bg-[#FF4655]/10'
                          : 'border-[#ECE8E1]/12 bg-[#162331]/45 hover:border-[#ECE8E1]/40'
                      }`}
                    >
                      <img
                        src={portraits[c.id]}
                        alt={c.name}
                        className="h-14 w-12 shrink-0 border border-[#ECE8E1]/15 bg-[#1A2733] object-cover object-top"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="display text-xl font-extrabold uppercase tracking-[0.04em] text-[#ECE8E1]">
                            {c.name}
                          </span>
                          {selected && (
                            <span className="mono bg-[#FF4655] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-[#0F1923]">
                              ACTIVE
                            </span>
                          )}
                        </div>
                        <p className="mono text-[10px] uppercase tracking-[0.14em] text-[#FF4655]">{c.role}</p>
                        <p className="mt-0.5 truncate text-xs text-[#ECE8E1]/60">{c.bio}</p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {tab === 'rooms' && (
            <div className="flex h-full flex-col border border-[#ECE8E1]/15 bg-[#0F1923]/92 p-5 backdrop-blur-md">
              <div className="mb-4 flex items-center justify-between border-b border-[#ECE8E1]/15 pb-3">
                <div>
                  <p className="mono text-[10px] uppercase tracking-[0.22em] text-[#FF4655]">ONLINE // PVP</p>
                  <h2 className="display text-3xl font-extrabold uppercase tracking-[0.04em]">SQUAD ROOMS</h2>
                </div>
                <button
                  type="button"
                  onClick={() => onTabChange('play')}
                  className="flex h-8 w-8 items-center justify-center border border-[#ECE8E1]/20 text-[#ECE8E1]/70 hover:border-[#FF4655] hover:text-[#ECE8E1]"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto pr-1">
                <MultiplayerCard
                  account={account}
                  callsign={operatorLabel}
                  busy={busy}
                  error={onlineError}
                  onOpenAccount={onOpenAccount}
                  onPlay={onPlayOnline}
                />
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Hero/Weapon Readout + Emote Drawer + Sharp PLAY 5v5 CTA */}
        <div className={`pointer-events-auto flex flex-col justify-between ${isMobile ? 'w-[195px]' : 'w-[290px]'}`}>
          {/* Top-Right Active Agent Details */}
          <div className={`border-l border-[#ECE8E1]/15 ${isMobile ? 'mt-0.5 pl-3' : 'mt-2 pl-5'}`}>
            <h2 className={`display font-extrabold uppercase leading-none tracking-[0.03em] text-[#ECE8E1] ${isMobile ? 'text-2xl' : 'text-5xl'}`}>
              {character.name}
            </h2>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="inline-block h-1.5 w-1.5 bg-[#FF4655]" />
              <span className={`mono font-bold uppercase tracking-[0.16em] text-[#ECE8E1]/75 ${isMobile ? 'text-[9px]' : 'text-[11px]'}`}>
                {character.role}
              </span>
            </div>
            <div className={`border-t border-[#ECE8E1]/15 ${isMobile ? 'mt-2 space-y-1.5 pt-2' : 'mt-4 space-y-2.5 pt-4'}`}>
              {[
                ['ARMOR', character.stats.armor],
                ['SPEED', character.stats.speed],
                ['PRECISION', character.stats.precision],
              ].map(([label, val]) => (
                <div key={String(label)} className="space-y-1">
                  <div className="mono flex justify-between text-[10px] uppercase tracking-[0.16em] text-[#ECE8E1]/60">
                    <span>{label}</span>
                    <span className="text-[#ECE8E1]">{val}</span>
                  </div>
                  <div className="h-[3px] w-full bg-[#ECE8E1]/12">
                    <div className="h-full bg-[#ECE8E1]" style={{ width: `${val}%` }} />
                  </div>
                </div>
              ))}
            </div>

            {/* Visible EMOTES Toggle Button right under Hero Stats */}
            <button
              type="button"
              onClick={() => setEmoteOpen((v) => !v)}
              className={`mono mt-4 flex w-full items-center justify-between border px-3 py-2 text-[11px] font-bold uppercase tracking-[0.18em] transition-colors ${
                emoteOpen || activeEmote
                  ? 'border-[#FF4655] bg-[#FF4655]/15 text-[#FF4655]'
                  : 'border-[#ECE8E1]/25 bg-[#0F1923]/75 text-[#ECE8E1] hover:border-[#FF4655]'
              }`}
            >
              <span className="flex items-center gap-2">
                <Smile size={14} /> EMOTES
              </span>
              <span className="text-[10px] text-[#ECE8E1]/60">{emoteOpen ? 'HIDE' : '5 READY'}</span>
            </button>

            {/* Compact Emote Picker Popover (when toggled) */}
            {emoteOpen && (
              <div className="mt-4 border border-[#ECE8E1]/18 bg-[#0F1923]/95 p-2.5">
                <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.2em] text-[#ECE8E1]/55">
                  <span>EMOTES</span>
                  <button type="button" onClick={() => setEmoteOpen(false)} className="hover:text-[#ECE8E1]">
                    <X size={12} />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {LOBBY_EMOTES.map((em) => (
                    <button
                      key={em.id}
                      type="button"
                      onClick={() => triggerEmote(em.id)}
                      className={`mono flex items-center justify-between border px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] transition-colors ${
                        activeEmote === em.id
                          ? 'border-[#FF4655] bg-[#FF4655] text-[#0F1923]'
                          : 'border-[#ECE8E1]/12 text-[#ECE8E1]/75 hover:border-[#ECE8E1]/40 hover:text-[#ECE8E1]'
                      }`}
                    >
                      <span>{em.id === 'signature' ? character.signatureEmote : em.label}</span>
                      {activeEmote === em.id && <span>LIVE</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bottom-Right Map Tag + Razor-Sharp PLAY 5v5 CTA with Corner Brackets */}
          <div className="mt-auto flex flex-col items-end">
            <div className={`w-full border-l-2 border-[#ECE8E1]/55 pl-2.5 ${isMobile ? 'mb-1.5' : 'mb-3 pl-3'}`}>
              <p className="mono text-[9px] font-bold uppercase tracking-[0.2em] text-[#ECE8E1]/70">5v5</p>
              <p className={`display font-bold uppercase tracking-[0.1em] text-[#ECE8E1] ${isMobile ? 'text-sm' : 'text-xl'}`}>TECH OUTPOST</p>
            </div>

            <div className={`relative w-full ${isMobile ? 'p-[4px]' : 'p-[6px]'}`}>
              {/* Crisp white offset corner brackets */}
              <span className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l border-t border-[#ECE8E1]/80" />
              <span className="pointer-events-none absolute right-0 top-0 h-2.5 w-2.5 border-r border-t border-[#ECE8E1]/80" />
              <span className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l border-[#ECE8E1]/80" />
              <span className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b border-r border-[#ECE8E1]/80" />

              <button
                type="button"
                disabled={busy}
                onClick={onPractice}
                className={`group relative flex w-full items-center justify-center overflow-hidden bg-[#FF4655] text-[#ECE8E1] transition-colors duration-150 hover:bg-[#ff5b69] active:scale-[0.99] disabled:opacity-50 ${isMobile ? 'h-[46px]' : 'h-[74px]'}`}
              >
                {/* Hover diagonal highlight slide */}
                <span className="pointer-events-none absolute inset-0 -translate-x-full bg-white/15 transition-transform duration-300 group-hover:translate-x-0" />
                {busy ? (
                  <Loader2 size={20} className="animate-spin" />
                ) : (
                  <span className={`display relative font-extrabold uppercase tracking-[0.06em] ${isMobile ? 'text-2xl' : 'text-[40px]'}`}>
                    PLAY 5v5
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
          </>
        )}
      </div>

      {/* ─── BOTTOM STATUS BAR (compact on phone) ─── */}
      <footer className={`pointer-events-auto flex shrink-0 items-center justify-between border-t border-[#ECE8E1]/15 bg-[#0F1923]/80 font-semibold uppercase tracking-[0.18em] text-[#ECE8E1]/60 backdrop-blur-sm ${isMobile ? 'h-7 px-3 text-[9px]' : 'h-10 px-6 text-[11px]'}`}>
        <div className="flex items-center gap-6">
          <span className="text-[#ECE8E1]">PROTOCOL // 5v5</span>
          <span className="hidden h-3 w-px bg-[#ECE8E1]/20 sm:block" />
          <span className="hidden sm:inline">PATCH 1.0</span>
          <span className="hidden h-3 w-px bg-[#ECE8E1]/20 md:block" />
          <span className="hidden items-center gap-2 md:flex">
            <span>AGENT: {character.name}</span>
            <span className="inline-block h-[2px] w-4 bg-[#FF4655]" />
            <span className="text-[#ECE8E1]">READY</span>
          </span>
        </div>
        <div className="mono flex items-center gap-4 text-[10px] tracking-[0.18em]">
          <span className="hidden text-[#ECE8E1]/45 sm:inline">DRAG STAGE 360°</span>
          <span className="text-[#FF4655]">MADE WITH MESHY</span>
        </div>
      </footer>
    </div>
  )
}
