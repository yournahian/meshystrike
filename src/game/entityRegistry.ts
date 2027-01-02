import * as THREE from 'three'
import type { Bot } from './bots'

export type TeamId = 'blue' | 'red'

/** Unified combatant record shared by bots, hitscan, grenades, and damage checks. */
export interface CombatEntity {
  id: string
  callsign: string
  team: TeamId
  isBot: boolean
  alive: boolean
  health: number
  maxHealth: number
  armor: number
  /** Match clock timestamp until which spawn protection blocks incoming damage. */
  invulnUntil: number
  position: THREE.Vector3
  eyePosition: THREE.Vector3
  velocity: THREE.Vector3
  bot?: Bot
}

/** Shared team intel: spotted enemies stay visible on team radar & comms for 3.5s. */
export interface SpottedRecord {
  entityId: string
  pos: THREE.Vector3
  time: number
  reporterId: string
}

export class TeamIntel {
  private spotted = new Map<string, SpottedRecord>()

  report(entityId: string, pos: THREE.Vector3, time: number, reporterId: string) {
    const prev = this.spotted.get(entityId)
    if (prev) {
      prev.pos.copy(pos)
      prev.time = time
      prev.reporterId = reporterId
    } else {
      this.spotted.set(entityId, { entityId, pos: pos.clone(), time, reporterId })
    }
  }

  /** Returns all enemy sightings reported within `maxAge` seconds. */
  recent(now: number, maxAge = 3.5): SpottedRecord[] {
    const out: SpottedRecord[] = []
    for (const [id, rec] of this.spotted.entries()) {
      if (now - rec.time <= maxAge) out.push(rec)
      else this.spotted.delete(id)
    }
    return out
  }

  clear() {
    this.spotted.clear()
  }
}

/**
 * Single source of truth for all 10 players (human + bots) in 5v5 TDM.
 * Guarantees symmetric team targeting and strict friendly-fire prevention.
 */
export class EntityRegistry {
  private entities = new Map<string, CombatEntity>()

  clear() {
    this.entities.clear()
  }

  upsert(entity: CombatEntity) {
    this.entities.set(entity.id, entity)
  }

  remove(id: string) {
    this.entities.delete(id)
  }

  get(id: string): CombatEntity | undefined {
    return this.entities.get(id)
  }

  all(): CombatEntity[] {
    return Array.from(this.entities.values())
  }

  /** Living enemies of `team` (never teammates, never dead/respawning). */
  livingEnemiesOf(team: TeamId): CombatEntity[] {
    const out: CombatEntity[] = []
    for (const e of this.entities.values()) {
      if (e.alive && e.team !== team) out.push(e)
    }
    return out
  }

  /** Living teammates of `team`, optionally excluding `excludeId`. */
  livingTeammatesOf(team: TeamId, excludeId?: string): CombatEntity[] {
    const out: CombatEntity[] = []
    for (const e of this.entities.values()) {
      if (e.alive && e.team === team && e.id !== excludeId) out.push(e)
    }
    return out
  }

  /** Friendly-fire guard: returns true ONLY if attacker & target are on opposite teams and target is alive & unprotected. */
  canDamage(attackerTeam: TeamId, target: CombatEntity, now: number): boolean {
    if (!target.alive) return false
    if (target.team === attackerTeam) return false
    if (now < target.invulnUntil) return false
    return true
  }
}
