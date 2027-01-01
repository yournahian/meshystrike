import * as THREE from 'three'

export interface AABB {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
}

export interface JumpPad {
  pos: THREE.Vector3
  radius: number
  launchY: number
}

export const STEP_HEIGHT = 0.55

const downRay = new THREE.Raycaster()
const downDir = new THREE.Vector3(0, -1, 0)
const rayOrigin = new THREE.Vector3()
const worldRay = new THREE.Raycaster()
const tmpNormalMat = new THREE.Matrix3()

export function aabbFromCenter(cx: number, cz: number, w: number, d: number, h: number, y0 = 0): AABB {
  return { minX: cx - w / 2, maxX: cx + w / 2, minY: y0, maxY: y0 + h, minZ: cz - d / 2, maxZ: cz + d / 2 }
}

/** Ray vs AABB (slab method). Returns hit distance and the surface normal, or null. */
export function rayAABB(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  b: AABB,
  maxT: number,
  normal?: THREE.Vector3,
): number | null {
  let tmin = 0
  let tmax = maxT
  let nx = 0
  let ny = 0
  let nz = 0
  const axes: [number, number, number, number, number][] = [
    [ox, dx, b.minX, b.maxX, 0],
    [oy, dy, b.minY, b.maxY, 1],
    [oz, dz, b.minZ, b.maxZ, 2],
  ]
  for (const [o, d, lo, hi, axis] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return null
      continue
    }
    let t1 = (lo - o) / d
    let t2 = (hi - o) / d
    let sign = -1
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
      sign = 1
    }
    if (t1 > tmin) {
      tmin = t1
      nx = axis === 0 ? sign : 0
      ny = axis === 1 ? sign : 0
      nz = axis === 2 ? sign : 0
    }
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return null
  }
  if (normal) normal.set(nx, ny, nz)
  return tmin
}

/** Ray vs sphere. Returns hit distance or null. */
export function raySphere(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  cx: number, cy: number, cz: number, r: number,
): number | null {
  const lx = cx - ox
  const ly = cy - oy
  const lz = cz - oz
  const tca = lx * dx + ly * dy + lz * dz
  if (tca < 0) return null
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca
  if (d2 > r * r) return null
  return tca - Math.sqrt(r * r - d2)
}

/** Nearest world hit along a ray (checks AABBs and optional solid map meshes). */
export function raycastWorld(
  colliders: AABB[],
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxT: number,
  normal: THREE.Vector3,
  hitMeshes?: THREE.Object3D[],
): number {
  let best = maxT
  const n = new THREE.Vector3()
  for (const b of colliders) {
    const t = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, b, best, n)
    if (t !== null && t < best) {
      best = t
      normal.copy(n)
    }
  }
  if (hitMeshes && hitMeshes.length > 0) {
    worldRay.set(origin, dir)
    worldRay.near = 0.05
    worldRay.far = best
    const hits = worldRay.intersectObjects(hitMeshes, false)
    if (hits.length > 0 && hits[0].distance < best) {
      best = hits[0].distance
      if (hits[0].face) {
        tmpNormalMat.getNormalMatrix(hits[0].object.matrixWorld)
        normal.copy(hits[0].face.normal).applyMatrix3(tmpNormalMat).normalize()
      } else {
        normal.copy(dir).negate()
      }
    }
  }
  if (dir.y < -1e-6) {
    const t = -origin.y / dir.y
    if (t > 0 && t < best) {
      best = t
      normal.set(0, 1, 0)
    }
  }
  return best
}

/** Push a vertical circle out of every box it overlaps (3 passes to prevent L-corner tunneling). */
export function resolveCircle(pos: THREE.Vector3, radius: number, feetY: number, colliders: AABB[]) {
  for (let pass = 0; pass < 3; pass++) {
    let pushed = false
    for (const b of colliders) {
      if (feetY >= b.maxY - STEP_HEIGHT) continue
      if (feetY + 1.7 <= b.minY) continue
      const cx = Math.max(b.minX, Math.min(pos.x, b.maxX))
      const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ))
      const dx = pos.x - cx
      const dz = pos.z - cz
      const d2 = dx * dx + dz * dz
      if (d2 >= radius * radius) continue
      pushed = true
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2)
        pos.x = cx + (dx / d) * radius
        pos.z = cz + (dz / d) * radius
      } else {
        const left = pos.x - b.minX
        const right = b.maxX - pos.x
        const up = pos.z - b.minZ
        const down = b.maxZ - pos.z
        const m = Math.min(left, right, up, down)
        if (m === left) pos.x = b.minX - radius
        else if (m === right) pos.x = b.maxX + radius
        else if (m === up) pos.z = b.minZ - radius
        else pos.z = b.maxZ + radius
      }
    }
    if (!pushed) break
  }
}

/** Height of the highest surface under a circle that the feet can stand on (supports multi-level floors, stairs & ramps). */
export function groundHeight(
  x: number,
  z: number,
  radius: number,
  feetY: number,
  colliders: AABB[],
  walkableMeshes?: THREE.Object3D[],
): number {
  let g = 0
  for (const b of colliders) {
    if (b.maxY > feetY + STEP_HEIGHT) continue
    if (x + radius < b.minX || x - radius > b.maxX || z + radius < b.minZ || z - radius > b.maxZ) continue
    if (b.maxY > g) g = b.maxY
  }
  if (walkableMeshes && walkableMeshes.length > 0) {
    const startY = feetY + STEP_HEIGHT + 0.15
    rayOrigin.set(x, startY, z)
    downRay.set(rayOrigin, downDir)
    downRay.near = 0
    downRay.far = startY + 6
    const hits = downRay.intersectObjects(walkableMeshes, false)
    for (const h of hits) {
      if (h.point.y > feetY + STEP_HEIGHT + 0.12) continue
      if (h.face) {
        tmpNormalMat.getNormalMatrix(h.object.matrixWorld)
        const ny = h.face.normal.clone().applyMatrix3(tmpNormalMat).normalize().y
        if (ny < 0.45) continue
      }
      if (h.point.y > g) g = h.point.y
      break
    }
  }
  return g
}

/** True if the segment between two points is unobstructed. */
export function lineOfSight(colliders: AABB[], a: THREE.Vector3, b: THREE.Vector3): boolean {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = dir.length()
  if (len < 1e-4) return true
  dir.divideScalar(len)
  for (const box of colliders) {
    const t = rayAABB(a.x, a.y, a.z, dir.x, dir.y, dir.z, box, len)
    if (t !== null) return false
  }
  return true
}
