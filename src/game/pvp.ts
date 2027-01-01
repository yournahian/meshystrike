import * as THREE from 'three'
import type { NetClient, WelcomeMsg } from '@/net/client'
import type { GameAudio } from './audio'
import type { Effects } from './effects'
import { MP, type PlayerState, type ScoreRow, type ServerMsg } from './mpShared'
import { RemotePlayers } from './remotes'
import type { PvpSnapshot, WeaponId } from './types'

/** What the engine does in response to server events about the local player. */
export interface PvpBridge {
  setHp: (hp: number) => void
  /** Where the local player stands, used to throw ragdolls away from the shooter. */
  position: () => THREE.Vector3
  damaged: (from: THREE.Vector3 | null) => void
  died: (killer: string) => void
  respawn: (spawn: [number, number]) => void
  feed: (text: string, hs: boolean) => void
  matchEnded: () => void
  matchStarted: () => void
}

/** Client side of a multiplayer match: network messages in, remote players and scoreboard out. */
export class PvpController {
  readonly remotes: RemotePlayers
  readonly myId: string
  readonly code: string
  readonly global: boolean
  ended = false
  private scores: ScoreRow[]
  private endsAt: number
  private winnerId = ''
  private nextAt = 0
  private killer = ''
  private respawnAt = 0
  private dead = false
  private sendT = 0

  constructor(
    private net: NetClient,
    welcome: WelcomeMsg,
    private myName: string,
    scene: THREE.Scene,
    fx: Effects,
    audio: GameAudio,
    private bridge: PvpBridge,
  ) {
    this.myId = welcome.id
    this.code = welcome.code
    this.global = welcome.global
    this.scores = welcome.scores
    this.endsAt = welcome.endsAt
    this.remotes = new RemotePlayers(scene, fx, audio)
    for (const p of welcome.players) this.remotes.add(p.id, p.name, p.s, p.alive)
    net.setHandler((m) => this.onMessage(m))
  }

  get secondsLeft() {
    return Math.max(0, Math.ceil((this.endsAt - Date.now()) / 1000))
  }

  private nameOf(id: string) {
    return id === this.myId ? 'You' : this.remotes.nameOf(id)
  }

  private onMessage(m: ServerMsg) {
    switch (m.t) {
      case 'joined':
        this.remotes.add(m.id, m.name, null, true)
        this.bridge.feed(`${m.name} joined`, false)
        break
      case 'left':
        this.bridge.feed(`${this.remotes.nameOf(m.id)} left`, false)
        this.remotes.remove(m.id)
        break
      case 'state':
        this.remotes.setState(m.id, m.s)
        break
      case 'shot':
        this.remotes.shot(m.id, m.w, m.from, m.to)
        break
      case 'hp':
        this.bridge.setHp(m.hp)
        this.bridge.damaged(this.remotes.positionOf(m.from))
        break
      case 'kill': {
        const killer = this.nameOf(m.killer)
        const victim = this.nameOf(m.victim)
        this.bridge.feed(`${killer} eliminated ${victim}`, m.head)
        if (m.victim === this.myId) {
          this.dead = true
          this.killer = killer
          this.respawnAt = Date.now() + MP.respawnMs
          this.bridge.setHp(0)
          this.bridge.died(killer)
        } else {
          const from = m.killer === this.myId ? this.bridge.position() : this.remotes.positionOf(m.killer)
          const to = this.remotes.positionOf(m.victim)
          this.remotes.setAlive(m.victim, false, undefined, from && to ? to.clone().sub(from).setY(0).normalize() : undefined)
        }
        break
      }
      case 'respawn':
        if (m.id === this.myId) {
          this.dead = false
          this.bridge.respawn(m.spawn)
        } else this.remotes.setAlive(m.id, true, m.spawn)
        break
      case 'scores':
        this.scores = m.scores
        this.endsAt = m.endsAt
        break
      case 'matchEnd':
        this.ended = true
        this.scores = m.scores
        this.winnerId = m.winner
        this.nextAt = m.nextAt
        this.bridge.matchEnded()
        break
      case 'matchStart':
        this.ended = false
        this.scores = m.scores
        this.endsAt = m.endsAt
        this.bridge.matchStarted()
        break
      default:
        break
    }
  }

  /** Runs every frame; sends the local state at a fixed rate while alive. */
  update(dt: number, state: PlayerState | null) {
    this.remotes.update(dt)
    this.sendT += dt
    if (state && this.sendT >= 1 / MP.stateHz) {
      this.sendT = 0
      this.net.send({ t: 'state', s: state })
    }
  }

  sendShot(w: WeaponId, from: THREE.Vector3, to: THREE.Vector3) {
    this.net.send({ t: 'shot', w, from: [from.x, from.y, from.z], to: [to.x, to.y, to.z] })
  }

  sendHit(target: string, head: boolean, w: WeaponId) {
    this.net.send({ t: 'hit', target, head, w })
  }

  snapshot(): PvpSnapshot {
    const now = Date.now()
    return {
      code: this.code,
      global: this.global,
      myId: this.myId,
      myName: this.myName,
      scores: this.scores,
      secondsLeft: Math.max(0, Math.ceil((this.endsAt - now) / 1000)),
      killLimit: MP.killLimit,
      ended: this.ended,
      winnerName: this.nameOf(this.winnerId) === 'You' ? this.myName : this.nameOf(this.winnerId),
      winnerIsMe: this.winnerId === this.myId,
      nextIn: Math.max(0, Math.ceil((this.nextAt - now) / 1000)),
      dead: this.dead,
      killedBy: this.killer,
      respawnIn: Math.max(0, Math.ceil((this.respawnAt - now) / 1000)),
    }
  }

  dispose() {
    this.net.close()
    this.remotes.dispose()
  }
}
