import * as THREE from 'three'
import { WEAPONS, type WeaponId } from './types'
import { loadArmoryWeaponMesh } from './weaponShowcase'

export interface ViewModel {
  group: THREE.Group
  muzzle: THREE.Object3D
  /** Where spent energy cells / brass leave the weapon. */
  ejection: THREE.Object3D
  /** Vertical offset that lines the sight up with the eye when aiming down sights. */
  adsY: number
  /** Updates the stylized armored forearms & gloved hands to match the selected hero's colors. */
  setHeroPalette: (heroId: string) => void
  dispose: () => void
}

const HERO_ARM_PALETTES: Record<string, { armor: string; undersuit: string; accent: string }> = {
  solarflare:     { armor: '#f1f5f9', undersuit: '#1a2742', accent: '#ff8a1f' },
  'phantom-veil': { armor: '#1c202c', undersuit: '#11131a', accent: '#a855f7' },
  'titan-volt':   { armor: '#2b4d7c', undersuit: '#17202c', accent: '#38bdf8' },
  'aether-blade': { armor: '#145a46', undersuit: '#141e24', accent: '#f4c14a' },
  'cryo-nova':    { armor: '#edf4ff', undersuit: '#162d47', accent: '#38e8ff' },
}

/** Builds sleek hero-matched armored forearms & gloved hands firmly gripping the FPS weapon handle & foregrip. */
function buildHeroArmoredHands(heroId: string, owned: { dispose: () => void }[]) {
  const pal = HERO_ARM_PALETTES[heroId] ?? HERO_ARM_PALETTES['cryo-nova']
  const armorMat = new THREE.MeshStandardMaterial({ color: pal.armor, metalness: 0.55, roughness: 0.34 })
  const suitMat = new THREE.MeshStandardMaterial({ color: pal.undersuit, metalness: 0.25, roughness: 0.65 })
  const accentMat = new THREE.MeshBasicMaterial({ color: pal.accent, toneMapped: false })
  armorMat.userData.noSkin = true
  suitMat.userData.noSkin = true
  accentMat.userData.noSkin = true
  owned.push(armorMat, suitMat, accentMat)

  const hands = new THREE.Group()

  const buildArm = (side: 'right' | 'left') => {
    const arm = new THREE.Group()
    const foreGeo = new THREE.CylinderGeometry(0.036, 0.044, 0.30, 10)
    const cuffGeo = new THREE.CylinderGeometry(0.041, 0.042, 0.055, 10)
    const trimGeo = new THREE.BoxGeometry(0.014, 0.22, 0.014)
    const palmGeo = new THREE.BoxGeometry(0.068, 0.052, 0.088)
    const thumbGeo = new THREE.BoxGeometry(0.022, 0.024, 0.056)
    owned.push(foreGeo, cuffGeo, trimGeo, palmGeo, thumbGeo)

    const fore = new THREE.Mesh(foreGeo, armorMat)
    fore.rotation.x = Math.PI / 2
    fore.position.set(0, 0, 0.16)

    const cuff = new THREE.Mesh(cuffGeo, suitMat)
    cuff.rotation.x = Math.PI / 2
    cuff.position.set(0, 0, 0.025)

    const trim = new THREE.Mesh(trimGeo, accentMat)
    trim.rotation.x = Math.PI / 2
    trim.position.set(side === 'right' ? 0.036 : -0.036, 0.015, 0.14)

    const palm = new THREE.Mesh(palmGeo, suitMat)
    palm.position.set(0, -0.005, -0.025)

    const thumb = new THREE.Mesh(thumbGeo, armorMat)
    thumb.position.set(side === 'right' ? -0.035 : 0.035, 0.012, -0.02)

    arm.add(fore, cuff, trim, palm, thumb)
    return arm
  }

  // Right hand firmly gripping the weapon handle/receiver
  const rightArm = buildArm('right')
  rightArm.position.set(0.03, -0.08, 0.09)
  rightArm.rotation.set(0.18, -0.08, -0.08)
  hands.add(rightArm)

  // Left hand angled cleanly forward gripping the weapon foregrip/handguard
  const leftArm = buildArm('left')
  leftArm.position.set(-0.075, -0.075, -0.10)
  leftArm.rotation.set(0.12, 0.36, 0.22)
  hands.add(leftArm)

  const setHeroPalette = (id: string) => {
    const next = HERO_ARM_PALETTES[id] ?? HERO_ARM_PALETTES['cryo-nova']
    armorMat.color.set(next.armor)
    suitMat.color.set(next.undersuit)
    accentMat.color.set(next.accent)
  }

  return { hands, setHeroPalette }
}

export interface SkinLook {
  tint: string
  accent: string
}

/** Tints the weapon (not the arms) with a purchased skin, or restores the stock finish when `skin` is null. */
export function applySkin(vm: ViewModel, skin: SkinLook | null) {
  const tint = skin ? new THREE.Color(skin.tint) : null
  vm.group.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.material.userData.noSkin) return
    if (!mesh.userData.skinBase) {
      const own = mesh.material.clone() as THREE.MeshStandardMaterial
      mesh.material = own
      mesh.userData.skinBase = { color: own.color.clone(), emissive: own.emissive?.clone(), intensity: own.emissiveIntensity }
    }
    const base = mesh.userData.skinBase as { color: THREE.Color; emissive?: THREE.Color; intensity: number }
    const mat = mesh.material as THREE.MeshStandardMaterial
    if (!mat.color) return
    if (tint && skin) {
      mat.color.copy(base.color).lerp(tint, 0.78)
      if (mat.emissive) {
        mat.emissive.set(skin.accent)
        mat.emissiveIntensity = 0.16
      }
    } else {
      mat.color.copy(base.color)
      if (mat.emissive && base.emissive) {
        mat.emissive.copy(base.emissive)
        mat.emissiveIntensity = base.intensity
      }
    }
  })
}

const VM_CONFIG: Record<WeaponId, { scale: number; pos: [number, number, number]; rotY: number; muzzleZ: number; adsY: number }> = {
  frostbite: { scale: 0.50, pos: [0, 0.0, -0.06], rotY: Math.PI / 2, muzzleZ: -0.44, adsY: 0.06 },
  voltfang:  { scale: 0.58, pos: [0.02, -0.02, -0.10], rotY: Math.PI / 2, muzzleZ: -0.60, adsY: 0.05 },
  subzero:   { scale: 0.52, pos: [0, -0.01, -0.06], rotY: Math.PI / 2, muzzleZ: -0.48, adsY: 0.06 },
  voidcore:  { scale: 0.54, pos: [0, 0.0, -0.08], rotY: Math.PI / 2, muzzleZ: -0.52, adsY: 0.06 },
  prismarc:  { scale: 0.54, pos: [0, 0.0, -0.08], rotY: Math.PI / 2, muzzleZ: -0.56, adsY: 0.06 },
}

/** Builds a first-person weapon viewmodel from its Meshy 3D GLB with hero-matched armored forearms & gloved hands. */
export function buildViewModel(id: WeaponId, heroId = 'cryo-nova'): ViewModel {
  const def = WEAPONS[id]
  const cfg = VM_CONFIG[id]
  const g = new THREE.Group()
  const owned: { dispose: () => void }[] = []

  // Stylized armored forearms & gloved hands gripping the handle & foregrip (zero floating gun in 1P!)
  const { hands, setHeroPalette } = buildHeroArmoredHands(heroId, owned)
  g.add(hands)

  // Sleek temporary placeholder shown for the ~100ms while the Meshy GLB streams in
  const placeholder = new THREE.Group()
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#18222f', metalness: 0.85, roughness: 0.3 })
  const glowMat = new THREE.MeshBasicMaterial({ color: def.ammoColor, toneMapped: false })
  const pGeo = new THREE.BoxGeometry(0.06, 0.09, 0.44)
  const gGeo = new THREE.BoxGeometry(0.066, 0.018, 0.36)
  owned.push(bodyMat, glowMat, pGeo, gGeo)
  const pMesh = new THREE.Mesh(pGeo, bodyMat)
  pMesh.position.set(0, 0, -0.22)
  const gMesh = new THREE.Mesh(gGeo, glowMat)
  gMesh.position.set(0, 0.048, -0.22)
  placeholder.add(pMesh, gMesh)
  g.add(placeholder)

  // Subtle glowing elemental core light attached to the weapon
  const coreLight = new THREE.PointLight(def.ammoColor, 0.65, 1.4, 2)
  coreLight.position.set(0, 0.05, -0.28)
  g.add(coreLight)

  let disposed = false
  void loadArmoryWeaponMesh(id)
    .then((mesh) => {
      if (disposed) return
      placeholder.removeFromParent()
      // Re-center around (0,0,0) so the Armory pedestal Y-offset never floats the FPS viewmodel into the crosshair
      mesh.updateMatrixWorld(true)
      const rawCenter = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3())
      mesh.position.sub(rawCenter)
      const wrap = new THREE.Group()
      wrap.add(mesh)
      wrap.scale.setScalar(cfg.scale)
      wrap.rotation.set(0, cfg.rotY, 0)
      wrap.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2])
      wrap.traverse((o) => {
        o.frustumCulled = false
        if (o instanceof THREE.Mesh) o.castShadow = false
      })
      g.add(wrap)
    })
    .catch((err) => console.error('[MeshyStrike] Failed to load viewmodel GLB:', id, err))

  const muzzle = new THREE.Object3D()
  muzzle.position.set(0, 0.02, cfg.muzzleZ)
  g.add(muzzle)

  const ejection = new THREE.Object3D()
  ejection.position.set(0.05, 0.03, -0.14)
  g.add(ejection)

  g.traverse((o) => {
    o.frustumCulled = false
    if (o instanceof THREE.Mesh) o.castShadow = false
  })

  return {
    group: g,
    muzzle,
    ejection,
    adsY: cfg.adsY,
    setHeroPalette,
    dispose: () => {
      disposed = true
      owned.forEach((o) => o.dispose())
    },
  }
}
