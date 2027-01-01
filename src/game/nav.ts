import * as THREE from 'three'
import type { AABB } from './collision'

const HALF = 50
const N = 100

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

/** One-meter walkability grid over the arena with A* paths and precomputed cover spots. */
export class NavGrid {
  private blocked = new Uint8Array(N * N)
  /** Free positions hugging tall obstacles; bots hide at these. */
  readonly coverPoints: THREE.Vector3[] = []

  constructor(colliders: AABB[], radius = 0.55) {
    for (let i = 0; i < N; i++) {
      for (const j of [0, 1, N - 2, N - 1]) {
        this.blocked[i * N + j] = 1
        this.blocked[j * N + i] = 1
      }
    }
    const tall: AABB[] = []
    for (const b of colliders) {
      if (b.maxY <= 0.4 || b.minY > 1.5) continue
      const x0 = Math.max(0, Math.floor(b.minX - radius + HALF))
      const x1 = Math.min(N - 1, Math.floor(b.maxX + radius + HALF))
      const z0 = Math.max(0, Math.floor(b.minZ - radius + HALF))
      const z1 = Math.min(N - 1, Math.floor(b.maxZ + radius + HALF))
      for (let ix = x0; ix <= x1; ix++) {
        for (let iz = z0; iz <= z1; iz++) {
          const cx = ix + 0.5 - HALF
          const cz = iz + 0.5 - HALF
          if (cx > b.minX - radius && cx < b.maxX + radius && cz > b.minZ - radius && cz < b.maxZ + radius) this.blocked[ix * N + iz] = 1
        }
      }
      if (b.maxY >= 1.1) tall.push(b)
    }
    for (const b of tall) {
      const cx = (b.minX + b.maxX) / 2
      const cz = (b.minZ + b.maxZ) / 2
      const hx = (b.maxX - b.minX) / 2 + 0.95
      const hz = (b.maxZ - b.minZ) / 2 + 0.95
      for (const [sx, sz] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
        const x = cx + sx * hx
        const z = cz + sz * hz
        if (!this.isBlocked(x, z)) this.coverPoints.push(new THREE.Vector3(x, 0, z))
      }
    }
  }

  private idx(x: number, z: number) {
    const ix = Math.max(0, Math.min(N - 1, Math.floor(x + HALF)))
    const iz = Math.max(0, Math.min(N - 1, Math.floor(z + HALF)))
    return ix * N + iz
  }

  isBlocked(x: number, z: number) {
    if (x < -HALF || x > HALF || z < -HALF || z > HALF) return true
    return this.blocked[this.idx(x, z)] === 1
  }

  private center(i: number, y = 0) {
    return new THREE.Vector3(Math.floor(i / N) + 0.5 - HALF, y, (i % N) + 0.5 - HALF)
  }

  /** Closest walkable cell index around a world position. */
  private nearestFree(x: number, z: number): number {
    const start = this.idx(x, z)
    if (!this.blocked[start]) return start
    const sx = Math.floor(start / N)
    const sz = start % N
    for (let r = 1; r < 8; r++) {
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

  /** A random walkable point within radius of a position. */
  randomNear(x: number, z: number, radius: number): THREE.Vector3 {
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * radius
      const px = x + Math.cos(a) * r
      const pz = z + Math.sin(a) * r
      if (!this.isBlocked(px, pz)) return new THREE.Vector3(px, 0, pz)
    }
    return this.center(this.nearestFree(x, z))
  }

  private clearLine(a: THREE.Vector3, b: THREE.Vector3) {
    const len = a.distanceTo(b)
    const steps = Math.ceil(len / 0.4)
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
    if (s === g) return [to.clone().setY(0)]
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
    cells.push(this.blocked[this.idx(to.x, to.z)] ? this.center(g) : to.clone().setY(0))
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
