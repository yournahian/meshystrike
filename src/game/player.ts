import * as THREE from 'three'
import { groundHeight, resolveCircle, type AABB, type JumpPad } from './collision'

export const EYE_HEIGHT = 1.65
const CROUCH_EYE_HEIGHT = 1.12
const RADIUS = 0.38
const WALK = 5.5
const CROUCH_WALK = 2.6
const GRAVITY = 20.3
const JUMP = 6.3

export interface PlayerFrame {
  step: boolean
  /** True while the player is braking hard against their own momentum (counter-strafing). */
  skid: boolean
  /** Landing impact speed, or 0 when the player did not land this frame. */
  landed: number
  /** True on the frame the player jumps off the ground. */
  jumped: boolean
  /** True on the frame a jump pad launches the player upward. */
  launched: boolean
  /** True on the frame the jetpack double-jump boost fires. */
  jetpackFired: boolean
}

/** First-person movement, look and recoil. Input state only; actions live in the engine. */
export class PlayerController {
  readonly pos = new THREE.Vector3()
  readonly vel = new THREE.Vector3()
  yaw = 0
  pitch = 0
  recoil = 0
  onGround = true
  speed = 0
  readonly keys = new Set<string>()
  /** Analog mobile joystick input (-1..1). */
  touchMoveX = 0
  touchMoveY = 0
  touchSprint = false
  touchJumpHold = false
  private touchJumpHoldT = 0
  private stepClock = 0
  private bob = 0
  lean = 0
  /** Scales camera roll from strafing; zero while aiming down sights so the sight stays level. */
  rollScale = 1
  private dip = 0
  private eyeH = EYE_HEIGHT
  private crouching = false
  private shakeYaw = 0
  private shakePitch = 0
  private shakeRoll = 0
  private padCooldown = 0
  jetpackCd = 0
  /** Remaining seconds of +8° FOV boost during jetpack or jump pad launch. */
  boostFovTimer = 0
  private spaceWasDown = false

  constructor(private camera: THREE.PerspectiveCamera) {}

  reset(spawn: THREE.Vector3, yaw = 0) {
    this.pos.copy(spawn)
    this.vel.set(0, 0, 0)
    this.yaw = yaw
    this.pitch = 0
    this.recoil = 0
    this.onGround = true
    this.speed = 0
  }

  look(dx: number, dy: number, sens: number) {
    this.yaw -= dx * sens
    this.pitch = Math.max(-1.48, Math.min(1.48, this.pitch - dy * sens))
  }

  kick(amount: number) {
    this.recoil += amount
    this.pitch = Math.min(1.48, this.pitch + amount * 0.55)
  }

  /** Exact first-person eye position (1.65m). */
  eye(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.pos.x, this.pos.y + this.eyeH, this.pos.z)
  }

  /** Returns movement events for this frame. */
  update(
    dt: number,
    colliders: AABB[],
    canMove: boolean,
    walkableMeshes?: THREE.Object3D[],
    jumpPads?: JumpPad[],
    speedMul = 1,
  ): PlayerFrame {
    const keyFwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0)
    const keySide = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0)
    const fwd = Math.abs(this.touchMoveY) > 0.01 ? this.touchMoveY : keyFwd
    const side = Math.abs(this.touchMoveX) > 0.01 ? this.touchMoveX : keySide
    this.crouching = canMove && (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyC'))
    const targetEye = this.crouching ? CROUCH_EYE_HEIGHT : EYE_HEIGHT
    this.eyeH += (targetEye - this.eyeH) * Math.min(1, 14 * dt)
    const sprintMul = this.touchSprint && !this.crouching ? 1.18 : 1
    const maxSpeed = (this.crouching ? CROUCH_WALK : WALK) * speedMul * sprintMul
    let wx = 0
    let wz = 0
    if (canMove && (Math.abs(fwd) > 0.01 || Math.abs(side) > 0.01)) {
      const sin = Math.sin(this.yaw)
      const cos = Math.cos(this.yaw)
      wx = -sin * fwd + cos * side
      wz = -cos * fwd - sin * side
      const mag = Math.min(1, Math.hypot(fwd, side))
      const l = Math.hypot(wx, wz) || 1
      wx = (wx / l) * maxSpeed * mag
      wz = (wz / l) * maxSpeed * mag
    }
    const prevSpeed = Math.hypot(this.vel.x, this.vel.z)
    const hasWish = wx !== 0 || wz !== 0
    const opposing = hasWish && this.vel.x * wx + this.vel.z * wz < -0.5
    if (this.onGround) {
      if (hasWish) {
        // CS2-style acceleration & snappy counter-strafe braking
        const rate = (opposing ? 72 : 28) * dt
        const dx = wx - this.vel.x
        const dz = wz - this.vel.z
        const len = Math.hypot(dx, dz)
        if (len <= rate) {
          this.vel.x = wx
          this.vel.z = wz
        } else {
          this.vel.x += (dx / len) * rate
          this.vel.z += (dz / len) * rate
        }
      } else if (prevSpeed > 0) {
        const drop = Math.min(prevSpeed, 44 * dt)
        this.vel.x *= (prevSpeed - drop) / prevSpeed
        this.vel.z *= (prevSpeed - drop) / prevSpeed
      }
    } else {
      const k = Math.min(1, 2.2 * dt)
      this.vel.x += (wx - this.vel.x) * k
      this.vel.z += (wz - this.vel.z) * k
    }

    if (this.padCooldown > 0) this.padCooldown -= dt
    if (this.jetpackCd > 0) this.jetpackCd = Math.max(0, this.jetpackCd - dt)
    if (this.boostFovTimer > 0) this.boostFovTimer = Math.max(0, this.boostFovTimer - dt)
    const spaceDown = this.keys.has('Space') || this.touchJumpHold
    const spaceEdge = spaceDown && !this.spaceWasDown
    this.spaceWasDown = spaceDown
    if (this.touchJumpHold && !this.onGround) this.touchJumpHoldT += dt
    else this.touchJumpHoldT = 0

    let jumped = false
    let launched = false
    let jetpackFired = false
    if (canMove && this.onGround && spaceDown) {
      this.vel.y = JUMP
      this.onGround = false
      jumped = true
    } else if (canMove && !this.onGround && (spaceEdge || this.touchJumpHoldT > 0.22) && this.jetpackCd <= 0) {
      // Double-tap Space or hold touch JUMP in mid-air activates Boost Jetpack (5s cooldown, +8° FOV boost)
      this.vel.y = 11.5
      this.jetpackCd = 5.0
      this.boostFovTimer = 0.75
      this.touchJumpHoldT = 0
      jetpackFired = true
    }
    if (canMove && jumpPads && this.padCooldown <= 0) {
      for (const pad of jumpPads) {
        const dx = this.pos.x - pad.pos.x
        const dz = this.pos.z - pad.pos.z
        if (dx * dx + dz * dz <= pad.radius * pad.radius && Math.abs(this.pos.y - pad.pos.y) < 1.3) {
          this.vel.y = pad.launchY
          this.onGround = false
          this.padCooldown = 0.45
          this.boostFovTimer = 0.85
          launched = true
          break
        }
      }
    }
    this.vel.y -= GRAVITY * dt

    this.pos.x += this.vel.x * dt
    this.pos.z += this.vel.z * dt
    resolveCircle(this.pos, RADIUS, this.pos.y, colliders)
    this.pos.x = Math.max(-46.5, Math.min(48.5, this.pos.x))
    this.pos.z = Math.max(-40.5, Math.min(38.5, this.pos.z))

    const wasAir = !this.onGround
    const fallSpeed = -this.vel.y
    this.pos.y += this.vel.y * dt
    const g = groundHeight(this.pos.x, this.pos.z, RADIUS * 0.8, this.pos.y, colliders, walkableMeshes)
    if (this.pos.y <= g && this.vel.y <= 0) {
      this.pos.y = g
      this.vel.y = 0
      this.onGround = true
    } else if (this.pos.y > g + 0.04) {
      this.onGround = false
    }

    this.speed = Math.hypot(this.vel.x, this.vel.z)
    const rec = this.recoil * (1 - Math.exp(-7.5 * dt))
    this.recoil -= rec
    this.pitch -= rec * 0.55

    const landed = wasAir && this.onGround && fallSpeed > 2 ? fallSpeed : 0
    if (landed) {
      this.dip = Math.min(0.14, landed * 0.015)
      this.shake(0, -Math.min(0.025, landed * 0.0022), (Math.random() - 0.5) * 0.01)
    }
    this.dip *= Math.exp(-9 * dt)
    const decay = Math.exp(-13 * dt)
    this.shakeYaw *= decay
    this.shakePitch *= decay
    this.shakeRoll *= decay
    const right = this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw)
    this.lean += (right / WALK - this.lean) * Math.min(1, 10 * dt)

    let step = false
    if (this.onGround && this.speed > 1) {
      this.stepClock += dt * this.speed
      this.bob += dt * this.speed * 1.9
      if (this.stepClock > 2.3) {
        this.stepClock = 0
        step = true
      }
    }
    this.applyCamera()
    return { step, skid: opposing && prevSpeed > 3 && this.onGround, landed, jumped, launched, jetpackFired }
  }

  get bobPhase() {
    return this.bob
  }

  /** A short camera jolt (radians) that fades on its own and never changes where the player is aiming. */
  shake(yaw: number, pitch: number, roll: number) {
    const cap = (v: number, m: number) => Math.max(-m, Math.min(m, v))
    this.shakeYaw = cap(this.shakeYaw + yaw, 0.05)
    this.shakePitch = cap(this.shakePitch + pitch, 0.05)
    this.shakeRoll = cap(this.shakeRoll + roll, 0.06)
  }

  applyCamera() {
    const bobY = this.onGround && this.speed > 1 ? Math.sin(this.bob * 2) * 0.025 * (this.speed / WALK) : 0
    const pitch = this.pitch + this.shakePitch
    const yaw = this.yaw + this.shakeYaw
    const roll = -this.lean * 0.032 * this.rollScale + this.shakeRoll
    this.camera.position.set(this.pos.x, this.pos.y + this.eyeH + bobY - this.dip, this.pos.z)
    this.camera.rotation.set(pitch, yaw, roll, 'YXZ')
  }
}
