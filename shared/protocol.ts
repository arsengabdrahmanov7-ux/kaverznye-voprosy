export const MAX_PLAYERS = 10;
export const MIN_PLAYERS = 2;
export const MAX_NAME = 16;
export const MAX_QUESTION = 160;
export const MAX_ANSWER = 300;
export const MIN_AGE = 6;
export const MAX_AGE = 99;
export const BOARD_MS = 30_000;
export const REACTIONS = ['😂', '🔥', '😳', '🤨', '💀'] as const;

export type Phase = 'lobby' | 'asking' | 'answering' | 'board';

export interface PlayerView {
  id: string;
  name: string;
  /** Номер цвета и планеты, 0–9. */
  tone: number;
  online: boolean;
  /** Уже был в центре в этом круге. */
  done: boolean;
}

export interface BoardGroup {
  playerId: string;
  name: string;
  tone: number;
  items: { q: string; a: string }[];
}

export interface View {
  code: string;
  you: string;
  hostId: string;
  phase: Phase;
  round: number;
  /** Растёт на каждый ход: по нему клиент понимает, что начался новый. */
  turn: number;
  paused: boolean;
  players: PlayerView[];
  centerId: string | null;
  ready: number;
  needed: number;
  youAsked: boolean;
  question: { text: string; index: number; total: number } | null;
  answer: string;
  sent: boolean;
  board: BoardGroup[];
  boardMsLeft: number;
  skips: number;
  skipsNeeded: number;
  youSkipped: boolean;
}

export type ClientMsg =
  | { t: 'create'; name: string; age: number }
  | { t: 'join'; code: string; name: string; age: number }
  | { t: 'resume'; code: string; token: string; force: boolean }
  | { t: 'check'; code: string }
  | { t: 'start' }
  | { t: 'hint' }
  | { t: 'question'; text: string }
  | { t: 'typing'; text: string }
  | { t: 'answer'; text: string }
  | { t: 'react'; i: number }
  | { t: 'skip' }
  | { t: 'force' }
  | { t: 'leave' }
  | { t: 'ping' };

export type ErrorCode = 'no-room' | 'full' | 'bad-name' | 'bad-age' | 'resume-failed' | 'slow-down';

export type ServerMsg =
  | { t: 'welcome'; code: string; token: string }
  | { t: 'room'; code: string; players: number }
  | { t: 'state'; view: View }
  | { t: 'typing'; text: string }
  | { t: 'react'; i: number }
  | { t: 'hint'; text: string }
  | { t: 'error'; code: ErrorCode }
  | { t: 'pong' };
