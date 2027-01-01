/**
 * Meshy Strike multiplayer server: global matchmaking and private rooms for free-for-all deathmatch.
 * Run with: bun run multiplayer   (set PORT to change the port; the dev server proxies /mp to it)
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { MP, SPAWNS, cleanName, type ClientMsg, type PlayerState, type ScoreRow, type ServerMsg } from '../src/game/mpShared'
import { WEAPONS, type WeaponId } from '../src/game/types'

interface Conn {
  id: string
  room: Room | null
  msgs: number
  windowStart: number
}

interface BunSocket {
  data: Conn
  send: (data: string) => void
  close: (code?: number, reason?: string) => void
}

declare const Bun: {
  serve: (opts: {
    port: number
    fetch: (req: Request, server: { upgrade: (req: Request, o: { data: Conn }) => boolean }) => Response | Promise<Response> | undefined
    websocket: {
      open: (ws: BunSocket) => void
      message: (ws: BunSocket, message: string | Uint8Array) => void
      close: (ws: BunSocket) => void
      idleTimeout?: number
      maxPayloadLength?: number
    }
  }) => unknown
}

interface P {
  id: string
  name: string
  ws: BunSocket
  hp: number
  alive: boolean
  kills: number
  deaths: number
  state: PlayerState | null
  respawnAt: number
  lastHit: Map<WeaponId, number>
}

interface Room {
  code: string
  global: boolean
  players: Map<string, P>
  endsAt: number
  ended: boolean
  nextAt: number
  lastScores: number
}

const PORT = Number(process.env.PORT) || 3002
const MATCH_MS = (Number(process.env.MP_MATCH_SECONDS) || MP.matchSeconds) * 1000
const KILL_LIMIT = Number(process.env.MP_KILL_LIMIT) || MP.killLimit

const DIST = join(process.cwd(), 'dist')
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain',
  '.glb': 'model/gltf-binary',
}

function serveStatic(pathname: string): Response | undefined {
  if (!existsSync(DIST)) return undefined
  let file = normalize(join(DIST, decodeURIComponent(pathname)))
  if (!file.startsWith(DIST)) return new Response('Forbidden', { status: 403 })
  if (!existsSync(file) || !statSync(file).isFile()) file = join(DIST, 'index.html')
  if (!existsSync(file)) return undefined
  const immutable = pathname.startsWith('/assets/')
  return new Response(readFileSync(file), {
    headers: {
      'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    },
  })
}

const rooms = new Map<string, Room>()
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'

const send = (ws: BunSocket, msg: ServerMsg) => {
  try {
    ws.send(JSON.stringify(msg))
  } catch {
    // socket already closing
  }
}

const broadcast = (room: Room, msg: ServerMsg, except?: string) => {
  const raw = JSON.stringify(msg)
  for (const p of room.players.values()) {
    if (p.id === except) continue
    try {
      p.ws.send(raw)
    } catch {
      // ignore closing sockets
    }
  }
}

const scoresOf = (room: Room): ScoreRow[] =>
  [...room.players.values()]
    .map((p) => ({ id: p.id, name: p.name, kills: p.kills, deaths: p.deaths }))
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)

const randomSpawn = (): [number, number] => SPAWNS[Math.floor(Math.random() * SPAWNS.length)]

function newCode(): string {
  for (;;) {
    const code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('')
    if (!rooms.has(code)) return code
  }
}

function makeRoom(global: boolean): Room {
  const room: Room = {
    code: newCode(), global, players: new Map(), endsAt: Date.now() + MATCH_MS, ended: false, nextAt: 0, lastScores: 0,
  }
  rooms.set(room.code, room)
  return room
}

function addPlayer(room: Room, conn: Conn, ws: BunSocket, name: string) {
  const p: P = {
    id: conn.id, name, ws, hp: 100, alive: true, kills: 0, deaths: 0, state: null, respawnAt: 0, lastHit: new Map(),
  }
  room.players.set(p.id, p)
  conn.room = room
  send(ws, {
    t: 'welcome',
    id: p.id,
    code: room.code,
    global: room.global,
    players: [...room.players.values()].filter((o) => o.id !== p.id).map((o) => ({ id: o.id, name: o.name, s: o.state, alive: o.alive })),
    scores: scoresOf(room),
    endsAt: room.endsAt,
    spawn: randomSpawn(),
  })
  broadcast(room, { t: 'joined', id: p.id, name }, p.id)
}

function removePlayer(conn: Conn) {
  const room = conn.room
  if (!room) return
  room.players.delete(conn.id)
  conn.room = null
  broadcast(room, { t: 'left', id: conn.id })
  if (room.players.size === 0) rooms.delete(room.code)
}

function findGlobalRoom(): Room {
  for (const r of rooms.values()) {
    if (r.global && r.players.size < MP.maxPlayers) return r
  }
  return makeRoom(true)
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isVec = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every(isNum)
const isWeapon = (v: unknown): v is WeaponId => typeof v === 'string' && v in WEAPONS

function validState(s: unknown): s is PlayerState {
  if (!s || typeof s !== 'object') return false
  const o = s as Record<string, unknown>
  return isNum(o.x) && isNum(o.y) && isNum(o.z) && isNum(o.yaw) && isNum(o.pitch) && isNum(o.mv) && isWeapon(o.w) && typeof o.ads === 'boolean'
}

function handleHit(room: Room, shooter: P, msg: Extract<ClientMsg, { t: 'hit' }>) {
  const target = room.players.get(msg.target)
  if (room.ended || !target || target === shooter || !shooter.alive || !target.alive) return
  if (!isWeapon(msg.w) || !shooter.state || !target.state) return
  const def = WEAPONS[msg.w]
  const now = Date.now()
  const minGap = (60000 / def.rpm) * 0.7
  if (now - (shooter.lastHit.get(msg.w) ?? 0) < minGap) return
  const dx = shooter.state.x - target.state.x
  const dz = shooter.state.z - target.state.z
  if (Math.hypot(dx, dz) > MP.maxHitRange) return
  shooter.lastHit.set(msg.w, now)
  const dmg = Math.round(def.damage * (msg.head === true ? def.headMul : 1))
  target.hp = Math.max(0, target.hp - dmg)
  send(target.ws, { t: 'hp', hp: target.hp, from: shooter.id })
  if (target.hp > 0) return
  target.alive = false
  target.deaths += 1
  target.respawnAt = now + MP.respawnMs
  shooter.kills += 1
  broadcast(room, { t: 'kill', killer: shooter.id, victim: target.id, head: msg.head === true, w: msg.w })
  broadcast(room, { t: 'scores', scores: scoresOf(room), endsAt: room.endsAt })
  if (shooter.kills >= KILL_LIMIT) endMatch(room)
}

function endMatch(room: Room) {
  if (room.ended) return
  room.ended = true
  room.nextAt = Date.now() + MP.intermissionMs
  const scores = scoresOf(room)
  broadcast(room, { t: 'matchEnd', scores, winner: scores[0]?.id ?? '', nextAt: room.nextAt })
}

function startMatch(room: Room) {
  room.ended = false
  room.endsAt = Date.now() + MATCH_MS
  for (const p of room.players.values()) {
    p.kills = 0
    p.deaths = 0
    p.hp = 100
    p.alive = true
    const spawn = randomSpawn()
    broadcast(room, { t: 'respawn', id: p.id, spawn })
  }
  broadcast(room, { t: 'matchStart', scores: scoresOf(room), endsAt: room.endsAt })
}

setInterval(() => {
  const now = Date.now()
  for (const room of rooms.values()) {
    if (room.ended) {
      if (now >= room.nextAt) startMatch(room)
      continue
    }
    if (now >= room.endsAt) {
      endMatch(room)
      continue
    }
    for (const p of room.players.values()) {
      if (!p.alive && now >= p.respawnAt) {
        p.alive = true
        p.hp = 100
        broadcast(room, { t: 'respawn', id: p.id, spawn: randomSpawn() })
      }
    }
    if (now - room.lastScores > 2000) {
      room.lastScores = now
      broadcast(room, { t: 'scores', scores: scoresOf(room), endsAt: room.endsAt })
    }
  }
}, 100)

function onMessage(ws: BunSocket, raw: string | Uint8Array) {
  const conn = ws.data
  const now = Date.now()
  if (now - conn.windowStart > 1000) {
    conn.windowStart = now
    conn.msgs = 0
  }
  if (++conn.msgs > 150) return
  let msg: ClientMsg
  try {
    msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)) as ClientMsg
  } catch {
    return
  }
  if (!msg || typeof msg !== 'object') return

  if (!conn.room) {
    if (msg.t === 'global') addPlayer(findGlobalRoom(), conn, ws, cleanName(msg.name))
    else if (msg.t === 'create') addPlayer(makeRoom(false), conn, ws, cleanName(msg.name))
    else if (msg.t === 'join') {
      const room = typeof msg.code === 'string' ? rooms.get(msg.code.toUpperCase().trim()) : undefined
      if (!room) send(ws, { t: 'error', message: 'No room with that code.' })
      else if (room.players.size >= MP.maxPlayers) send(ws, { t: 'error', message: 'That room is full.' })
      else addPlayer(room, conn, ws, cleanName(msg.name))
    }
    return
  }

  const room = conn.room
  const me = room.players.get(conn.id)
  if (!me) return
  switch (msg.t) {
    case 'state':
      if (validState(msg.s) && me.alive) {
        me.state = msg.s
        broadcast(room, { t: 'state', id: me.id, s: msg.s }, me.id)
      }
      break
    case 'shot':
      if (me.alive && isWeapon(msg.w) && isVec(msg.from) && isVec(msg.to)) broadcast(room, { t: 'shot', id: me.id, w: msg.w, from: msg.from, to: msg.to }, me.id)
      break
    case 'hit':
      if (typeof msg.target === 'string') handleHit(room, me, msg)
      break
  }
}

Bun.serve({
  port: PORT,
  fetch(req, server) {
    const url = new URL(req.url)
    if (url.pathname === '/health') return new Response(JSON.stringify({ ok: true, rooms: rooms.size }), { headers: { 'content-type': 'application/json' } })
    const conn: Conn = { id: crypto.randomUUID().slice(0, 8), room: null, msgs: 0, windowStart: Date.now() }
    if (server.upgrade(req, { data: conn })) return undefined
    return serveStatic(url.pathname) ?? new Response('Meshy Strike multiplayer server', { status: 426 })
  },
  websocket: {
    open() {},
    message: onMessage,
    close(ws) {
      removePlayer(ws.data)
    },
    idleTimeout: 60,
    maxPayloadLength: 4096,
  },
})

console.log(`Meshy Strike multiplayer listening on :${PORT}`)
