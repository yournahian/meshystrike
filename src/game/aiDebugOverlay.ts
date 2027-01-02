import * as THREE from 'three'
import type { BotDebugSnapshot } from './bots'

/**
 * Live ?debug=ai visualizer:
 * - Draws each living bot's A* path line (cyan for Blue, coral-red for Red)
 * - Draws each bot's 110° vision cone rays (12m preview)
 * - Marks each bot's 4-second last-seen enemy position
 * - Shows a compact HTML HUD table with state, target, HP, ammo, and stuck recoveries
 */
export class AiDebugOverlay {
  private group = new THREE.Group()
  private panel: HTMLDivElement | null = null
  private lines: THREE.Line[] = []
  private lastHtmlAt = 0

  constructor(private scene: THREE.Scene) {
    this.scene.add(this.group)
    if (typeof document !== 'undefined') {
      const div = document.createElement('div')
      div.style.cssText =
        'position:fixed;bottom:10px;right:10px;z-index:9999;background:rgba(15,25,35,0.92);color:#ECE8E1;border:1px solid rgba(255,70,85,0.6);padding:8px 10px;font:11px/1.35 monospace;pointer-events:none;max-width:440px;'
      document.body.appendChild(div)
      this.panel = div
    }
  }

  update(bots: BotDebugSnapshot[], now: number) {
    // Clear previous frame debug lines
    for (const l of this.lines) {
      this.group.remove(l)
      l.geometry.dispose()
      ;(l.material as THREE.Material).dispose()
    }
    this.lines = []

    const halfCone = (55 * Math.PI) / 180
    for (const b of bots) {
      if (b.state === 'DEAD') continue
      const color = b.team === 'blue' ? 0x00e5ff : 0xff4655

      // 1. A* path line
      if (b.path.length > 0) {
        const pts = [new THREE.Vector3(b.pos.x, b.pos.y + 0.3, b.pos.z)]
        for (const p of b.path) pts.push(new THREE.Vector3(p.x, Math.max(p.y, 0) + 0.3, p.z))
        const geo = new THREE.BufferGeometry().setFromPoints(pts)
        const mat = new THREE.LineBasicMaterial({ color })
        const line = new THREE.Line(geo, mat)
        this.group.add(line)
        this.lines.push(line)
      }

      // 2. 110° view cone rays (10m preview)
      const eye = new THREE.Vector3(b.pos.x, b.pos.y + 1.5, b.pos.z)
      const leftRay = new THREE.Vector3(
        eye.x + Math.sin(b.yaw + halfCone) * 10,
        eye.y,
        eye.z + Math.cos(b.yaw + halfCone) * 10,
      )
      const rightRay = new THREE.Vector3(
        eye.x + Math.sin(b.yaw - halfCone) * 10,
        eye.y,
        eye.z + Math.cos(b.yaw - halfCone) * 10,
      )
      const coneGeo = new THREE.BufferGeometry().setFromPoints([leftRay, eye, rightRay])
      const coneMat = new THREE.LineBasicMaterial({ color: 0xffd35c, transparent: true, opacity: 0.45 })
      const coneLine = new THREE.Line(coneGeo, coneMat)
      this.group.add(coneLine)
      this.lines.push(coneLine)

      // 3. Last-seen enemy memory cross
      if (b.lastSeen) {
        const ls = b.lastSeen
        const crossGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(ls.x - 0.4, ls.y + 0.6, ls.z),
          new THREE.Vector3(ls.x + 0.4, ls.y + 0.6, ls.z),
          new THREE.Vector3(ls.x, ls.y + 0.6, ls.z - 0.4),
          new THREE.Vector3(ls.x, ls.y + 0.6, ls.z + 0.4),
        ])
        const crossMat = new THREE.LineBasicMaterial({ color: 0xff00ff })
        const crossLine = new THREE.Line(crossGeo, crossMat)
        this.group.add(crossLine)
        this.lines.push(crossLine)
      }
    }

    // Throttle HTML table updates to 5Hz
    if (this.panel && now - this.lastHtmlAt >= 0.2) {
      this.lastHtmlAt = now
      const rows = bots
        .map((b) => {
          const c = b.team === 'blue' ? '#38bdf8' : '#FF4655'
          return `<tr><td style="color:${c};padding-right:6px">${b.callsign}</td><td style="padding-right:6px">${b.state}</td><td style="padding-right:6px">${b.hp}HP</td><td style="padding-right:6px">${b.ammo}R</td><td style="padding-right:6px">${b.targetCallsign ?? '-'}</td><td>S:${b.stuckRecoveries}</td></tr>`
        })
        .join('')
      this.panel.innerHTML = `<div style="color:#FF4655;font-weight:700;margin-bottom:4px">AI DEBUG (?debug=ai)</div><table>${rows}</table>`
    }
  }

  dispose() {
    for (const l of this.lines) {
      this.group.remove(l)
      l.geometry.dispose()
      ;(l.material as THREE.Material).dispose()
    }
    this.lines = []
    this.scene.remove(this.group)
    this.panel?.remove()
    this.panel = null
  }
}
