import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccountModal } from '@/components/AccountModal'
import { AuthScreen } from '@/components/AuthScreen'
import { BootLoadingScreen } from '@/components/BootLoadingScreen'
import { Gallery } from '@/components/Gallery'
import { GameCanvas } from '@/components/GameCanvas'
import { Hud } from '@/components/Hud'
import { Lobby, type LobbyTab } from '@/components/Lobby'
import { LobbyStage } from '@/components/LobbyStage'
import { MatchLoadingScreen } from '@/components/MatchLoadingScreen'
import type { MobileControlHandlers } from '@/components/MobileControls'
import type { OnlineKind } from '@/components/MultiplayerCard'
import { ResultPanel } from '@/components/ResultPanel'
import { MobileFullscreenPrompt, RotatePhoneOverlay } from '@/components/RotatePhoneOverlay'
import { playUiClick, playUiHover, soundEngine } from '@/game/audio'
import type { ArcStrikeEngine } from '@/game/engine'
import { cleanName, type ClientMsg } from '@/game/mpShared'
import type { Quality } from '@/game/renderSetup'
import { preloadSoldier, setOutfitTint, type EmoteId } from '@/game/soldierModel'
import { WEAPON_ORDER, type MatchReport, type Snapshot, type WeaponId } from '@/game/types'
import { awardCredits, recordCloudMatch, syncLoadoutToCloud, useAccount } from '@/lib/account'
import { itemById, PASS_ITEM_ID } from '@/lib/catalog'
import { getCharacterById, loadSelectedCharacterId, saveSelectedCharacterId, type CharacterDef } from '@/lib/charactersRegistry'
import { useEquipped } from '@/lib/inventory'
import { enterMobileFullscreen, useIsMobile, useIsPortrait } from '@/lib/mobile'
import { recordBotMatch, recordOnlineMatch } from '@/lib/profile'
import { loadCallsign, loadSavedWeapon, saveWeapon, toEngineQuality, useSettings } from '@/lib/settings'
import { NetClient } from '@/net/client'

type Screen = 'boot' | 'auth' | 'lobby' | 'loading' | 'game' | 'result'

export default function App() {
  const account = useAccount()
  const settings = useSettings()
  const isMobile = useIsMobile()
  const isPortrait = useIsPortrait()
  const [accountModal, setAccountModal] = useState(false)
  const [engine, setEngine] = useState<ArcStrikeEngine | null>(null)
  const [quality, setQuality] = useState<Quality>(() => toEngineQuality(settings.graphicsQuality))
  const [callsign, setCallsign] = useState<string>(() => loadCallsign() || 'PROTOCOL')
  const [screen, setScreen] = useState<Screen>('boot')
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [report, setReport] = useState<MatchReport | null>(null)
  const [lastCredits, setLastCredits] = useState(0)
  const [gallery, setGallery] = useState(false)
  const [emote, setEmote] = useState<{ id: EmoteId | null; seq: number }>({ id: null, seq: 0 })
  const equipped = useEquipped(account?.id ?? 'guest')
  const [busy, setBusy] = useState(false)
  const [onlineError, setOnlineError] = useState<string | null>(null)
  const [characterId, setCharacterId] = useState<string>(() => loadSelectedCharacterId())
  const [lobbyTab, setLobbyTab] = useState<LobbyTab>('play')
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>(() => {
    const saved = loadSavedWeapon() as WeaponId
    return WEAPON_ORDER.includes(saved) ? saved : 'frostbite'
  })
  const character = getCharacterById(characterId)

  const selectCharacter = useCallback((c: CharacterDef) => {
    setCharacterId(c.id)
    saveSelectedCharacterId(c.id)
    syncLoadoutToCloud(c.id, selectedWeapon)
  }, [selectedWeapon])

  const selectWeapon = useCallback((w: WeaponId) => {
    setSelectedWeapon(w)
    saveWeapon(w)
    syncLoadoutToCloud(characterId, w)
  }, [characterId])

  // Sync cloud profile callsign & saved loadout when Supabase session hydrates
  useEffect(() => {
    if (!account?.cloud) return
    setCallsign(account.username)
    if (account.selectedHero) {
      setCharacterId(account.selectedHero)
      saveSelectedCharacterId(account.selectedHero)
    }
    if (account.selectedWeapon && WEAPON_ORDER.includes(account.selectedWeapon as WeaponId)) {
      setSelectedWeapon(account.selectedWeapon as WeaponId)
      saveWeapon(account.selectedWeapon)
    }
  }, [account?.id, account?.cloud])

  useEffect(() => {
    preloadSoldier(character.modelPath)
    engine?.setPlayerHero(character.modelPath, character.id)
  }, [engine, character.modelPath, character.id])

  const accountIdRef = useRef<string | undefined>(undefined)
  useEffect(() => {
    accountIdRef.current = account?.id
  }, [account?.id])

  const onMatchEnd = useCallback((r: MatchReport) => {
    const kills = r.rounds.reduce((n, rd) => n + rd.kills.length, 0)
    const headshots = r.rounds.reduce((n, rd) => n + rd.kills.filter((k) => k.hs).length, 0)
    const wonRounds = r.rounds.filter((rd) => rd.won).length
    const won = (r.blueKills ?? 0) >= (r.redKills ?? 0)
    const earned = accountIdRef.current ? kills * 15 + wonRounds * 30 + (won ? 60 : 0) : 0
    recordBotMatch(accountIdRef.current, r)
    if (earned > 0) awardCredits(earned)
    void recordCloudMatch({
      heroId: characterId,
      weaponId: selectedWeapon,
      kills,
      deaths: r.deaths ?? 0,
      headshots,
      blueKills: r.blueKills ?? kills,
      redKills: r.redKills ?? 0,
      won,
      durationMs: r.durationMs,
      creditsEarned: earned,
    })
    setLastCredits(earned)
    setReport(r)
    setScreen('result')
  }, [characterId, selectedWeapon])

  const onPvpClosed = useCallback((reason: string) => {
    setOnlineError(reason)
    setScreen('lobby')
  }, [])

  useEffect(() => {
    engine?.setSensitivity(settings)
    soundEngine.setVolumes(settings.music, settings.musicVolume, settings.sfxVolume, settings.voiceVolume)
  }, [engine, settings])

  // Seamless lobby music across Auth, Lobby, HEROES, WEAPONS, SETTINGS (1.5s crossfade, never restarts)
  useEffect(() => {
    if (screen === 'auth' || screen === 'lobby') {
      soundEngine.setPaused(false)
      soundEngine.playMusic('music/lobby_theme', 1.5)
    }
  }, [screen])

  // Global Valorant-style tactical UI hover tick + button click SFX (sample-based, zero oscillators)
  useEffect(() => {
    let lastHoverBtn: Element | null = null
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('button')) playUiClick()
    }
    const onOver = (e: MouseEvent) => {
      const btn = (e.target as HTMLElement | null)?.closest('button') ?? null
      if (btn && btn !== lastHoverBtn) {
        lastHoverBtn = btn
        playUiHover()
      } else if (!btn) {
        lastHoverBtn = null
      }
    }
    window.addEventListener('click', onClick)
    window.addEventListener('mouseover', onOver)
    return () => {
      window.removeEventListener('click', onClick)
      window.removeEventListener('mouseover', onOver)
    }
  }, [])

  const owned = new Set(account?.ownedItems ?? [])
  const hasPass = owned.has(PASS_ITEM_ID)

  useEffect(() => {
    const skin = itemById(equipped.weaponSkin)
    const allowed = skin && (owned.has(skin.id) || (skin.passOnly && hasPass))
    engine?.setWeaponSkin(allowed && skin ? { tint: skin.tint, accent: skin.accent, weapon: skin.weapon } : null)
  }, [engine, equipped.weaponSkin, account?.ownedItems, hasPass])

  useEffect(() => {
    const outfit = itemById(equipped.outfit)
    const allowed = outfit && (owned.has(outfit.id) || (outfit.passOnly && hasPass))
    setOutfitTint(allowed && outfit ? outfit.tint : null)
  }, [equipped.outfit, account?.ownedItems, hasPass])

  // Only simulate the in-game Three.js arena while actively in a match (and rotated to landscape on mobile)
  useEffect(() => {
    engine?.suspend(screen !== 'game' || gallery || (isMobile && isPortrait))
  }, [engine, screen, gallery, isMobile, isPortrait])

  useEffect(() => {
    if (!engine || screen !== 'game') return
    setSnap(engine.snapshot())
    const id = setInterval(() => setSnap(engine.snapshot()), 80)
    return () => clearInterval(id)
  }, [engine, screen])

  const beginMatchFlow = useCallback(() => {
    void enterMobileFullscreen()
    setScreen('loading')
  }, [])

  const engineRef = useRef<ArcStrikeEngine | null>(null)
  useEffect(() => {
    engineRef.current = engine
  }, [engine])

  const warmupMatch = useCallback(async () => {
    // Wait briefly if GameCanvas is still mounting on frame 1
    let waited = 0
    while (!engineRef.current && waited < 3000) {
      await new Promise((r) => window.setTimeout(r, 50))
      waited += 50
    }
    if (engineRef.current) await engineRef.current.warmup()
  }, [])

  const finishLoadingIntoMatch = useCallback(() => {
    setScreen('game')
    engine?.startMatch(selectedWeapon)
  }, [engine, selectedWeapon])

  const playOnline = async (kind: OnlineKind, code?: string) => {
    if (!engine) return
    void enterMobileFullscreen()
    setOnlineError(null)
    setBusy(true)
    const net = new NetClient()
    try {
      const name = cleanName(account?.username || callsign || 'OPERATOR')
      const first: ClientMsg =
        kind === 'global'
          ? { t: 'global', name }
          : kind === 'create'
            ? { t: 'create', name }
            : { t: 'join', name, code: code ?? '' }
      const welcome = await net.connect(first)
      setScreen('game')
      engine.startPvp(net, welcome, name)
    } catch (err) {
      net.close()
      setOnlineError(err instanceof Error ? err.message : 'Could not connect to multiplayer.')
    } finally {
      setBusy(false)
    }
  }

  const recorded = useRef(false)
  useEffect(() => {
    const p = snap?.pvp
    if (!p || !p.ended) {
      recorded.current = false
      return
    }
    if (recorded.current) return
    recorded.current = true
    const me = p.scores.find((row) => row.id === p.myId)
    const kills = me?.kills ?? 0
    recordOnlineMatch(account?.id, kills, p.winnerIsMe)
    if (account) awardCredits(kills * 20 + (p.winnerIsMe ? 100 : 25))
  }, [snap?.pvp, account])

  const leaveMatch = () => {
    engine?.leaveMatch()
    setScreen('lobby')
  }

  // Determine 3D Showcase Stage configuration for Lobby / Result (Auth uses the 5-Hero Squad Key Art)
  const showStage = (screen === 'lobby' || screen === 'result') && !gallery
  const stageMode = screen === 'lobby' && lobbyTab === 'weapons' ? 'armory' : 'hangar'
  const stageModelPath = character.modelPath
  const stageWatermark =
    screen === 'result'
      ? 'MVP'
      : lobbyTab === 'weapons'
        ? 'ARMORY'
        : 'TECH OUTPOST'
  const stageAlign = screen === 'result' ? 'left' : 'center'

  const mobileHandlers = useMemo<MobileControlHandlers>(
    () => ({
      onMove: (x, y, sprint) => engineRef.current?.setTouchMove(x, y, sprint),
      onLook: (dx, dy) => engineRef.current?.touchLook(dx, dy),
      onFire: (down) => engineRef.current?.setTouchFire(down),
      onAdsToggle: () => engineRef.current?.toggleTouchAds(),
      onJump: (down) => engineRef.current?.touchJump(down),
      onReload: () => engineRef.current?.touchReload(),
      onBomb: () => engineRef.current?.touchGrenade(),
      onEquip: (id) => engineRef.current?.touchEquip(id),
      onPause: () => engineRef.current?.setTouchPaused(true),
    }),
    [],
  )

  return (
    <div className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-[var(--bg)]">
      <GameCanvas quality={quality} onEngine={setEngine} onMatchEnd={onMatchEnd} onPvpClosed={onPvpClosed} />

      {/* Phone-only: block entire game in portrait until rotated, then prompt fullscreen immediately (before loading finishes) */}
      {isMobile && isPortrait && <RotatePhoneOverlay />}
      {isMobile && !isPortrait && <MobileFullscreenPrompt />}

      {screen === 'game' && snap && (
        <Hud
          snap={snap}
          heroId={character.id}
          onResume={() => engine?.requestLock()}
          onLeave={leaveMatch}
          mobileHandlers={mobileHandlers}
        />
      )}

      {showStage && (
        <LobbyStage
          mode={stageMode}
          modelPath={stageModelPath}
          weaponId={selectedWeapon}
          fallbackTint={character.fallbackTint}
          emote={screen === 'lobby' ? emote : undefined}
          watermark={stageWatermark}
          align={stageAlign}
        />
      )}

      {screen === 'boot' && (
        <BootLoadingScreen
          onWarmup={warmupMatch}
          onReady={() => setScreen('auth')}
        />
      )}

      {screen === 'auth' && (
        <AuthScreen
          onEnter={(name) => {
            setCallsign(name)
            setScreen('lobby')
          }}
        />
      )}

      {screen === 'lobby' && (
        <Lobby
          account={account}
          callsign={callsign}
          onOpenAccount={() => setAccountModal(true)}
          quality={quality}
          onQuality={setQuality}
          onPractice={beginMatchFlow}
          onGallery={() => setGallery(true)}
          onPlayOnline={(kind, code) => void playOnline(kind, code)}
          onlineError={onlineError}
          busy={busy}
          character={character}
          onSelectCharacter={(c) => {
            setEmote({ id: null, seq: 0 })
            selectCharacter(c)
          }}
          selectedWeapon={selectedWeapon}
          onSelectWeapon={selectWeapon}
          tab={lobbyTab}
          onTabChange={setLobbyTab}
          onEmote={(id) => setEmote((prev) => ({ id, seq: prev.seq + 1 }))}
        />
      )}

      {screen === 'loading' && (
        <MatchLoadingScreen
          callsign={account?.username || callsign}
          playerHero={character}
          onWarmup={warmupMatch}
          onComplete={finishLoadingIntoMatch}
        />
      )}

      {gallery && <Gallery onClose={() => setGallery(false)} characterModelPath={character.modelPath} />}

      {accountModal && <AccountModal account={account} onClose={() => setAccountModal(false)} />}

      {screen === 'result' && report && (
        <ResultPanel
          report={report}
          callsign={account?.username || callsign}
          heroId={character.id}
          creditsEarned={lastCredits}
          onAgain={beginMatchFlow}
          onLobby={() => setScreen('lobby')}
        />
      )}
    </div>
  )
}
