import * as THREE from 'three'
import { isMobileDevice } from '@/lib/mobile'
import type { WeaponId } from '../types'

export const AUDIO_MANIFEST = [
  // Music
  'music/lobby_theme',
  'music/match_theme',
  'music/match_final_30s',
  'music/victory_sting',
  'music/defeat_sting',
  // Weapons
  'weapons/frostbite_fire',
  'weapons/volt_fire',
  'weapons/subzero_fire',
  'weapons/voidcore_fire',
  'weapons/prism_fire',
  'weapons/reload',
  'weapons/empty_click',
  'weapons/ads_in',
  'weapons/ads_out',
  // Combat
  'combat/hit_body',
  'combat/hit_head',
  'combat/kill_confirm',
  'combat/shield_break',
  'combat/player_hurt',
  'combat/death',
  'combat/respawn',
  // Bomb
  'bomb/throw',
  'bomb/bounce',
  'bomb/explosion',
  // Movement
  'movement/footstep_1',
  'movement/footstep_2',
  'movement/footstep_3',
  'movement/footstep_4',
  'movement/jump',
  'movement/land',
  'movement/jetpack_loop',
  'movement/launch_pad',
  // Pickups
  'pickups/medkit',
  'pickups/shield',
  'pickups/ammo',
  'pickups/crate_open',
  'pickups/supply_pod_incoming',
  // UI
  'ui/hover',
  'ui/click',
  'ui/match_found',
  'ui/countdown_beep',
  'ui/warning_tick',
  // Announcer Voice
  'voice/match_start',
  'voice/first_blood',
  'voice/double_kill',
  'voice/triple_kill',
  'voice/quadra_kill',
  'voice/penta_kill',
  'voice/multikill',
  'voice/ace',
  'voice/victory',
  'voice/defeat',
  'voice/flawless',
  'voice/lead_taken',
  'voice/lead_lost',
  'voice/thirty_seconds',
] as const

export type AudioKey = (typeof AUDIO_MANIFEST)[number]
export type MusicTrack = 'music/lobby_theme' | 'music/match_theme' | 'music/match_final_30s'
export type VoiceKey =
  | 'voice/match_start'
  | 'voice/first_blood'
  | 'voice/double_kill'
  | 'voice/triple_kill'
  | 'voice/quadra_kill'
  | 'voice/penta_kill'
  | 'voice/multikill'
  | 'voice/ace'
  | 'voice/victory'
  | 'voice/defeat'
  | 'voice/flawless'
  | 'voice/lead_taken'
  | 'voice/lead_lost'
  | 'voice/thirty_seconds'

const VOICE_PRIORITY: Record<VoiceKey, number> = {
  'voice/ace': 100,
  'voice/penta_kill': 90,
  'voice/quadra_kill': 80,
  'voice/triple_kill': 70,
  'voice/double_kill': 60,
  'voice/first_blood': 50,
  'voice/flawless': 45,
  'voice/victory': 45,
  'voice/defeat': 45,
  'voice/match_start': 40,
  'voice/thirty_seconds': 30,
  'voice/lead_taken': 20,
  'voice/lead_lost': 20,
  'voice/multikill': 20,
}

const WEAPON_FIRE_KEY: Record<WeaponId, AudioKey> = {
  frostbite: 'weapons/frostbite_fire',
  voltfang: 'weapons/volt_fire',
  subzero: 'weapons/subzero_fire',
  voidcore: 'weapons/voidcore_fire',
  prismarc: 'weapons/prism_fire',
}

/**
 * Pure sample-based AAA Web Audio Engine (ZERO realtime oscillators).
 * Features:
 * - Mixer buses: master, music, sfx, ui -> DynamicsCompressorNode -> destination
 * - Preloaded AudioBuffers (.ogg primary + .mp3 fallback)
 * - 3D HRTF PannerNode (refDistance 2, maxDistance 80) for spatialized arena SFX
 * - Gunshots: ±5% pitch, ±2dB volume randomization, max 6 voices/weapon
 * - Close explosion 0.5s low-pass muffled-ears filter & death low-pass sweep
 * - Music crossfading (1.5s), -8dB 400ms ducking on kills/explosions, ESC pause 50% + LPF
 */
export class SoundEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private compressor: DynamicsCompressorNode | null = null
  private sfxFilter: BiquadFilterNode | null = null
  private sfxDuckGain: GainNode | null = null
  private sfxGain: GainNode | null = null
  private uiGain: GainNode | null = null
  private voiceGain: GainNode | null = null
  private musicFilter: BiquadFilterNode | null = null
  private musicDuckGain: GainNode | null = null
  private musicGain: GainNode | null = null

  private buffers = new Map<AudioKey, AudioBuffer>()
  private loading = new Map<AudioKey, Promise<AudioBuffer | null>>()
  private preferredExt: '.ogg' | '.mp3' = '.ogg'

  private masterVol = 0.85
  private musicVol = 0.35
  private sfxVol = 0.85
  private voiceVol = 0.95
  muted = false
  private paused = false
  private deadFilterActive = false

  // Announcer single-voice priority queue
  private activeVoiceSrc: AudioBufferSourceNode | null = null
  private voiceQueue: VoiceKey[] = []

  // Active music state
  private currentTrack: MusicTrack | null = null
  private currentMusicSrc: AudioBufferSourceNode | null = null
  private currentMusicGain: GainNode | null = null
  private pendingTrack: MusicTrack | null = null

  // Per-weapon active voice pool (max 6 concurrent voices per weapon)
  private weaponVoices = new Map<WeaponId, AudioBufferSourceNode[]>()
  private activeSfxVoices: AudioBufferSourceNode[] = []
  private readonly isMobile = isMobileDevice()
  private stepIdx = 0
  private lastHoverAt = 0
  private unlockBound = false

  constructor() {
    if (typeof document !== 'undefined') {
      const probe = document.createElement('audio')
      // Prefer .mp3 on mobile/Safari for lighter hardware-decoded audio; .ogg on desktop
      this.preferredExt = this.isMobile
        ? '.mp3'
        : probe.canPlayType('audio/ogg; codecs="vorbis"')
          ? '.ogg'
          : '.mp3'
    }
    this.bindAutoUnlock()
  }

  private bindAutoUnlock() {
    if (this.unlockBound || typeof window === 'undefined') return
    this.unlockBound = true
    const unlock = () => {
      this.resume()
      if (this.ctx && this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlock, true)
        window.removeEventListener('touchstart', unlock, true)
        window.removeEventListener('keydown', unlock, true)
        if (this.pendingTrack) {
          const track = this.pendingTrack
          this.pendingTrack = null
          this.playMusic(track, 1.2)
        }
      }
    }
    window.addEventListener('pointerdown', unlock, true)
    window.addEventListener('touchstart', unlock, true)
    window.addEventListener('keydown', unlock, true)
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume()
      }
    })
  }

  resume() {
    if (typeof window === 'undefined') return
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      const ctx = new AC()
      this.ctx = ctx

      const master = ctx.createGain()
      master.gain.value = this.muted ? 0 : this.masterVol
      master.connect(ctx.destination)
      this.masterGain = master

      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -10
      comp.knee.value = 14
      comp.ratio.value = 6
      comp.attack.value = 0.003
      comp.release.value = 0.14
      comp.connect(master)
      this.compressor = comp

      // SFX bus -> low-pass filter -> voice-duck gain -> compressor
      const sfxDuck = ctx.createGain()
      sfxDuck.gain.value = 1.0
      sfxDuck.connect(comp)
      this.sfxDuckGain = sfxDuck

      const sfxFilter = ctx.createBiquadFilter()
      sfxFilter.type = 'lowpass'
      sfxFilter.frequency.value = 22000
      sfxFilter.connect(sfxDuck)
      this.sfxFilter = sfxFilter

      const sfxGain = ctx.createGain()
      sfxGain.gain.value = this.sfxVol
      sfxGain.connect(sfxFilter)
      this.sfxGain = sfxGain

      // UI bus -> compressor (always crisp, unaffected by explosion/death muffling)
      const uiGain = ctx.createGain()
      uiGain.gain.value = this.sfxVol
      uiGain.connect(comp)
      this.uiGain = uiGain

      // Announcer voice bus -> compressor (clear above ducked music + SFX)
      const voiceGain = ctx.createGain()
      voiceGain.gain.value = this.voiceVol
      voiceGain.connect(comp)
      this.voiceGain = voiceGain

      // Music bus -> pause low-pass -> duck gain -> music volume -> compressor
      const musicFilter = ctx.createBiquadFilter()
      musicFilter.type = 'lowpass'
      musicFilter.frequency.value = 22000
      const musicDuck = ctx.createGain()
      musicDuck.gain.value = 1.0
      const musicGain = ctx.createGain()
      musicGain.gain.value = this.musicVol
      musicFilter.connect(musicDuck)
      musicDuck.connect(musicGain)
      musicGain.connect(comp)
      this.musicFilter = musicFilter
      this.musicDuckGain = musicDuck
      this.musicGain = musicGain
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  /** Preloads every sample in AUDIO_MANIFEST into decoded AudioBuffers with progress callback. */
  async preloadAll(onProgress?: (loaded: number, total: number, key: AudioKey) => void): Promise<void> {
    this.resume()
    let done = 0
    const total = AUDIO_MANIFEST.length
    await Promise.all(
      AUDIO_MANIFEST.map(async (key) => {
        await this.loadBuffer(key)
        done += 1
        onProgress?.(done, total, key)
      }),
    )
  }

  private loadBuffer(key: AudioKey): Promise<AudioBuffer | null> {
    const existing = this.buffers.get(key)
    if (existing) return Promise.resolve(existing)
    const inflight = this.loading.get(key)
    if (inflight) return inflight

    const p = (async () => {
      if (!this.ctx) this.resume()
      const ctx = this.ctx
      if (!ctx) return null
      const tryExts: ('.ogg' | '.mp3')[] = this.preferredExt === '.ogg' ? ['.ogg', '.mp3'] : ['.mp3', '.ogg']
      for (const ext of tryExts) {
        try {
          const res = await fetch(`/audio/${key}${ext}`)
          if (!res.ok) continue
          const arr = await res.arrayBuffer()
          const decoded = await ctx.decodeAudioData(arr.slice(0))
          this.buffers.set(key, decoded)
          return decoded
        } catch {
          // try fallback format
        }
      }
      return null
    })()

    this.loading.set(key, p)
    return p
  }

  // ---------- Volume & Mixer Controls ----------

  setVolumes(master: number, music: number, sfx: number, voice = this.voiceVol) {
    this.masterVol = Math.max(0, Math.min(1, master))
    this.musicVol = Math.max(0, Math.min(1, music))
    this.sfxVol = Math.max(0, Math.min(1, sfx))
    this.voiceVol = Math.max(0, Math.min(1, voice))
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.masterGain?.gain.setTargetAtTime(this.muted ? 0 : this.masterVol, t, 0.025)
    this.musicGain?.gain.setTargetAtTime(this.musicVol * (this.paused ? 0.5 : 1), t, 0.03)
    this.sfxGain?.gain.setTargetAtTime(this.sfxVol, t, 0.025)
    this.uiGain?.gain.setTargetAtTime(this.sfxVol, t, 0.025)
    this.voiceGain?.gain.setTargetAtTime(this.voiceVol, t, 0.025)
  }

  setMasterVolume(v: number) {
    this.setVolumes(v, this.musicVol, this.sfxVol)
  }

  setMuted(m: boolean) {
    this.muted = m
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : this.masterVol, this.ctx.currentTime, 0.02)
    }
  }

  /** ESC Pause: lowers music by 50% and applies a warm low-pass filter. */
  setPaused(paused: boolean) {
    this.paused = paused
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.musicGain?.gain.setTargetAtTime(this.musicVol * (paused ? 0.5 : 1), t, 0.08)
    this.musicFilter?.frequency.setTargetAtTime(paused ? 680 : 22000, t, 0.08)
  }

  /** Updates the 3D Web Audio AudioListener to match the FPS camera every frame. */
  updateListener(pos: THREE.Vector3, forward: THREE.Vector3, up: THREE.Vector3) {
    const ctx = this.ctx
    if (!ctx) return
    const l = ctx.listener
    const t = ctx.currentTime
    if (l.positionX) {
      l.positionX.setValueAtTime(pos.x, t)
      l.positionY.setValueAtTime(pos.y, t)
      l.positionZ.setValueAtTime(pos.z, t)
      l.forwardX.setValueAtTime(forward.x, t)
      l.forwardY.setValueAtTime(forward.y, t)
      l.forwardZ.setValueAtTime(forward.z, t)
      l.upX.setValueAtTime(up.x, t)
      l.upY.setValueAtTime(up.y, t)
      l.upZ.setValueAtTime(up.z, t)
    }
  }

  // ---------- Core Sample Playback Helpers ----------

  private playSample(
    key: AudioKey,
    opts: {
      bus?: 'sfx' | 'ui' | 'music'
      volume?: number
      rate?: number
      pos?: THREE.Vector3 | null
      loop?: boolean
    } = {},
  ): AudioBufferSourceNode | null {
    if (this.muted || this.masterVol <= 0.001) return null
    if (!this.ctx) this.resume()
    const ctx = this.ctx
    if (!ctx || ctx.state === 'suspended') return null

    const buf = this.buffers.get(key)
    if (!buf) {
      void this.loadBuffer(key)
      return null
    }

    const src = ctx.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = opts.rate ?? 1
    src.loop = Boolean(opts.loop)

    const gain = ctx.createGain()
    gain.gain.value = opts.volume ?? 1

    const dest =
      opts.bus === 'ui' ? this.uiGain : opts.bus === 'music' ? this.musicFilter : this.sfxGain
    if (!dest) return null

    src.connect(gain)
    if (opts.pos && opts.bus !== 'ui' && opts.bus !== 'music') {
      const panner = ctx.createPanner()
      panner.panningModel = 'HRTF'
      panner.distanceModel = 'inverse'
      panner.refDistance = 2
      panner.maxDistance = 80
      panner.rolloffFactor = 1.15
      panner.positionX.value = opts.pos.x
      panner.positionY.value = opts.pos.y
      panner.positionZ.value = opts.pos.z
      gain.connect(panner)
      panner.connect(dest)
    } else {
      gain.connect(dest)
    }

    // Limit simultaneous SFX voices to 16 on mobile to prevent audio glitching & CPU spikes
    if (this.isMobile && opts.bus !== 'music') {
      while (this.activeSfxVoices.length >= 16) {
        const oldest = this.activeSfxVoices.shift()
        try { oldest?.stop() } catch { /* ignore */ }
      }
      this.activeSfxVoices.push(src)
      src.addEventListener('ended', () => {
        const i = this.activeSfxVoices.indexOf(src)
        if (i >= 0) this.activeSfxVoices.splice(i, 1)
      })
    }

    src.start(ctx.currentTime)
    return src
  }

  // ---------- Music System (Crossfading + Ducking) ----------

  playMusic(track: MusicTrack, fadeSec = 1.5) {
    if (this.currentTrack === track && this.currentMusicSrc) return
    if (!this.ctx || this.ctx.state !== 'running') {
      this.pendingTrack = track
      void this.loadBuffer(track)
      return
    }
    const buf = this.buffers.get(track)
    if (!buf) {
      this.pendingTrack = track
      void this.loadBuffer(track).then((loaded) => {
        if (loaded && this.pendingTrack === track) {
          this.pendingTrack = null
          this.playMusic(track, fadeSec)
        }
      })
      return
    }

    const ctx = this.ctx
    const t = ctx.currentTime
    // Crossfade out previous track cleanly
    if (this.currentMusicSrc && this.currentMusicGain) {
      const oldSrc = this.currentMusicSrc
      const oldGain = this.currentMusicGain
      oldGain.gain.cancelScheduledValues(t)
      oldGain.gain.setValueAtTime(oldGain.gain.value, t)
      oldGain.gain.linearRampToValueAtTime(0.0001, t + fadeSec)
      window.setTimeout(() => {
        try { oldSrc.stop() } catch { /* already stopped */ }
      }, fadeSec * 1000 + 80)
    }

    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(1.0, t + fadeSec)
    src.connect(g)
    if (this.musicFilter) g.connect(this.musicFilter)
    src.start(t)

    this.currentTrack = track
    this.currentMusicSrc = src
    this.currentMusicGain = g
  }

  fadeOutMusic(fadeSec = 0.8) {
    this.pendingTrack = null
    if (!this.ctx || !this.currentMusicSrc || !this.currentMusicGain) return
    const t = this.ctx.currentTime
    const oldSrc = this.currentMusicSrc
    const oldGain = this.currentMusicGain
    oldGain.gain.cancelScheduledValues(t)
    oldGain.gain.setValueAtTime(oldGain.gain.value, t)
    oldGain.gain.linearRampToValueAtTime(0.0001, t + fadeSec)
    this.currentTrack = null
    this.currentMusicSrc = null
    this.currentMusicGain = null
    window.setTimeout(() => {
      try { oldSrc.stop() } catch { /* ignore */ }
    }, fadeSec * 1000 + 80)
  }

  /** Ducks music by -8dB (~0.4x) for 400ms on explosions and kills. */
  duckMusic() {
    if (!this.ctx || !this.musicDuckGain) return
    const t = this.ctx.currentTime
    this.musicDuckGain.gain.cancelScheduledValues(t)
    this.musicDuckGain.gain.setTargetAtTime(0.4, t, 0.02)
    this.musicDuckGain.gain.setTargetAtTime(1.0, t + 0.4, 0.14)
  }

  /** Brief 0.5s low-pass muffled-ears effect on close explosions. */
  private triggerMuffledEars() {
    if (!this.ctx || !this.sfxFilter || this.deadFilterActive) return
    const t = this.ctx.currentTime
    this.sfxFilter.frequency.cancelScheduledValues(t)
    this.sfxFilter.frequency.setTargetAtTime(480, t, 0.02)
    this.sfxFilter.frequency.setTargetAtTime(22000, t + 0.5, 0.18)
  }

  // ---------- 1. Weapons (Own Non-Positional + Bot 3D Positional) ----------

  shot(id: WeaponId) {
    const key = WEAPON_FIRE_KEY[id]
    const pool = this.weaponVoices.get(id) ?? []
    // Cap at 6 concurrent voices per weapon
    while (pool.length >= 6) {
      const oldest = pool.shift()
      try { oldest?.stop() } catch { /* ignore */ }
    }
    const rate = 0.95 + Math.random() * 0.1 // ±5% pitch variation
    const db = (Math.random() * 4 - 2) // ±2dB volume variation
    const vol = Math.pow(10, db / 20) * 0.92
    const src = this.playSample(key, { volume: vol, rate })
    if (src) {
      pool.push(src)
      this.weaponVoices.set(id, pool)
      src.onended = () => {
        const i = pool.indexOf(src)
        if (i >= 0) pool.splice(i, 1)
      }
    }
  }

  botShot(distOrPos: number | THREE.Vector3) {
    const rate = 0.94 + Math.random() * 0.12
    if (distOrPos instanceof THREE.Vector3) {
      this.playSample('weapons/volt_fire', { volume: 0.72, rate, pos: distOrPos })
    } else {
      const k = Math.max(0.08, Math.min(0.65, 1 - distOrPos / 60))
      this.playSample('weapons/volt_fire', { volume: k, rate })
    }
  }

  reload() { this.playSample('weapons/reload', { volume: 0.85 }) }
  empty() { this.playSample('weapons/empty_click', { volume: 0.75 }) }
  adsToggle(entering: boolean) { this.playSample(entering ? 'weapons/ads_in' : 'weapons/ads_out', { volume: 0.55 }) }

  // ---------- 2. Combat & Kill Feedback ----------

  hit(headshot: boolean) {
    this.playSample(headshot ? 'combat/hit_head' : 'combat/hit_body', {
      bus: 'ui',
      volume: headshot ? 0.95 : 0.8,
      rate: 0.97 + Math.random() * 0.06,
    })
  }

  killConfirm(headshot: boolean, streak = 1) {
    this.duckMusic()
    const semitones = [0, 2, 4, 7, 12][Math.min(4, Math.max(0, streak - 1))]
    const rate = Math.pow(2, semitones / 12)
    this.playSample('combat/kill_confirm', { bus: 'ui', volume: headshot ? 1.0 : 0.88, rate })
  }

  hurt(_hpAfter = 100, shieldBroke = false) {
    this.playSample('combat/player_hurt', { volume: 0.85 })
    if (shieldBroke) this.playSample('combat/shield_break', { bus: 'ui', volume: 0.92 })
  }

  death() {
    this.deadFilterActive = true
    this.playSample('combat/death', { bus: 'ui', volume: 0.9 })
    if (this.ctx && this.sfxFilter) {
      this.sfxFilter.frequency.setTargetAtTime(320, this.ctx.currentTime, 0.12)
    }
  }

  respawn() {
    this.deadFilterActive = false
    if (this.ctx && this.sfxFilter) {
      this.sfxFilter.frequency.setTargetAtTime(22000, this.ctx.currentTime, 0.14)
    }
    this.playSample('combat/respawn', { bus: 'ui', volume: 0.85 })
  }

  // ---------- 3. Bombs / Grenades ----------

  grenadeThrow() { this.playSample('bomb/throw', { volume: 0.85 }) }

  grenadeBounce(intensity = 0.7, pos?: THREE.Vector3) {
    this.playSample('bomb/bounce', { volume: Math.max(0.2, Math.min(1, intensity)) * 0.75, rate: 0.92 + Math.random() * 0.16, pos })
  }

  explosion(dist = 5, pos?: THREE.Vector3) {
    this.duckMusic()
    if (dist < 9) this.triggerMuffledEars()
    const vol = pos ? 1.1 : Math.max(0.25, Math.min(1, 1 - dist / 50))
    this.playSample('bomb/explosion', { volume: vol, pos })
  }

  // ---------- 4. Movement & Arena Props ----------

  step(speed = 5, pos?: THREE.Vector3, isEnemy = false) {
    this.stepIdx = (this.stepIdx + 1) % 4
    const key = `movement/footstep_${this.stepIdx + 1}` as AudioKey
    const baseVol = pos ? (isEnemy ? 0.75 : 0.42) : Math.max(0.32, Math.min(0.62, speed / 7.5))
    this.playSample(key, { volume: baseVol, rate: 0.94 + Math.random() * 0.12, pos })
  }

  jump() { this.playSample('movement/jump', { volume: 0.55 }) }
  land(fallSpeed = 4) { this.playSample('movement/land', { volume: Math.max(0.3, Math.min(0.9, fallSpeed / 9)) }) }
  jetpack() { this.playSample('movement/jetpack_loop', { volume: 0.78 }) }
  jumpPad() { this.playSample('movement/launch_pad', { volume: 0.88 }) }

  pickupMedkit(pos?: THREE.Vector3) { this.playSample('pickups/medkit', { volume: 0.82, pos }) }
  pickupShield(pos?: THREE.Vector3) { this.playSample('pickups/shield', { volume: 0.82, pos }) }
  pickupAmmo(pos?: THREE.Vector3) { this.playSample('pickups/ammo', { volume: 0.82, pos }) }
  pickupCrate(pos?: THREE.Vector3) { this.playSample('pickups/crate_open', { volume: 0.88, pos }) }
  supplyPodIncoming(pos?: THREE.Vector3) { this.playSample('pickups/supply_pod_incoming', { volume: 0.9, pos }) }
  buy() { this.pickupCrate() }

  // ---------- 5. UI & Match Flow ----------

  uiHover() {
    const now = performance.now()
    if (now - this.lastHoverAt < 50) return
    this.lastHoverAt = now
    this.playSample('ui/hover', { bus: 'ui', volume: 0.32 })
  }

  uiClick() { this.playSample('ui/click', { bus: 'ui', volume: 0.55 }) }
  matchFound() { this.playSample('ui/match_found', { bus: 'ui', volume: 0.92 }) }
  countdownTick(final = false) { this.playSample('ui/countdown_beep', { bus: 'ui', volume: 0.82, rate: final ? 1.35 : 1.0 }) }
  warningTick(secLeft: number) { this.playSample('ui/warning_tick', { bus: 'ui', volume: secLeft <= 3 ? 0.9 : 0.65, rate: secLeft <= 3 ? 1.18 : 1.0 }) }
  roundStart() { this.countdownTick(true) }

  matchResult(victory: boolean) {
    this.fadeOutMusic(0.5)
    this.playSample(victory ? 'music/victory_sting' : 'music/defeat_sting', { bus: 'music', volume: 1.0 })
    window.setTimeout(() => this.playMusic('music/lobby_theme', 1.5), 2400)
  }

  // ---------- 6. Esports Announcer Priority Queue + -6dB Ducking ----------

  /**
   * Queues an announcer voice line. Only one voice line plays at a time;
   * pending lines are sorted by priority (ace > penta > quadra > triple > double > first_blood > others).
   * Music and SFX duck by -6dB (0.5x) while a voice line is playing.
   */
  announce(key: VoiceKey) {
    if (this.muted || this.masterVol <= 0.001 || this.voiceVol <= 0.001) return
    if (!this.ctx) this.resume()
    if (!this.ctx || this.ctx.state === 'suspended') return
    if (!this.voiceQueue.includes(key)) {
      this.voiceQueue.push(key)
      this.voiceQueue.sort((a, b) => VOICE_PRIORITY[b] - VOICE_PRIORITY[a])
      if (this.voiceQueue.length > 3) this.voiceQueue.length = 3
    }
    if (!this.activeVoiceSrc) this.pumpVoiceQueue()
  }

  private pumpVoiceQueue() {
    if (this.activeVoiceSrc || this.voiceQueue.length === 0) return
    const next = this.voiceQueue.shift()!
    const ctx = this.ctx
    if (!ctx || !this.voiceGain) return
    const buf = this.buffers.get(next)
    if (!buf) {
      void this.loadBuffer(next).then((loaded) => {
        if (loaded && !this.activeVoiceSrc) {
          this.voiceQueue.unshift(next)
          this.pumpVoiceQueue()
        }
      })
      return
    }
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.connect(this.voiceGain)
    this.activeVoiceSrc = src

    // Duck music & SFX by -6dB (~0.5x) while announcer speaks
    const t = ctx.currentTime
    this.musicDuckGain?.gain.setTargetAtTime(0.5, t, 0.03)
    this.sfxDuckGain?.gain.setTargetAtTime(0.5, t, 0.03)

    src.onended = () => {
      if (this.activeVoiceSrc === src) this.activeVoiceSrc = null
      if (this.voiceQueue.length > 0) {
        this.pumpVoiceQueue()
      } else if (this.ctx) {
        const endT = this.ctx.currentTime
        this.musicDuckGain?.gain.setTargetAtTime(1.0, endT, 0.12)
        this.sfxDuckGain?.gain.setTargetAtTime(1.0, endT, 0.12)
      }
    }
    src.start(t)
  }

  stopMatchAudio() {
    this.deadFilterActive = false
    this.setPaused(false)
    this.voiceQueue = []
    if (this.activeVoiceSrc) {
      try { this.activeVoiceSrc.stop() } catch { /* ignore */ }
      this.activeVoiceSrc = null
    }
    if (this.ctx) {
      const t = this.ctx.currentTime
      this.sfxFilter?.frequency.setTargetAtTime(22000, t, 0.05)
      this.sfxDuckGain?.gain.setTargetAtTime(1.0, t, 0.05)
      this.musicDuckGain?.gain.setTargetAtTime(1.0, t, 0.05)
    }
    this.playMusic('music/lobby_theme', 1.5)
  }
}

/** Shared singleton SoundEngine used by the 3D engine, preloader, and React UI. */
export const soundEngine = new SoundEngine()
