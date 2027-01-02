import * as THREE from 'three'
import { lineOfSight, type AABB, type JumpPad } from './collision'

const HALF = 50
const N = 100

/** Playable island bounds (keeps bots strictly inside the Tech Outpost arena). */
export const ARENA_BOUNDS = {
  minX: -43,
  maxX: 43,
  minZ: -35,
  maxZ: 35,
}

export type LaneId = 'left' | 'mid' | 'right'

/** Predefined 2-1-2 tactical lane routes across Tech Outpost (West = Blue, East = Red). */
export const LANE_WAYPOINTS: Record<LaneId, THREE.Vector3[]> = {
  left: [
    new THREE.Vector3(-24, 0, -14),
    new THREE.Vector3(-12, 0, -22),
    new THREE.Vector3(0, 0, -25),
    new THREE.Vector3(12, 0, -22),
    new THREE.Vector3(24, 0, -14),
  ],
  mid: [
    new THREE.Vector3(-22, 0, 0),
    new THREE.Vector3(-11, 0, -4),
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(11, 0, 4),
    new THREE.Vector3(22, 0, 0),
  ],
  right: [
    new THREE.Vector3(-24, 0, 14),
    new THREE.Vector3(-10, 0, 22),
    new THREE.Vector3(4, 0, 24),
    new THREE.Vector3(14, 0, 20),
    new THREE.Vector3(24, 0, 14),
  ],
}

export interface NavLink {
  from: THREE.Vector3
  to: THREE.Vector3
  kind: 'jumppad'
}

class MinHeap {
  private f: number[] = []
  private v: number[] = []

  get size() {
    return this.v.length
  }

  push(value: number, priority: number) {
    this.f.push(priority)
    this.v.push(value)
    let i = this.v.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.f[p] <= this.f[i]) break
      this.swap(i, p)
      i = p
    }
  }

  pop(): number {
    const top = this.v[0]
    const lastF = this.f.pop() as number
    const lastV = this.v.pop() as number
    if (this.v.length > 0) {
      this.f[0] = lastF
      this.v[0] = lastV
      let i = 0
      for (;;) {
        const l = i * 2 + 1
        const r = l + 1
        let m = i
        if (l < this.v.length && this.f[l] < this.f[m]) m = l
        if (r < this.v.length && this.f[r] < this.f[m]) m = r
        if (m === i) break
        this.swap(i, m)
        i = m
      }
    }
    return top
  }

  private swap(a: number, b: number) {
    ;[this.f[a], this.f[b]] = [this.f[b], this.f[a]]
    ;[this.v[a], this.v[b]] = [this.v[b], this.v[a]]
  }
}

/**
 * One-meter walkability navmesh grid built from Tech Outpost colliders & arena bounds,
 * supporting A* pathfinding, string-pulling, cover search, nearest-walkable recovery,
 * and predefined jump-pad nav links.
 */
export class NavGrid {
  private blocked = new Uint8Array(N * N)
  /** Free positions hugging tall cover obstacles; bots use these for TAKE_COVER / reload. */
  readonly coverPoints: THREE.Vector3[] = []
  /** Predefined jump-pad nav links so bots only trigger pads intentionally. */
  readonly navLinks: NavLink[] = []

  constructor(colliders: AABB[], radius = 0.55, jumpPads: JumpPad[] = []) {
    // Block everything outside safe playable island bounds so bots never walk off the cliff
    for (let ix = 0; ix < N; ix++) {
      for (let iz = 0; iz < N; iz++) {
        const cx = ix + 0.5 - HALF
        const cz = iz + 0.5 - HALF
        if (
          cx < ARENA_BOUNDS.minX ||
          cx > ARENA_BOUNDS.maxX ||
          cz < ARENA_BOUNDS.minZ ||
          cz > ARENA_BOUNDS.maxZ
        ) {
          this.blocked[ix * N + iz] = 1
        }
      }
    }

    const tall: AABB[] = []
    for (const b of colliders) {
      if (b.maxY <= 0.45 || b.minY > 1.55) continue
      const x0 = Math.max(0, Math.floor(b.minX - radius + HALF))
      const x1 = Math.min(N - 1, Math.floor(b.maxX + radius + HALF))
      const z0 = Math.max(0, Math.floor(b.minZ - radius + HALF))
      const z1 = Math.min(N - 1, Math.floor(b.maxZ + radius + HALF))
      for (let ix = x0; ix <= x1; ix++) {
        for (let iz = z0; iz <= z1; iz++) {
          const cx = ix + 0.5 - HALF
          const cz = iz + 0.5 - HALF
          if (cx > b.minX - radius && cx < b.maxX + radius && cz > b.minZ - radius && cz < b.maxZ + radius) {
            this.blocked[ix * N + iz] = 1
          }
        }
      }
      if (b.maxY >= 1.15) tall.push(b)
    }

    for (const b of tall) {
      const cx = (b.minX + b.maxX) / 2
      const cz = (b.minZ + b.maxZ) / 2
      const hx = (b.maxX - b.minX) / 2 + 0.95
      const hz = (b.maxZ - b.minZ) / 2 + 0.95
      for (const [sx, sz] of [
        [-1, -1],
        [0, -1],
        [1, -1],
        [-1, 0],
        [1, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
      ]) {
        const x = cx + sx * hx
        const z = cz + sz * hz
        if (!this.isBlocked(x, z)) this.coverPoints.push(new THREE.Vector3(x, 0, z))
      }
    }

    for (const pad of jumpPads) {
      const dirX = pad.pos.x >= 0 ? 1 : -1
      const to = new THREE.Vector3(pad.pos.x + dirX * 5.5, 4.2, pad.pos.z)
      this.navLinks.push({ from: pad.pos.clone(), to, kind: 'jumppad' })
    }
  }

  private idx(x: number, z: number) {
    const ix = Math.max(0, Math.min(N - 1, Math.floor(x + HALF)))
    const iz = Math.max(0, Math.min(N - 1, Math.floor(z + HALF)))
    return ix * N + iz
  }

  isBlocked(x: number, z: number) {
    if (x < ARENA_BOUNDS.minX || x > ARENA_BOUNDS.maxX || z < ARENA_BOUNDS.minZ || z > ARENA_BOUNDS.maxZ) return true
    return this.blocked[this.idx(x, z)] === 1
  }

  private center(i: number, y = 0) {
    return new THREE.Vector3(Math.floor(i / N) + 0.5 - HALF, y, (i % N) + 0.5 - HALF)
  }

  /** Closest walkable cell index around a world position (widens search up to 14m). */
  private nearestFree(x: number, z: number): number {
    const cx = THREE.MathUtils.clamp(x, ARENA_BOUNDS.minX + 1, ARENA_BOUNDS.maxX - 1)
    const cz = THREE.MathUtils.clamp(z, ARENA_BOUNDS.minZ + 1, ARENA_BOUNDS.maxZ - 1)
    const start = this.idx(cx, cz)
    if (!this.blocked[start]) return start
    const sx = Math.floor(start / N)
    const sz = start % N
    for (let r = 1; r <= 14; r++) {
      let best = -1
      let bestD = Infinity
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
          const ix = sx + dx
          const iz = sz + dz
          if (ix < 0 || iz < 0 || ix >= N || iz >= N || this.blocked[ix * N + iz]) continue
          const d = dx * dx + dz * dz
          if (d < bestD) {
            bestD = d
            best = ix * N + iz
          }
        }
      }
      if (best >= 0) return best
    }
    return start
  }

  /** Nearest guaranteed-walkable world point (used for stuck-recovery & safe spawns). */
  nearestWalkable(pos: THREE.Vector3): THREE.Vector3 {
    return this.center(this.nearestFree(pos.x, pos.z), pos.y)
  }

  /** A random walkable point within radius of a position. */
  randomNear(x: number, z: number, radius: number): THREE.Vector3 {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * radius
      const px = x + Math.cos(a) * r
      const pz = z + Math.sin(a) * r
      if (!this.isBlocked(px, pz)) return new THREE.Vector3(px, 0, pz)
    }
    return this.center(this.nearestFree(x, z))
  }

  /** Finds the nearest cover spot within `maxDist` that actually breaks line-of-sight to `threatEye`. */
  findCoverFrom(
    pos: THREE.Vector3,
    threatEye: THREE.Vector3,
    colliders: AABB[],
    maxDist = 18,
  ): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null
    let bestScore = Infinity
    const probe = new THREE.Vector3()
    for (const c of this.coverPoints) {
      const d = pos.distanceTo(c)
      if (d < 1.5 || d > maxDist) continue
      probe.set(c.x, Math.max(pos.y, 0) + 1.35, c.z)
      if (!lineOfSight(colliders, probe, threatEye)) {
        // Prefer close cover that isn't right next to the threat
        const threatD = c.distanceTo(threatEye)
        const score = d - Math.min(8, threatD * 0.25)
        if (score < bestScore) {
          bestScore = score
          best = c
        }
      }
    }
    return best ? best.clone() : null
  }

  private clearLine(a: THREE.Vector3, b: THREE.Vector3) {
    const len = a.distanceTo(b)
    const steps = Math.ceil(len / 0.45)
    for (let i = 1; i < steps; i++) {
      const t = i / steps
      if (this.isBlocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false
    }
    return true
  }

  /** A* over the grid, then string-pulled into a short list of waypoints. */
  findPath(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
    const s = this.nearestFree(from.x, from.z)
    const g = this.nearestFree(to.x, to.z)
    if (s === g) return [this.center(g)]
    const cost = new Float32Array(N * N).fill(Infinity)
    const parent = new Int32Array(N * N).fill(-1)
    const closed = new Uint8Array(N * N)
    const open = new MinHeap()
    const gx = Math.floor(g / N)
    const gz = g % N
    const h = (i: number) => {
      const dx = Math.abs(Math.floor(i / N) - gx)
      const dz = Math.abs((i % N) - gz)
      return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz)
    }
    cost[s] = 0
    open.push(s, h(s))
    let found = false
    let guard = 0
    while (open.size > 0 && guard++ < 5000) {
      const cur = open.pop()
      if (closed[cur]) continue
      closed[cur] = 1
      if (cur === g) {
        found = true
        break
      }
      const cx = Math.floor(cur / N)
      const cz = cur % N
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (!dx && !dz) continue
          const nx = cx + dx
          const nz = cz + dz
          if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue
          const ni = nx * N + nz
          if (this.blocked[ni] || closed[ni]) continue
          if (dx && dz && (this.blocked[(cx + dx) * N + cz] || this.blocked[cx * N + cz + dz])) continue
          const c = cost[cur] + (dx && dz ? Math.SQRT2 : 1)
          if (c < cost[ni]) {
            cost[ni] = c
            parent[ni] = cur
            open.push(ni, c + h(ni))
          }
        }
      }
    }
    if (!found) return []
    const cells: THREE.Vector3[] = []
    for (let c = g; c !== -1 && c !== s; c = parent[c]) cells.push(this.center(c))
    cells.reverse()
    cells.push(this.isBlocked(to.x, to.z) ? this.center(g) : to.clone().setY(0))
    const out: THREE.Vector3[] = []
    let anchor = from
    let i = 0
    while (i < cells.length) {
      let j = cells.length - 1
      while (j > i && !this.clearLine(anchor, cells[j])) j--
      out.push(cells[j])
      anchor = cells[j]
      i = j + 1
    }
    return out
  }
}
