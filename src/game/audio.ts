import { soundEngine, SoundEngine, type MusicTrack, type VoiceKey } from './audio/soundEngine'

/**
 * Clean facade over the sample-based SoundEngine singleton (ZERO oscillators).
 */
export class GameAudio {
  private readonly engine: SoundEngine = soundEngine

  get muted() { return this.engine.muted }
  set muted(v: boolean) { this.engine.setMuted(v) }

  resume() { this.engine.resume() }
  setMusicVolume(v: number) { this.engine.setMasterVolume(v) }
  setVolumes(master: number, music: number, sfx: number, voice?: number) { this.engine.setVolumes(master, music, sfx, voice) }
  announce(key: VoiceKey) { this.engine.announce(key) }
  setPaused(paused: boolean) { this.engine.setPaused(paused) }
  setMusicIntensity(_v: number) { /* music tracks crossfade cleanly via playMusic() */ }
  playMusic(track: MusicTrack, fadeSec = 1.5) { this.engine.playMusic(track, fadeSec) }
  fadeOutMusic(fadeSec = 0.8) { this.engine.fadeOutMusic(fadeSec) }
  stopMusic() { this.engine.stopMatchAudio() }

  updateListener = this.engine.updateListener.bind(this.engine)
  shot = this.engine.shot.bind(this.engine)
  botShot = this.engine.botShot.bind(this.engine)
  hit = this.engine.hit.bind(this.engine)
  killConfirm = this.engine.killConfirm.bind(this.engine)
  hurt = this.engine.hurt.bind(this.engine)
  death = this.engine.death.bind(this.engine)
  reload = this.engine.reload.bind(this.engine)
  empty = this.engine.empty.bind(this.engine)
  adsToggle = this.engine.adsToggle.bind(this.engine)
  grenadeThrow = this.engine.grenadeThrow.bind(this.engine)
  grenadeBounce = this.engine.grenadeBounce.bind(this.engine)
  explosion = this.engine.explosion.bind(this.engine)
  step = this.engine.step.bind(this.engine)
  jump = this.engine.jump.bind(this.engine)
  land = this.engine.land.bind(this.engine)
  jetpack = this.engine.jetpack.bind(this.engine)
  jumpPad = this.engine.jumpPad.bind(this.engine)
  pickupMedkit = this.engine.pickupMedkit.bind(this.engine)
  pickupShield = this.engine.pickupShield.bind(this.engine)
  pickupAmmo = this.engine.pickupAmmo.bind(this.engine)
  pickupCrate = this.engine.pickupCrate.bind(this.engine)
  supplyPodIncoming = this.engine.supplyPodIncoming.bind(this.engine)
  buy = this.engine.buy.bind(this.engine)
  respawn = this.engine.respawn.bind(this.engine)
  roundStart = this.engine.roundStart.bind(this.engine)
  countdownTick = this.engine.countdownTick.bind(this.engine)
  warningTick = this.engine.warningTick.bind(this.engine)
  matchResult = this.engine.matchResult.bind(this.engine)
}

export function playUiClick() { soundEngine.uiClick() }
export function playUiHover() { soundEngine.uiHover() }
export function playMatchFound() { soundEngine.matchFound() }

export { soundEngine }
