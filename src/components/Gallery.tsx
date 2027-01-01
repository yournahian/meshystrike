import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Showcase } from '@/game/showcase'
import type { ShowMode } from '@/game/showcaseScenes'
import { ARMORY_WEAPONS, type ArmoryWeaponId } from '@/game/weaponShowcase'

const TABS: { id: ShowMode; label: string; title: string; text: string }[] = [
  { id: 'armory', label: 'Weapons', title: 'Weapon Armory', text: 'Inspect your 3D tactical weapons. Drag to rotate 360°.' },
  { id: 'operator', label: 'Operator', title: 'Active Operator', text: 'Preview your equipped 3D operator under studio lighting. Drag to rotate 360°.' },
]

export function Gallery({ onClose, characterModelPath }: { onClose: () => void; characterModelPath?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const show = useRef<Showcase | null>(null)
  const [mode, setMode] = useState<ShowMode>('armory')
  const [weaponId, setWeaponId] = useState<ArmoryWeaponId>('voidcore')
  const first = useRef(mode)

  useEffect(() => {
    const el = host.current
    if (!el) return
    const s = new Showcase(el, first.current)
    show.current = s
    return () => {
      s.dispose()
      show.current = null
    }
  }, [])

  useEffect(() => {
    show.current?.setMode(mode)
    if (mode === 'armory') show.current?.setWeapon(weaponId)
    if (characterModelPath && mode === 'operator') {
      show.current?.setCharacter(characterModelPath)
    }
  }, [mode, weaponId, characterModelPath])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const tab = TABS.find((t) => t.id === mode) ?? TABS[0]
  const activeWeapon = ARMORY_WEAPONS.find((w) => w.id === weaponId) ?? ARMORY_WEAPONS[0]

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#070b12]/88 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-label="3D Armory">
      <div className="tac-panel flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="flex flex-wrap gap-2" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={mode === t.id}
                onClick={() => setMode(t.id)}
                className={`tac-clip-sm min-h-[38px] px-4 text-xs font-extrabold uppercase tracking-[0.14em] transition-all ${
                  mode === t.id ? 'bg-amber-400 text-black shadow-[0_0_16px_rgba(245,158,11,0.35)]' : 'btn-ghost'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close armory"
            className="btn-ghost flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
          >
            <X size={17} />
          </button>
        </div>

        <div className="relative mx-5 mt-4 aspect-[16/9] min-h-[280px] overflow-hidden rounded-xl border border-white/10 bg-[#1a2230]">
          <div ref={host} className="absolute inset-0" />
          {mode === 'armory' && (
            <div className="absolute bottom-3 left-3 flex gap-1.5">
              {ARMORY_WEAPONS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setWeaponId(w.id)}
                  className={`tac-clip-sm px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wider backdrop-blur-md transition-all ${
                    weaponId === w.id
                      ? 'bg-amber-400 text-black shadow-[0_0_14px_rgba(245,158,11,0.4)]'
                      : 'border border-white/15 bg-black/65 text-white/85 hover:bg-black/85'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-5 pb-5 pt-4">
          <h3 className="display text-xl font-extrabold uppercase tracking-wide text-white">
            {mode === 'armory' ? activeWeapon.title : tab.title}
          </h3>
          <p className="mt-1 max-w-[65ch] text-sm text-[var(--muted)]">
            {mode === 'armory' ? activeWeapon.text : tab.text}
          </p>
        </div>
      </div>
    </div>
  )
}
