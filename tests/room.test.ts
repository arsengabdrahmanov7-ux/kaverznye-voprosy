import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_ROOM_MS, GRACE_MS, Room, RoomError } from '../server/room.ts';
import { BOARD_MS } from '../shared/protocol.ts';

function setup(n: number) {
  const room = new Room('123456', 0);
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  ids.forEach((id) => room.join(id, `t-${id}`, `Имя${id}`, 20));
  let now = 0;
  const pass = (ms: number) => { now += ms; return room.tick(now); };
  return { room, ids, pass };
}
const askAll = (room: Room, ids: string[]) => ids.filter((i) => i !== room.centerId).forEach((i) => room.ask(i, `вопрос?`));
function finishTurn(room: Room, pass: (ms: number) => void) {
  const c = room.centerId!; const turn = room.view(c).turn;
  while (room.view(c).turn === turn) { assert.ok(room.answer(c, '.')); pass(9000); }
}

for (const n of [2, 3, 10]) test(`полный круг на ${n} игроков`, () => {
  const { room, ids, pass } = setup(n);
  room.start('p0');
  const seen = new Set<string>();
  for (let i = 0; i < n; i++) {
    assert.equal(room.view('p0').phase, 'asking');
    seen.add(room.centerId!);
    askAll(room, ids);
    assert.equal(room.view('p0').question!.total, n - 1);
    finishTurn(room, pass);
  }
  assert.equal(seen.size, n);
  const v = room.view('p0');
  assert.equal(v.phase, 'board');
  assert.equal(v.board.length, n);
  assert.ok(v.board.every((g) => g.items.length === n - 1));
  pass(BOARD_MS - 1); assert.equal(room.view('p0').phase, 'board');
  pass(1); assert.equal(room.view('p0').round, 2);
});

test('автор, возраст и токены не видны никому', () => {
  const { room, ids } = setup(4);
  room.start('p0');
  const c = room.centerId!;
  const askers = ids.filter((i) => i !== c);
  room.ask(askers[0]!, 'секретный вопрос');
  for (const id of ids) {
    const json = JSON.stringify(room.view(id));
    assert.ok(!json.includes('секретный'), 'вопрос не виден до открытия');
    assert.ok(!/author|token|"age"|t-p/.test(json));
  }
  // Никто, кроме автора, не видит, кто именно уже отправил вопрос.
  const strip = (id: string) => { const { you, youAsked, ...rest } = room.view(id); return JSON.stringify(rest); };
  assert.equal(strip(c), strip(askers[1]!));
});

test('в центре себе вопрос не задать, второй раз тоже', () => {
  const { room, ids } = setup(3);
  room.start('p0');
  const a = ids.find((i) => i !== room.centerId)!;
  assert.equal(room.ask(room.centerId!, 'я'), false);
  assert.equal(room.ask(a, '   '), false);
  assert.equal(room.ask(a, 'раз'), true);
  assert.equal(room.ask(a, 'два'), false);
});

test('пробелы не ответ, точка ответ, печатает только центр', () => {
  const { room, ids } = setup(2);
  room.start('p0'); askAll(room, ids);
  const c = room.centerId!; const other = ids.find((i) => i !== c)!;
  assert.equal(room.type(other, 'взлом'), null);
  assert.equal(room.type(c, 'ну '), 'ну ');
  assert.equal(room.type(c, 'я'.repeat(999))!.length, 300);
  assert.equal(room.answer(c, ' \n '), false);
  assert.equal(room.answer(c, '.'), true);
  assert.equal(room.type(c, 'передумал'), null);
});

test('короткий обрыв связи ничего не ломает, долгий снимает с ожидания', () => {
  const { room, ids, pass } = setup(4);
  room.start('p0');
  const [a, b, late] = ids.filter((i) => i !== room.centerId) as [string, string, string];
  room.ask(a, '1'); room.ask(b, '2');
  room.disconnect(late);
  pass(GRACE_MS - 1); assert.equal(room.view(a).phase, 'asking');
  assert.equal(room.resume(`t-${late}`, false), late);
  room.disconnect(late);
  pass(GRACE_MS); assert.equal(room.view(a).phase, 'answering');
});

test('занятое место не отдаётся второй вкладке', () => {
  const { room } = setup(2);
  assert.equal(room.resume('t-p1', false), null);
  assert.equal(room.resume('t-p1', true), 'p1');
  assert.equal(room.resume('чужой', true), null);
});

test('создатель вышел: роль переходит, ход продолжается', () => {
  const { room, ids } = setup(3);
  room.start('p0');
  room.leave('p0');
  assert.notEqual(room.view('p1').hostId, 'p0');
  assert.ok(room.centerId && room.centerId !== 'p0');
  askAll(room, ids.slice(1));
  assert.equal(room.view('p1').phase, 'answering');
});

test('все варианты выхода по ходу круга доводят его до доски', () => {
  for (let leaver = 0; leaver < 4; leaver++) for (let at = 0; at < 4; at++) {
    const { room, ids, pass } = setup(4);
    let alive = ids;
    room.start('p0');
    for (let i = 0; i < 4 && room.view(alive[0]!).phase !== 'board'; i++) {
      if (i === at) { room.leave(`p${leaver}`); alive = ids.filter((x) => x !== `p${leaver}`); }
      if (room.view(alive[0]!).phase === 'board') break;
      askAll(room, alive); finishTurn(room, pass);
    }
    assert.equal(room.view(alive[0]!).phase, 'board');
    for (const id of alive) assert.ok(room.view(id).board.some((g) => g.playerId === id));
  }
});

test('опоздавший встаёт в конец очереди и получает ход', () => {
  const { room, ids, pass } = setup(2);
  room.start('p0');
  room.join('p2', 't', 'Поздний', 20);
  const all = [...ids, 'p2'];
  const order: string[] = [];
  for (let i = 0; i < 3; i++) { order.push(room.centerId!); askAll(room, all); finishTurn(room, pass); }
  assert.equal(order[2], 'p2');
  assert.equal(room.view('p0').phase, 'board');
});

test('кто пропустил свой ход из-за связи, получает его в конце', () => {
  const { room, ids, pass } = setup(3);
  room.start('p0');
  const c = room.centerId!;
  room.disconnect(c); pass(GRACE_MS);
  room.force(room.view(c).hostId);
  room.resume(`t-${c}`, false);
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) { seen.push(room.centerId!); askAll(room, ids); finishTurn(room, pass); }
  assert.equal(seen[2], c);
});

test('пропуск доски: ждём всех, кто в сети', () => {
  const { room, ids, pass } = setup(3);
  room.start('p0');
  for (let i = 0; i < 3; i++) { askAll(room, ids); finishTurn(room, pass); }
  room.skipBoard('p0'); room.skipBoard('p0'); room.skipBoard('p1');
  assert.equal(room.view('p0').phase, 'board');
  room.disconnect('p2'); pass(1);
  assert.equal(room.view('p0').round, 2);
});

test('один игрок: пауза, таймер доски стоит', () => {
  const { room, ids, pass } = setup(2);
  room.start('p0');
  for (let i = 0; i < 2; i++) { askAll(room, ids); finishTurn(room, pass); }
  room.leave('p1');
  assert.ok(room.view('p0').paused);
  pass(BOARD_MS * 3);
  assert.equal(room.view('p0').phase, 'board');
  room.join('p3', 't', 'Новый', 20);
  assert.ok(!room.view('p0').paused);
});

test('вход: имена, возраст, предел в 10 игроков', () => {
  const { room } = setup(9);
  const fails = (name: unknown, age: unknown, code: string) =>
    assert.throws(() => room.join('x', 'x', name, age), (e) => e instanceof RoomError && e.code === code);
  fails('  ', 20, 'bad-name'); fails('Оля', 5, 'bad-age'); fails('Оля', 'abc', 'bad-age'); fails('Оля', 20.5, 'bad-age');
  room.join('p9', 't', 'имяp0', 20);
  assert.equal(room.view('p9').players[9]!.name, 'имяp0 2');
  fails('Оля', 20, 'full');
});

test('подсказки идут по младшему в комнате', async () => {
  const { decks } = await import('../server/hints.ts');
  const { room, ids } = setup(3);
  room.join('kid', 't', 'Малой', 11);
  room.start('p0');
  const a = [...ids, 'kid'].find((i) => i !== room.centerId)!;
  for (let i = 0; i < 40; i++) assert.ok(decks.kids.includes(room.hint(a)!));
  assert.equal(room.hint(room.centerId!), null);
});

test('пустая комната удаляется через 10 минут', () => {
  const { room, ids, pass } = setup(2);
  ids.forEach((i) => room.disconnect(i));
  pass(EMPTY_ROOM_MS); assert.ok(!room.expired);
  pass(1); assert.ok(room.expired);
});
