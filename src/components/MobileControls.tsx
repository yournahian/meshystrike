import { useRef, useState } from 'react'
import { Crosshair, Flame, Pause, RotateCw, ShieldAlert, ArrowUp } from 'lucide-react'
import { WEAPON_ORDER, WEAPONS, type WeaponId } from '@/game/types'
import {
  resetMobileHudLayout,
  updateMobileHudLayout,
  useMobileHudLayout,
  type MobileControlId,
} from '@/lib/mobile'

export interface MobileControlHandlers {
  onMove: (x: number, y: number, sprint: boolean) => void
  onLook: (dx: number, dy: number) => void
  onFire: (down: boolean) => void
  onAdsToggle: () => void
  onJump: (down: boolean) => void
  onReload: () => void
  onBomb: () => void
  onEquip: (id: WeaponId) => void
  onPause: () => void
}

interface Props extends MobileControlHandlers {
  weapon: WeaponId
  scoped: boolean
  grenades: number
  jetpackCd: number
}

const JOY_RADIUS = 56
const DEAD_ZONE = 0.12
const SPRINT_THRESHOLD = 0.85

/**
 * Multi-touch mobile FPS control layer (Android Chrome + iPhone Safari).
 * - Left half: floating virtual joystick (dead zone 12%, push > 85% = sprint)
 * - Right half: drag anywhere to look/aim
 * - Right-thumb cluster: 80px FIRE, ADS/SCOPE, JUMP/JETPACK, RELOAD, BOMB, swipeable 5-weapon bar
 * - Left-edge secondary FIRE button for simultaneous move + aim + fire
 */
export function MobileControls({
  weapon,
  scoped,
  grenades,
  jetpackCd,
  onMove,
  onLook,
  onFire,
  onAdsToggle,
  onJump,
  onReload,
  onBomb,
  onEquip,
  onPause,
}: Props) {
  const layout = useMobileHudLayout()

  // Floating joystick visual state
  const [joy, setJoy] = useState<{ active: boolean; ox: number; oy: number; kx: number; ky: number; sprint: boolean }>({
    active: false,
    ox: 96,
    oy: 0,
    kx: 0,
    ky: 0,
    sprint: false,
  })
  const [pressed, setPressed] = useState<Record<string, boolean>>({})

  const joyPtr = useRef<number | null>(null)
  const joyOrigin = useRef({ x: 0, y: 0 })
  const lookPtr = useRef<number | null>(null)
  const lookLast = useRef({ x: 0, y: 0 })
  const firePtrs = useRef(new Set<number>())
  const fireDragLast = useRef<Map<number, { x: number; y: number }>>(new Map())
  const weaponSwipeStart = useRef<number | null>(null)

  const setBtnState = (k: string, down: boolean) => {
    setPressed((prev) => (prev[k] === down ? prev : { ...prev, [k]: down }))
  }

  const updateFireState = (pointerId: number, down: boolean, key: string) => {
    if (down) firePtrs.current.add(pointerId)
    else firePtrs.current.delete(pointerId)
    setBtnState(key, down)
    onFire(firePtrs.current.size > 0)
  }

  // Left-half floating joystick
  const onLeftDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPtr.current !== null) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    joyPtr.current = e.pointerId
    joyOrigin.current = { x: e.clientX, y: e.clientY }
    setJoy({ active: true, ox: e.clientX, oy: e.clientY, kx: 0, ky: 0, sprint: false })
    onMove(0, 0, false)
  }

  const onLeftMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPtr.current !== e.pointerId) return
    e.preventDefault()
    const rawDx = e.clientX - joyOrigin.current.x
    const rawDy = e.clientY - joyOrigin.current.y
    const dist = Math.hypot(rawDx, rawDy)
    const clamped = Math.min(JOY_RADIUS, dist)
    const angle = Math.atan2(rawDy, rawDx)
    const kx = Math.cos(angle) * clamped
    const ky = Math.sin(angle) * clamped
    const norm = clamped / JOY_RADIUS
    if (norm < DEAD_ZONE) {
      setJoy((prev) => ({ ...prev, kx, ky, sprint: false }))
      onMove(0, 0, false)
      return
    }
    const scaled = (norm - DEAD_ZONE) / (1 - DEAD_ZONE)
    const mx = Math.cos(angle) * scaled
    const my = -Math.sin(angle) * scaled // up on screen = forward (+Y)
    const sprint = norm >= SPRINT_THRESHOLD && my > 0.35
    setJoy((prev) => ({ ...prev, kx, ky, sprint }))
    onMove(mx, my, sprint)
  }

  const onLeftUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPtr.current !== e.pointerId) return
    joyPtr.current = null
    setJoy((prev) => ({ ...prev, active: false, kx: 0, ky: 0, sprint: false }))
    onMove(0, 0, false)
  }

  // Right-half drag-to-look zone
  const onRightDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPtr.current !== null) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    lookPtr.current = e.pointerId
    lookLast.current = { x: e.clientX, y: e.clientY }
  }

  const onRightMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPtr.current !== e.pointerId) return
    e.preventDefault()
    const dx = e.clientX - lookLast.current.x
    const dy = e.clientY - lookLast.current.y
    lookLast.current = { x: e.clientX, y: e.clientY }
    if (dx !== 0 || dy !== 0) onLook(dx, dy)
  }

  const onRightUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPtr.current !== e.pointerId) return
    lookPtr.current = null
  }

  const tf = (id: MobileControlId) => {
    const t = layout[id]
    return { transform: `translate(${t.dx}px, ${t.dy}px) scale(${t.scale})` }
  }

  const btnCls = (active: boolean) =>
    `pointer-events-auto flex items-center justify-center border font-bold uppercase select-none transition-colors ${
      active
        ? 'border-[#FF4655] bg-[#FF4655]/85 text-[#ECE8E1]'
        : 'border-[#ECE8E1]/30 bg-[#0F1923]/60 text-[#ECE8E1]'
    }`

  return (
    <div
      className="game-canvas-touch safe-area pointer-events-none fixed inset-0 z-30 overflow-hidden"
      style={{ touchAction: 'none' }}
    >
      {/* LEFT HALF TOUCH ZONE — FLOATING VIRTUAL JOYSTICK */}
      <div
        onPointerDown={onLeftDown}
        onPointerMove={onLeftMove}
        onPointerUp={onLeftUp}
        onPointerCancel={onLeftUp}
        className="pointer-events-auto fixed bottom-0 left-0 top-14 w-1/2"
        style={{ touchAction: 'none' }}
      />

      {/* RIGHT HALF TOUCH ZONE — DRAG TO LOOK / AIM */}
      <div
        onPointerDown={onRightDown}
        onPointerMove={onRightMove}
        onPointerUp={onRightUp}
        onPointerCancel={onRightUp}
        className="pointer-events-auto fixed bottom-0 right-0 top-14 w-1/2"
        style={{ touchAction: 'none' }}
      />

      {/* FLOATING JOYSTICK VISUAL (shows subtle resting ring on bottom-left, snaps to left thumb on touch) */}
      {!joy.active && (
        <div
          className="pointer-events-none fixed bottom-7 left-10 z-20 flex items-center justify-center rounded-full border border-[#ECE8E1]/25 bg-[#0F1923]/30"
          style={{
            left: 'max(36px, env(safe-area-inset-left))',
            bottom: 'max(26px, env(safe-area-inset-bottom))',
            width: JOY_RADIUS * 1.85,
            height: JOY_RADIUS * 1.85,
          }}
        >
          <div className="h-10 w-10 rounded-full border border-[#ECE8E1]/40 bg-[#ECE8E1]/15" />
        </div>
      )}
      {joy.active && (
        <div
          className="pointer-events-none fixed z-30 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#ECE8E1]/35 bg-[#0F1923]/45"
          style={{ left: joy.ox, top: joy.oy, width: JOY_RADIUS * 2, height: JOY_RADIUS * 2 }}
        >
          {joy.sprint && (
            <span className="mono absolute -top-6 left-1/2 -translate-x-1/2 bg-[#FF4655] px-1.5 py-0.5 text-[9px] font-bold tracking-widest text-[#ECE8E1]">
              SPRINT
            </span>
          )}
          <div
            className={`absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${
              joy.sprint ? 'border-[#FF4655] bg-[#FF4655]/80' : 'border-[#ECE8E1]/75 bg-[#ECE8E1]/30'
            }`}
            style={{ transform: `translate(calc(-50% + ${joy.kx}px), calc(-50% + ${joy.ky}px))` }}
          />
        </div>
      )}

      {/* TOP-RIGHT MOBILE PAUSE BUTTON (replaces ESC) */}
      <button
        type="button"
        aria-label="Pause Match"
        onPointerDown={(e) => {
          e.stopPropagation()
          onPause()
        }}
        className="pointer-events-auto fixed right-3 top-2.5 z-40 flex h-11 min-w-[44px] items-center justify-center gap-1.5 border border-[#ECE8E1]/30 bg-[#0F1923]/75 px-3 text-[#ECE8E1] active:border-[#FF4655] active:bg-[#FF4655]"
        style={{ right: 'max(12px, env(safe-area-inset-right))', top: 'max(10px, env(safe-area-inset-top))' }}
      >
        <Pause size={16} />
        <span className="mono text-[10px] font-bold tracking-[0.16em]">PAUSE</span>
      </button>

      {/* LEFT-EDGE SECONDARY FIRE BUTTON (shoot while moving & aiming) */}
      <button
        type="button"
        aria-label="Left Fire"
        onPointerDown={(e) => {
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          updateFireState(e.pointerId, true, 'fireLeft')
        }}
        onPointerUp={(e) => {
          e.stopPropagation()
          updateFireState(e.pointerId, false, 'fireLeft')
        }}
        onPointerCancel={(e) => updateFireState(e.pointerId, false, 'fireLeft')}
        className={`fixed left-4 top-1/2 z-40 h-[62px] w-[62px] -translate-y-1/2 rounded-full ${btnCls(!!pressed.fireLeft)}`}
        style={{
          left: 'max(16px, env(safe-area-inset-left))',
          ...tf('fireLeft'),
        }}
      >
        <Flame size={24} />
      </button>

      {/* RIGHT-THUMB PRIMARY FIRE BUTTON (80px — COD Mobile style: hold + drag aims while shooting!) */}
      <button
        type="button"
        aria-label="Fire Weapon"
        onPointerDown={(e) => {
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          fireDragLast.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          updateFireState(e.pointerId, true, 'fireRight')
        }}
        onPointerMove={(e) => {
          const prev = fireDragLast.current.get(e.pointerId)
          if (!prev) return
          e.stopPropagation()
          const dx = e.clientX - prev.x
          const dy = e.clientY - prev.y
          fireDragLast.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          if (dx !== 0 || dy !== 0) onLook(dx, dy)
        }}
        onPointerUp={(e) => {
          e.stopPropagation()
          fireDragLast.current.delete(e.pointerId)
          updateFireState(e.pointerId, false, 'fireRight')
        }}
        onPointerCancel={(e) => {
          fireDragLast.current.delete(e.pointerId)
          updateFireState(e.pointerId, false, 'fireRight')
        }}
        className={`fixed bottom-7 right-6 z-40 h-[80px] w-[80px] rounded-full border-2 ${btnCls(!!pressed.fireRight)}`}
        style={{
          right: 'max(22px, env(safe-area-inset-right))',
          bottom: 'max(26px, env(safe-area-inset-bottom))',
          ...tf('fireRight'),
        }}
      >
        <Flame size={30} />
      </button>

      {/* ADS / SCOPE BUTTON (58px) */}
      <button
        type="button"
        aria-label="Aim Down Sights"
        onPointerDown={(e) => {
          e.stopPropagation()
          onAdsToggle()
        }}
        className={`fixed bottom-[122px] right-7 z-40 h-[58px] w-[58px] rounded-full ${btnCls(scoped)}`}
        style={{
          right: 'max(26px, env(safe-area-inset-right))',
          ...tf('ads'),
        }}
      >
        <Crosshair size={22} />
      </button>

      {/* JUMP / JETPACK BUTTON (58px — tap = jump, double-tap or hold = jetpack) */}
      <button
        type="button"
        aria-label="Jump and Jetpack"
        onPointerDown={(e) => {
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          setBtnState('jump', true)
          onJump(true)
        }}
        onPointerUp={(e) => {
          e.stopPropagation()
          setBtnState('jump', false)
          onJump(false)
        }}
        onPointerCancel={() => {
          setBtnState('jump', false)
          onJump(false)
        }}
        className={`fixed bottom-[98px] right-[104px] z-40 flex h-[58px] w-[58px] flex-col rounded-full ${btnCls(!!pressed.jump)}`}
        style={tf('jump')}
      >
        <ArrowUp size={20} />
        <span className="mono text-[8px] leading-none">
          {jetpackCd > 0.05 ? `${jetpackCd.toFixed(0)}s` : 'JUMP'}
        </span>
      </button>

      {/* RELOAD BUTTON (56px) */}
      <button
        type="button"
        aria-label="Reload"
        onPointerDown={(e) => {
          e.stopPropagation()
          setBtnState('reload', true)
          onReload()
          window.setTimeout(() => setBtnState('reload', false), 140)
        }}
        className={`fixed bottom-7 right-[118px] z-40 h-[56px] w-[56px] rounded-full ${btnCls(!!pressed.reload)}`}
        style={{
          bottom: 'max(26px, env(safe-area-inset-bottom))',
          ...tf('reload'),
        }}
      >
        <RotateCw size={20} />
      </button>

      {/* BOMB / GRENADE BUTTON (56px) */}
      <button
        type="button"
        aria-label="Throw Bomb"
        onPointerDown={(e) => {
          e.stopPropagation()
          setBtnState('bomb', true)
          onBomb()
          window.setTimeout(() => setBtnState('bomb', false), 160)
        }}
        className={`fixed bottom-7 right-[182px] z-40 flex h-[56px] w-[56px] flex-col rounded-full ${btnCls(!!pressed.bomb)}`}
        style={{
          bottom: 'max(26px, env(safe-area-inset-bottom))',
          ...tf('bomb'),
        }}
      >
        <ShieldAlert size={18} />
        <span className="mono text-[9px] leading-none">×{grenades}</span>
      </button>

      {/* SWIPEABLE 5-WEAPON BAR (bottom center) */}
      <div
        onPointerDown={(e) => {
          e.stopPropagation()
          weaponSwipeStart.current = e.clientX
        }}
        onPointerUp={(e) => {
          e.stopPropagation()
          if (weaponSwipeStart.current !== null) {
            const dx = e.clientX - weaponSwipeStart.current
            weaponSwipeStart.current = null
            if (Math.abs(dx) > 34) {
              const idx = WEAPON_ORDER.indexOf(weapon)
              const next = (idx + (dx < 0 ? 1 : -1) + WEAPON_ORDER.length) % WEAPON_ORDER.length
              onEquip(WEAPON_ORDER[next])
            }
          }
        }}
        className="pointer-events-auto fixed bottom-2.5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 border border-[#ECE8E1]/20 bg-[#0F1923]/75 p-1 backdrop-blur-sm"
        style={{
          bottom: 'max(10px, env(safe-area-inset-bottom))',
          ...tf('weapons'),
        }}
      >
        {WEAPON_ORDER.map((id, idx) => {
          const active = id === weapon
          return (
            <button
              key={id}
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation()
                onEquip(id)
              }}
              className={`mono flex h-9 min-w-[44px] flex-col items-center justify-center px-1.5 text-[9px] font-bold uppercase transition-colors ${
                active
                  ? 'border border-[#FF4655] bg-[#FF4655] text-[#ECE8E1]'
                  : 'border border-transparent bg-[#162331]/80 text-[#ECE8E1]/70'
              }`}
            >
              <span>{idx + 1}</span>
              <span className="max-w-[42px] truncate text-[7px] opacity-85">
                {WEAPONS[id].name.split(' ')[0]}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

const CONTROL_LABELS: { id: MobileControlId; label: string; anchorClass: string }[] = [
  { id: 'fireRight', label: 'FIRE (R)', anchorClass: 'bottom-7 right-6 h-[80px] w-[80px] rounded-full' },
  { id: 'fireLeft', label: 'FIRE (L)', anchorClass: 'left-4 top-1/2 h-[62px] w-[62px] -translate-y-1/2 rounded-full' },
  { id: 'ads', label: 'ADS', anchorClass: 'bottom-[122px] right-7 h-[58px] w-[58px] rounded-full' },
  { id: 'jump', label: 'JUMP', anchorClass: 'bottom-[98px] right-[104px] h-[58px] w-[58px] rounded-full' },
  { id: 'reload', label: 'RELOAD', anchorClass: 'bottom-7 right-[118px] h-[56px] w-[56px] rounded-full' },
  { id: 'bomb', label: 'BOMB', anchorClass: 'bottom-7 right-[182px] h-[56px] w-[56px] rounded-full' },
  { id: 'weapons', label: 'WEAPONS BAR', anchorClass: 'bottom-2.5 left-1/2 h-11 w-56 -translate-x-1/2' },
]

/**
 * Interactive drag-and-resize HUD layout editor opened from SETTINGS > CONTROLS > CUSTOMIZE HUD.
 */
export function MobileHudCustomizerModal({ onClose }: { onClose: () => void }) {
  const layout = useMobileHudLayout()
  const [selected, setSelected] = useState<MobileControlId>('fireRight')
  const dragRef = useRef<{ id: MobileControlId; sx: number; sy: number; ox: number; oy: number } | null>(null)

  const selTransform = layout[selected]

  return (
    <div
      className="esports-ui pointer-events-auto fixed inset-0 z-[90] h-[100dvh] w-screen overflow-hidden bg-[#0F1923]/96 text-[#ECE8E1] select-none"
      style={{ touchAction: 'none' }}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECE8E1]/15 bg-[#152230] px-4 py-2.5">
        <div>
          <p className="mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#FF4655]">
            CUSTOMIZE TOUCH HUD
          </p>
          <p className="mono text-[10px] uppercase tracking-[0.12em] text-[#ECE8E1]/65">
            DRAG BUTTONS TO MOVE · ADJUST SIZE BELOW
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="mono flex items-center gap-2 text-[10px] font-bold uppercase text-[#ECE8E1]/80">
            <span>SIZE ({Math.round(selTransform.scale * 100)}%)</span>
            <input
              type="range"
              min={0.75}
              max={1.45}
              step={0.05}
              value={selTransform.scale}
              onChange={(e) => updateMobileHudLayout(selected, { scale: Number(e.target.value) })}
              className="w-24 accent-[#FF4655]"
            />
          </label>
          <button
            type="button"
            onClick={resetMobileHudLayout}
            className="mono h-9 border border-[#ECE8E1]/35 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-[#ECE8E1] hover:border-[#ECE8E1]"
          >
            RESET
          </button>
          <button
            type="button"
            onClick={onClose}
            className="mono h-9 bg-[#FF4655] px-4 text-[10px] font-bold uppercase tracking-[0.16em] text-[#ECE8E1]"
          >
            DONE
          </button>
        </div>
      </div>

      {/* Draggable Button Canvas */}
      {CONTROL_LABELS.map((c) => {
        const t = layout[c.id]
        const isSel = selected === c.id
        return (
          <div
            key={c.id}
            onPointerDown={(e) => {
              e.preventDefault()
              e.stopPropagation()
              e.currentTarget.setPointerCapture(e.pointerId)
              setSelected(c.id)
              dragRef.current = { id: c.id, sx: e.clientX, sy: e.clientY, ox: t.dx, oy: t.dy }
            }}
            onPointerMove={(e) => {
              if (!dragRef.current || dragRef.current.id !== c.id) return
              e.preventDefault()
              e.stopPropagation()
              const dx = dragRef.current.ox + (e.clientX - dragRef.current.sx)
              const dy = dragRef.current.oy + (e.clientY - dragRef.current.sy)
              updateMobileHudLayout(c.id, {
                dx: Math.max(-240, Math.min(240, Math.round(dx))),
                dy: Math.max(-200, Math.min(200, Math.round(dy))),
              })
            }}
            onPointerUp={(e) => {
              e.stopPropagation()
              dragRef.current = null
            }}
            onPointerCancel={() => {
              dragRef.current = null
            }}
            className={`mono pointer-events-auto fixed flex cursor-grab items-center justify-center border-2 text-center text-[10px] font-bold uppercase active:cursor-grabbing ${c.anchorClass} ${
              isSel
                ? 'z-20 border-[#FF4655] bg-[#FF4655]/45 text-[#ECE8E1]'
                : 'z-10 border-[#ECE8E1]/40 bg-[#162331]/80 text-[#ECE8E1]/80'
            }`}
            style={{ touchAction: 'none', transform: `translate(${t.dx}px, ${t.dy}px) scale(${t.scale})` }}
          >
            {c.label}
          </div>
        )
      })}
    </div>
  )
}
