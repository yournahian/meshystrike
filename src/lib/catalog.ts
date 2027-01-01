import type { WeaponId } from '@/game/types'

export const PASS_ITEM_ID = 100

export type ItemSlot = 'weapon' | 'outfit' | 'pass'

export interface CatalogItem {
  id: number
  name: string
  slot: ItemSlot
  /** Price in in-game Credits (CR). 0 for items included with the Season Pass. */
  credits: number
  /** Main colour the item applies. */
  tint: string
  /** Accent / glow colour. */
  accent: string
  /** Which weapon a weapon skin applies to. */
  weapon?: WeaponId | 'all'
  /** Unlocked for free while the player owns the Season Pass. */
  passOnly?: boolean
  blurb: string
}

export const CATALOG: CatalogItem[] = [
  { id: 1, name: 'Arctic White', slot: 'weapon', credits: 150, tint: '#dfe8f2', accent: '#acc6e9', weapon: 'all', blurb: 'Frosted white finish on every weapon.' },
  { id: 2, name: 'Neon Edge', slot: 'weapon', credits: 250, tint: '#1a2b24', accent: '#39ff88', weapon: 'all', blurb: 'Matte black with glowing green edges.' },
  { id: 3, name: 'Gold Standard', slot: 'weapon', credits: 450, tint: '#d9b24c', accent: '#fff0b0', weapon: 'voidcore', blurb: 'Solid gold void-core cannon finish.' },
  { id: 4, name: 'Crimson Solar', slot: 'weapon', credits: 200, tint: '#8b1a24', accent: '#ff5c6c', weapon: 'prismarc', blurb: 'Blood red precision solar crossbow.' },
  { id: 10, name: 'Desert Operator', slot: 'outfit', credits: 300, tint: '#c8a46e', accent: '#e6cf9f', blurb: 'Sand fatigues for the lobby operator.' },
  { id: 11, name: 'Midnight Operator', slot: 'outfit', credits: 300, tint: '#47556f', accent: '#8fb4ff', blurb: 'Dark navy night-ops fatigues.' },
  { id: 12, name: 'Meshy Spectral', slot: 'outfit', credits: 0, tint: '#8fb4ff', accent: '#ffffff', passOnly: true, blurb: 'Season 1 exclusive. Free with the Creator Pass.' },
  { id: PASS_ITEM_ID, name: 'Season 1 Creator Pass', slot: 'pass', credits: 400, tint: '#8fb4ff', accent: '#39ff88', blurb: 'Unlocks the Meshy Spectral outfit and a Pass badge on your profile.' },
]

export const itemById = (id: number) => CATALOG.find((i) => i.id === id)
