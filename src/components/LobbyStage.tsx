import { useEffect, useRef } from 'react'
import { Showcase } from '@/game/showcase'
import type { EmoteId } from '@/game/soldierModel'
import type { ArmoryWeaponId } from '@/game/weaponShowcase'

interface Props {
  mode?: 'hangar' | 'armory'
  modelPath: string
  weaponId?: ArmoryWeaponId
  fallbackTint?: string | null
  emote?: { id: EmoteId | null; seq: number }
  watermark?: string
  /** Optional left-column shift for split screens like Auth (Ref 1) and Post-Match MVP (Ref 6). */
  align?: 'center' | 'left'
}

/** Full-screen dark slate-navy (#0F1923) 3D showcase stage behind Meshy Strike UI screens. */
export function LobbyStage({
  mode = 'hangar',
  modelPath,
  weaponId = 'frostbite',
  fallbackTint,
  emote,
  watermark = 'TECH OUTPOST',
  align = 'center',
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Showcase | null>(null)

  useEffect(() => {
    const el = host.current
    if (!el) return
    const stage = new Showcase(el, mode)
    stageRef.current = stage
    return () => {
      stageRef.current = null
      stage.dispose()
    }
  }, [])

  useEffect(() => {
    stageRef.current?.setMode(mode)
    if (mode === 'hangar') {
      stageRef.current?.setCharacter(modelPath, fallbackTint)
    } else {
      stageRef.current?.setWeapon(weaponId)
    }
  }, [mode, modelPath, fallbackTint, weaponId])

  useEffect(() => {
    if (mode !== 'hangar' || !emote || emote.seq === 0) return
    stageRef.current?.playEmote(emote.id)
  }, [mode, emote?.seq])

  return (
    <div className="fixed inset-0 z-20 overflow-hidden bg-[#0F1923]" aria-hidden="true">
      <div
        ref={host}
        className={`h-full w-full transition-transform duration-300 ${
          align === 'left' ? '-translate-x-[18%]' : 'translate-x-0'
        }`}
      />
      {/* Giant faded architectural watermark behind UI */}
      <div
        className={`pointer-events-none fixed inset-0 flex items-center overflow-hidden select-none ${
          align === 'left' ? 'justify-start pl-[4vw]' : 'justify-center'
        }`}
      >
        <span className="display whitespace-nowrap text-[17vw] font-extrabold uppercase leading-none tracking-[0.04em] text-[#ECE8E1]/[0.045]">
          {watermark}
        </span>
      </div>
      {/* Subtle edge vignette for crisp menu readability without obscuring the 3D subject */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            align === 'left'
              ? 'linear-gradient(90deg, rgba(15,25,35,0.22) 0%, rgba(15,25,35,0.0) 42%, rgba(15,25,35,0.88) 62%, rgba(15,25,35,0.96) 100%)'
              : 'linear-gradient(90deg, rgba(15,25,35,0.84) 0%, rgba(15,25,35,0.35) 30%, rgba(15,25,35,0.0) 56%, rgba(15,25,35,0.5) 100%)',
        }}
      />
    </div>
  )
}
