import { createServer, type IncomingMessage } from 'node:http';
import { randomInt, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { REACTIONS, type ClientMsg, type ErrorCode, type ServerMsg } from '../shared/protocol.ts';
import { Room, RoomError } from './room.ts';

const DIST = resolve(import.meta.dirname, '../dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};
const MAX_ROOMS = 2000;

interface Conn { ws: WebSocket; ip: string; id: string; room: Room | null; budget: number; budgetAt: number; alive: boolean }

const rooms = new Map<string, Room>();
const conns = new Set<Conn>();
/** Неудачные попытки угадать код комнаты по адресу, сбрасываются раз в минуту. */
const misses = new Map<string, number>();

const http = createServer(async (req, res) => {
  const path = decodeURIComponentSafe(new URL(req.url ?? '/', 'http://x').pathname);
  if (path === '/healthz') return void res.end('ok');
  const file = resolve(join(DIST, path));
  const inside = file.startsWith(DIST + sep);
  const asset = inside && extname(file) ? await readFile(file).catch(() => null) : null;
  if (!asset && path.startsWith('/assets/')) { res.statusCode = 404; return void res.end(); }
  const body = asset ?? (await readFile(join(DIST, 'index.html')).catch(() => null));
  if (!body) { res.statusCode = 503; return void res.end('Run "npm run build" first'); }
  res.setHeader('Content-Type', asset ? TYPES[extname(file)] ?? 'application/octet-stream' : TYPES['.html']!);
  res.setHeader('Cache-Control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.end(body);
});

function decodeURIComponentSafe(s: string) { try { return decodeURIComponent(s); } catch { return '/'; } }

const send = (c: Conn, msg: ServerMsg) => { if (c.ws.readyState === c.ws.OPEN) c.ws.send(JSON.stringify(msg)); };
const inRoom = (room: Room) => [...conns].filter((c) => c.room === room);
const broadcast = (room: Room) => inRoom(room).forEach((c) => send(c, { t: 'state', view: room.view(c.id) }));

function newCode(): string {
  for (;;) { const code = String(randomInt(100_000, 1_000_000)); if (!rooms.has(code)) return code; }
}

function lookup(c: Conn, code: unknown): Room {
  if ((misses.get(c.ip) ?? 0) > 30) throw new RoomError('slow-down');
  const room = typeof code === 'string' ? rooms.get(code) : undefined;
  if (!room) { misses.set(c.ip, (misses.get(c.ip) ?? 0) + 1); throw new RoomError('no-room'); }
  return room;
}

function enter(c: Conn, room: Room, name: unknown, age: unknown) {
  const id = randomUUID().slice(0, 8), token = randomUUID();
  room.join(id, token, name, age);
  c.id = id; c.room = room;
  send(c, { t: 'welcome', code: room.code, token });
  broadcast(room);
}

function detach(c: Conn, leave: boolean) {
  const room = c.room;
  c.room = null;
  if (!room) return;
  if (leave) room.leave(c.id); else room.disconnect(c.id);
  if (room.size === 0) rooms.delete(room.code); else broadcast(room);
}

function handle(c: Conn, m: ClientMsg) {
  if (m.t === 'ping') return send(c, { t: 'pong' });
  if (!c.room) {
    if (m.t === 'create') {
      if (rooms.size >= MAX_ROOMS) throw new RoomError('slow-down');
      const room = new Room(newCode(), Date.now());
      enter(c, room, m.name, m.age);
      rooms.set(room.code, room);
    } else if (m.t === 'join') enter(c, lookup(c, m.code), m.name, m.age);
    else if (m.t === 'check') { const r = lookup(c, m.code); send(c, { t: 'room', code: r.code, players: r.size }); }
    else if (m.t === 'resume') {
      const room = lookup(c, m.code);
      const id = typeof m.token === 'string' ? room.resume(m.token, m.force === true) : null;
      if (!id) throw new RoomError('resume-failed');
      for (const old of inRoom(room)) if (old.id === id) { old.room = null; old.ws.close(4001); }
      c.id = id; c.room = room;
      broadcast(room);
    }
    return;
  }
  const room = c.room, id = c.id;
  room.tick(Date.now());
  switch (m.t) {
    case 'start': room.start(id); break;
    case 'hint': { const text = room.hint(id); if (text) send(c, { t: 'hint', text }); return; }
    case 'question': room.ask(id, m.text); break;
    case 'typing': {
      const text = room.type(id, m.text);
      if (text !== null) for (const o of inRoom(room)) if (o !== c) send(o, { t: 'typing', text });
      return;
    }
    case 'answer': room.answer(id, m.text); break;
    case 'react':
      if (REACTIONS[m.i] && room.canReact(id)) for (const o of inRoom(room)) send(o, { t: 'react', i: m.i });
      return;
    case 'skip': room.skipBoard(id); break;
    case 'force': room.force(id); break;
    case 'leave': return detach(c, true);
    default: return;
  }
  broadcast(room);
}

const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 4096 });
const ipOf = (req: IncomingMessage) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress).split(',')[0]!.trim();

wss.on('connection', (ws, req) => {
  const c: Conn = { ws, ip: ipOf(req), id: '', room: null, budget: 80, budgetAt: Date.now(), alive: true };
  conns.add(c);
  ws.on('pong', () => { c.alive = true; });
  ws.on('error', () => {});
  ws.on('close', () => { conns.delete(c); detach(c, false); });
  ws.on('message', (raw) => {
    const now = Date.now();
    c.budget = Math.min(80, c.budget + (now - c.budgetAt) * 0.04);
    c.budgetAt = now;
    if (c.budget < 1) return;
    c.budget--;
    try {
      const m = JSON.parse(String(raw)) as ClientMsg | null;
      if (m && typeof m === 'object') handle(c, m);
    } catch (e) {
      if (e instanceof RoomError) send(c, { t: 'error', code: e.code as ErrorCode });
      else if (!(e instanceof SyntaxError)) console.error(e);
    }
  });
});

setInterval(() => {
  for (const room of rooms.values()) {
    if (room.tick(Date.now())) broadcast(room);
    if (room.expired) rooms.delete(room.code);
  }
}, 250);
setInterval(() => {
  for (const c of conns) { if (!c.alive) c.ws.terminate(); c.alive = false; c.ws.ping(); }
}, 15_000);
setInterval(() => misses.clear(), 60_000);

const port = Number(process.env.PORT) || 3000;
http.listen(port, () => {
  console.log(`Каверзные вопросы: http://localhost:${port}`);
  for (const list of Object.values(networkInterfaces())) for (const n of list ?? [])
    if (n.family === 'IPv4' && !n.internal) console.log(`С телефона в той же сети Wi-Fi: http://${n.address}:${port}`);
});
