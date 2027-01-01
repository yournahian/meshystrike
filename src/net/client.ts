import type { ClientMsg, ServerMsg } from '@/game/mpShared'

export class NetError extends Error {
  constructor(message: string) {
    super(message)
  }
}

export type WelcomeMsg = Extract<ServerMsg, { t: 'welcome' }>

/** Where the multiplayer server lives. Set VITE_MP_URL (a ws:// or wss:// address) once it is hosted. */
export function mpUrl(): string {
  const env: unknown = import.meta.env.VITE_MP_URL
  if (typeof env === 'string' && env) return env
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/mp`
}

export class NetClient {
  private ws: WebSocket | null = null
  private handler: ((m: ServerMsg) => void) | null = null
  private buffer: ServerMsg[] = []
  private manualClose = false
  onClose: (reason: string) => void = () => undefined

  setHandler(cb: (m: ServerMsg) => void) {
    this.handler = cb
    for (const m of this.buffer.splice(0)) cb(m)
  }

  connect(first: ClientMsg): Promise<WelcomeMsg> {
    return new Promise((resolve, reject) => {
      let welcomed = false
      let ws: WebSocket
      try {
        ws = new WebSocket(mpUrl())
      } catch {
        reject(new Error('Multiplayer address is invalid.'))
        return
      }
      this.ws = ws
      const timer = window.setTimeout(() => {
        if (!welcomed) {
          ws.close()
          reject(new Error('The multiplayer server did not respond.'))
        }
      }, 7000)
      ws.onopen = () => ws.send(JSON.stringify(first))
      ws.onmessage = (e) => {
        let m: ServerMsg
        try {
          m = JSON.parse(String(e.data)) as ServerMsg
        } catch {
          return
        }
        if (!welcomed) {
          window.clearTimeout(timer)
          if (m.t === 'welcome') {
            welcomed = true
            resolve(m)
          } else if (m.t === 'error') {
            this.manualClose = true
            ws.close()
            reject(new NetError(m.message))
          }
          return
        }
        if (this.handler) this.handler(m)
        else this.buffer.push(m)
      }
      ws.onerror = () => {
        if (!welcomed) {
          window.clearTimeout(timer)
          reject(new Error('Could not reach the multiplayer server. Start it with "bun run multiplayer" or check VITE_MP_URL.'))
        }
      }
      ws.onclose = () => {
        window.clearTimeout(timer)
        if (!welcomed) reject(new Error('Could not reach the multiplayer server. Start it with "bun run multiplayer" or check VITE_MP_URL.'))
        else if (!this.manualClose) this.onClose('Lost connection to the match.')
      }
    })
  }

  send(m: ClientMsg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m))
  }

  close() {
    this.manualClose = true
    this.ws?.close()
    this.ws = null
  }
}
