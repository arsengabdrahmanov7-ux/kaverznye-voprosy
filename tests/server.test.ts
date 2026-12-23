import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import WebSocket from 'ws';
import type { ClientMsg, ServerMsg, View } from '../shared/protocol.ts';

const PORT = 3977;
let proc: ChildProcess;
before(async () => {
  proc = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await once(proc.stdout!, 'data');
});
after(() => { proc.kill(); });

class Client {
  ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  log: ServerMsg[] = [];
  constructor() { this.ws.on('message', (d) => this.log.push(JSON.parse(String(d)))); }
  async open() { await once(this.ws, 'open'); return this; }
  send(m: ClientMsg) { this.ws.send(JSON.stringify(m)); }
  async until<T extends ServerMsg['t']>(t: T, ok: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true) {
    for (let i = 0; i < 300; i++) {
      const m = this.log.findLast((x) => x.t === t && ok(x as never));
      if (m) return m as Extract<ServerMsg, { t: T }>;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`не дождались ${t}: ${JSON.stringify(this.log.at(-1))}`);
  }
  state(ok: (v: View) => boolean) { return this.until('state', (m) => ok(m.view)).then((m) => m.view); }
}

test('вход, живая печать, реакции, обрыв и возврат', async () => {
  const a = await new Client().open(), b = await new Client().open();
  a.send({ t: 'create', name: 'Аня', age: 20 });
  const { code } = await a.until('welcome');
  b.send({ t: 'join', code, name: 'Боря', age: 21 });
  const { token } = await b.until('welcome');
  await a.state((v) => v.players.length === 2);
  a.send({ t: 'start' });
  const v = await a.state((x) => x.phase === 'asking');
  const [center, asker] = v.centerId === v.you ? [a, b] : [b, a];
  asker.send({ t: 'hint' });
  const { text } = await asker.until('hint');
  asker.send({ t: 'question', text });
  assert.equal((await center.state((x) => x.phase === 'answering')).question!.text, text);
  center.send({ t: 'typing', text: 'Ну' });
  await asker.until('typing', (m) => m.text === 'Ну');
  asker.send({ t: 'react', i: 1 });
  await center.until('react', (m) => m.i === 1);
  b.ws.close();
  await a.state((x) => x.players.some((p) => !p.online));
  const b2 = await new Client().open();
  b2.send({ t: 'resume', code, token, force: false });
  assert.equal((await b2.state((x) => x.phase === 'answering')).answer, 'Ну');
  [a, b2].forEach((c) => c.ws.close());
});

test('ошибки и мусор не роняют сервер', async () => {
  const c = await new Client().open();
  c.ws.send('{{{'); c.ws.send('null'); c.ws.send('[]'); c.ws.send('{"t":"join","code":{},"name":5}');
  assert.equal((await c.until('error')).code, 'no-room');
  c.send({ t: 'create', name: '', age: 20 });
  await c.until('error', (m) => m.code === 'bad-name');
  c.send({ t: 'ping' });
  await c.until('pong');
  for (let i = 0; i < 40; i++) c.send({ t: 'check', code: '000000' });
  await c.until('error', (m) => m.code === 'slow-down');
  const res = await fetch(`http://127.0.0.1:${PORT}/..%2f..%2fpackage.json`);
  assert.ok(!(await res.text()).includes('kaverznye-voprosy"'));
  c.ws.close();
});
