import {
  BOARD_MS, MAX_AGE, MAX_ANSWER, MAX_NAME, MAX_PLAYERS, MAX_QUESTION, MIN_AGE, MIN_PLAYERS,
  type BoardGroup, type ErrorCode, type Phase, type View,
} from '../shared/protocol.ts';
import { HintDeck } from './hints.ts';

/** Сколько ждём пропавшего игрока, прежде чем играть без него. */
export const GRACE_MS = 20_000;
export const EMPTY_ROOM_MS = 10 * 60_000;

interface Player {
  id: string;
  token: string;
  name: string;
  age: number;
  tone: number;
  online: boolean;
  goneAt: number;
}

/** Автор хранится только здесь и никогда не попадает во View. */
interface Question { authorId: string; text: string }

export class RoomError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode) { super(code); this.code = code; }
}

/** Убирает управляющие и невидимые символы, схлопывает пробелы. */
export function clean(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  const flat = raw.replace(/[\p{Cc}\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...flat].slice(0, max).join('').trim();
}

/** Черновик ответа: переносы и пробелы сохраняем, чтобы было видно всё, как печатают. */
export function cleanDraft(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return [...raw.replace(/[\u202a-\u202e\u2066-\u2069]/g, '')].slice(0, MAX_ANSWER).join('');
}

/** Время, чтобы дочитать ответ до следующего вопроса. */
export const readingMs = (answer: string) => Math.min(8000, 3000 + answer.length * 30);

export class Room {
  readonly code: string;
  private players: Player[] = [];
  private hostId = '';
  private phase: Phase = 'lobby';
  private round = 0;
  private turn = 0;
  private order: string[] = [];
  private pos = -1;
  private questions: Question[] = [];
  private qIndex = 0;
  private draft = '';
  private sentUntil = 0;
  private board: BoardGroup[] = [];
  private boardUntil = 0;
  private skips = new Set<string>();
  private deck: HintDeck;
  private random: () => number;
  private now: number;
  private emptySince: number;

  constructor(code: string, now: number, random: () => number = Math.random) {
    this.code = code;
    this.now = now;
    this.emptySince = now;
    this.random = random;
    this.deck = new HintDeck(random);
  }

  get size() { return this.players.length; }
  get centerId() { return this.phase === 'asking' || this.phase === 'answering' ? this.order[this.pos] ?? null : null; }
  get expired() { return this.players.every((p) => !p.online) && this.now - this.emptySince > EMPTY_ROOM_MS; }

  private find(id: string | null) { return this.players.find((p) => p.id === id); }
  private present(p: Player) { return p.online || this.now - p.goneAt < GRACE_MS; }
  private get paused() { return this.phase !== 'lobby' && this.players.filter((p) => this.present(p)).length < MIN_PLAYERS; }

  join(id: string, token: string, rawName: unknown, rawAge: unknown): void {
    const base = clean(rawName, MAX_NAME);
    if (!base) throw new RoomError('bad-name');
    const age = Number(rawAge);
    if (!Number.isInteger(age) || age < MIN_AGE || age > MAX_AGE) throw new RoomError('bad-age');
    if (this.players.length >= MAX_PLAYERS) {
      const gone = this.players.find((p) => !this.present(p));
      if (gone) this.leave(gone.id);
    }
    if (this.players.length >= MAX_PLAYERS) throw new RoomError('full');
    let name = base;
    for (let n = 2; this.players.some((p) => p.name.toLowerCase() === name.toLowerCase()); n++) name = `${base} ${n}`;
    let tone = 0;
    while (this.players.some((p) => p.tone === tone)) tone++;
    this.players.push({ id, token, name, age, tone, online: true, goneAt: 0 });
    if (!this.find(this.hostId)) this.hostId = id;
    if (this.phase === 'asking' || this.phase === 'answering') this.order.push(id);
  }

  /** Возвращает id игрока или null. Без force не отбирает место у открытой вкладки. */
  resume(token: string, force: boolean): string | null {
    const p = this.players.find((x) => x.token === token);
    if (!p || (p.online && !force)) return null;
    p.online = true;
    // Ход прошёл мимо, пока игрока не было: ставим его в конец очереди.
    const at = this.order.indexOf(p.id);
    if (this.centerId && at >= 0 && at < this.pos && !this.board.some((g) => g.playerId === p.id)) {
      this.order.splice(at, 1);
      this.pos--;
      this.order.push(p.id);
    }
    return p.id;
  }

  disconnect(id: string): void {
    const p = this.find(id);
    if (!p) return;
    p.online = false;
    p.goneAt = this.now;
    if (this.players.every((x) => !x.online)) this.emptySince = this.now;
  }

  leave(id: string): void {
    const wasCenter = this.centerId === id;
    this.players = this.players.filter((p) => p.id !== id);
    this.skips.delete(id);
    if (this.players.every((x) => !x.online)) this.emptySince = this.now;
    const at = this.order.indexOf(id);
    if (at >= 0) {
      this.order.splice(at, 1);
      if (at <= this.pos) this.pos--;
    }
    if (wasCenter) this.nextTurn();
    this.settle();
  }

  start(id: string): void {
    if (id !== this.hostId || this.phase !== 'lobby') return;
    if (this.players.filter((p) => p.online).length < MIN_PLAYERS) return;
    this.startRound();
  }

  hint(id: string): string | null {
    if (this.phase !== 'asking' || id === this.centerId) return null;
    // Игрок в центре тоже в комнате, поэтому младший из всех и задаёт набор.
    return this.deck.draw(Math.min(...this.players.map((p) => p.age)));
  }

  ask(id: string, raw: unknown): boolean {
    const text = clean(raw, MAX_QUESTION);
    if (!text || this.phase !== 'asking' || id === this.centerId || !this.find(id)) return false;
    if (this.questions.some((q) => q.authorId === id)) return false;
    this.questions.push({ authorId: id, text });
    this.settle();
    return true;
  }

  type(id: string, raw: unknown): string | null {
    if (this.phase !== 'answering' || id !== this.centerId || this.sentUntil) return null;
    this.draft = cleanDraft(raw);
    return this.draft;
  }

  answer(id: string, raw: unknown): boolean {
    if (this.phase !== 'answering' || id !== this.centerId || this.sentUntil) return false;
    const text = cleanDraft(raw).trim();
    if (!text) return false;
    this.draft = text;
    this.sentUntil = this.now + readingMs(text);
    const center = this.find(id)!;
    let group = this.board.find((g) => g.playerId === id);
    if (!group) this.board.push((group = { playerId: id, name: center.name, tone: center.tone, items: [] }));
    group.items.push({ q: this.questions[this.qIndex]!.text, a: text });
    return true;
  }

  canReact(id: string) { return this.phase === 'answering' && id !== this.centerId; }

  skipBoard(id: string): void {
    if (this.phase !== 'board' || !this.find(id)) return;
    this.skips.add(id);
    this.settle();
  }

  /** Создатель двигает игру, если кто-то завис. */
  force(id: string): void {
    if (id !== this.hostId) return;
    if (this.phase === 'asking' && this.questions.length) this.openQuestions();
    else if (this.centerId) this.nextTurn();
  }

  /** Двигает время. Возвращает true, если что-то изменилось. */
  tick(now: number): boolean {
    const before = this.stamp();
    const dt = now - this.now;
    this.now = now;
    if (this.paused) {
      if (this.boardUntil) this.boardUntil += dt;
      if (this.sentUntil) this.sentUntil += dt;
    }
    this.settle();
    return before !== this.stamp();
  }

  private stamp() {
    return [this.phase, this.turn, this.qIndex, this.hostId, this.sentUntil > 0, this.paused, this.needed()].join();
  }

  private needed() {
    return this.players.filter((p) => p.id !== this.centerId && (this.present(p) || this.asked(p.id))).length;
  }
  private asked(id: string) { return this.questions.some((q) => q.authorId === id); }

  private settle(): void {
    const host = this.find(this.hostId);
    if (!host || !this.present(host)) {
      const next = this.players.find((p) => p.online);
      if (next) this.hostId = next.id;
    }
    if (this.paused) return;
    if (this.phase === 'asking') {
      const waiting = this.players.some((p) => p.id !== this.centerId && this.present(p) && !this.asked(p.id));
      if (!waiting && this.questions.length) this.openQuestions();
    } else if (this.phase === 'answering' && this.sentUntil && this.now >= this.sentUntil) {
      this.draft = '';
      this.sentUntil = 0;
      if (this.qIndex + 1 < this.questions.length) this.qIndex++;
      else this.nextTurn();
    } else if (this.phase === 'board') {
      const online = this.players.filter((p) => p.online);
      if (this.now >= this.boardUntil || (online.length > 0 && online.every((p) => this.skips.has(p.id)))) this.startRound();
    }
  }

  private startRound(): void {
    this.round++;
    this.board = [];
    this.boardUntil = 0;
    this.skips.clear();
    this.order = this.shuffle(this.players.map((p) => p.id));
    this.pos = -1;
    this.nextTurn();
  }

  private nextTurn(): void {
    this.questions = [];
    this.qIndex = 0;
    this.draft = '';
    this.sentUntil = 0;
    this.phase = 'asking';
    this.turn++;
    do this.pos++; while (this.pos < this.order.length && !this.present(this.find(this.order[this.pos]!)!));
    if (this.pos < this.order.length) return;
    this.phase = 'board';
    this.boardUntil = this.now + BOARD_MS;
  }

  private openQuestions(): void {
    this.questions = this.shuffle(this.questions);
    this.qIndex = 0;
    this.phase = 'answering';
  }

  private shuffle<T>(list: T[]): T[] {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  }

  view(you: string): View {
    const q = this.phase === 'answering' ? this.questions[this.qIndex] : undefined;
    const online = this.players.filter((p) => p.online);
    return {
      code: this.code, you, hostId: this.hostId, phase: this.phase, round: this.round, turn: this.turn, paused: this.paused,
      players: this.players.map((p) => {
        const at = this.order.indexOf(p.id);
        return { id: p.id, name: p.name, tone: p.tone, online: p.online, done: at >= 0 && at < this.pos };
      }),
      centerId: this.centerId,
      ready: this.questions.length,
      needed: this.needed(),
      youAsked: this.phase === 'asking' && this.asked(you),
      question: q ? { text: q.text, index: this.qIndex, total: this.questions.length } : null,
      answer: this.draft,
      sent: this.sentUntil > 0,
      board: this.phase === 'board' ? this.board : [],
      boardMsLeft: this.phase === 'board' ? Math.max(0, this.boardUntil - this.now) : 0,
      skips: online.filter((p) => this.skips.has(p.id)).length,
      skipsNeeded: online.length,
      youSkipped: this.skips.has(you),
    };
  }
}
