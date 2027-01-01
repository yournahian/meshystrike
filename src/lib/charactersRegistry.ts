export interface CharacterDef {
  id: string
  name: string
  codename: string
  role: string
  bio: string
  /** Path relative to public/ — rigged & animated Meshy GLB inside public/models/heroes/ */
  modelPath: string
  /** Accent color for badges & lobby highlights */
  accent: string
  /** Signature Meshy emote label for this hero */
  signatureEmote: string
  /** Fallback color tint when using the procedural character before a .glb is added */
  fallbackTint: string | null
  stats: {
    armor: number
    speed: number
    precision: number
  }
}

/**
 * Hero roster for Meshy Strike.
 * All 5 custom 3D Meshy-rigged & animated heroes live in `public/models/heroes/<id>/`.
 */
export const CHARACTERS: CharacterDef[] = [
  {
    id: 'solarflare',
    name: 'Solarflare',
    codename: 'SOLAR-01',
    role: 'Solar Speedster',
    bio: 'Aerodynamic white, orange, and navy speedster suit powered by a blazing solar-plasma chest core and visor mask.',
    modelPath: '/models/heroes/solarflare/idle.glb',
    accent: '#ff8c1a',
    signatureEmote: 'Victory Cheer',
    fallbackTint: '#ff8c1a',
    stats: { armor: 84, speed: 98, precision: 92 },
  },
  {
    id: 'phantom-veil',
    name: 'Phantom Veil',
    codename: 'SHADOW-02',
    role: 'Shadow Vigilante',
    bio: 'Dark hooded stealth anti-hero draped in a tattered crimson cape with crackling violet kinetic-energy gauntlets.',
    modelPath: '/models/heroes/phantom-veil/idle.glb',
    accent: '#a855f7',
    signatureEmote: 'Boom Dance',
    fallbackTint: '#4c1d95',
    stats: { armor: 82, speed: 95, precision: 96 },
  },
  {
    id: 'titan-volt',
    name: 'Titan Volt',
    codename: 'VOLT-03',
    role: 'Heavy Lightning Tank',
    bio: 'Massive muscular cobalt-titanium exo-suit charged by an overdriven electric lightning core across chest and shoulders.',
    modelPath: '/models/heroes/titan-volt/idle.glb',
    accent: '#38bdf8',
    signatureEmote: 'Victory Fist Pump',
    fallbackTint: '#1d4ed8',
    stats: { armor: 99, speed: 78, precision: 86 },
  },
  {
    id: 'aether-blade',
    name: 'Aether Blade',
    codename: 'MYSTIC-04',
    role: 'Mystic Heroine',
    bio: 'Emerald-and-gold cropped tactical jacket, cybernetic half-face mask, and floating golden arcane rune rings on both arms.',
    modelPath: '/models/heroes/aether-blade/idle.glb',
    accent: '#10b981',
    signatureEmote: 'All Night Dance',
    fallbackTint: '#047857',
    stats: { armor: 86, speed: 93, precision: 95 },
  },
  {
    id: 'cryo-nova',
    name: 'Cryo Nova',
    codename: 'CRYO-05',
    role: 'Ice Sentinel',
    bio: 'Pearl-white and glacier-cyan cryo-armor crowned with crystalline ice shoulders and a sleek full-face sentinel helmet.',
    modelPath: '/models/heroes/cryo-nova/idle.glb',
    accent: '#22d3ee',
    signatureEmote: 'Big Wave Hello',
    fallbackTint: '#0891b2',
    stats: { armor: 92, speed: 88, precision: 94 },
  },
]

const STORAGE_KEY = 'meshy-strike:selected-character'

export function loadSelectedCharacterId(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && CHARACTERS.some((c) => c.id === saved)) return saved
  } catch {
    // ignore storage errors
  }
  return CHARACTERS[0].id
}

export function saveSelectedCharacterId(id: string) {
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    // ignore storage errors
  }
}

export function getCharacterById(id: string): CharacterDef {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0]
}
