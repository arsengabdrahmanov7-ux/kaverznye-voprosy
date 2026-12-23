import { useSyncExternalStore } from 'react';
import type { ClientMsg, ErrorCode, ServerMsg, View } from '../../shared/protocol.ts';

export interface Net {
  /** connecting: первый вход; lost: связь пропала посреди игры; taken: открыта другая вкладка. */
  status: 'connecting' | 'ready' | 'lost' | 'taken';
  view: View | null;
  live: string;
  hint: { text: string; n: number } | null;
  error: ErrorCode | null;
  /** Код из ссылки, по которой пришли. */
  invite: string | null;
  boardEndsAt: number;
}

const codeFromUrl = () => location.pathname.match(/^\/r\/(\d{6})\/?$/)?.[1] ?? null;
const store = {
  get(kind: 'sessionStorage' | 'localStorage', code: string) { try { return window[kind].getItem(`seat:${code}`); } catch { return null; } },
  set(code: string, token: string) { for (const k of ['sessionStorage', 'localStorage'] as const) try { window[k].setItem(`seat:${code}`, token); } catch { /* приватный режим */ } },
  drop(code: string) { for (const k of ['sessionStorage', 'localStorage'] as const) try { window[k].removeItem(`seat:${code}`); } catch { /* приватный режим */ } },
};

let state: Net = { status: 'connecting', view: null, live: '', hint: null, error: null, invite: codeFromUrl(), boardEndsAt: 0 };
let ws: WebSocket;
let seat: { code: string; token: string } | null = null;
let retry = 400, timer = 0, lastPong = 0;
const listeners = new Set<() => void>();
const reactions = new Set<(i: number) => void>();

const set = (patch: Partial<Net>) => { state = { ...state, ...patch }; listeners.forEach((f) => f()); };
export const useNet = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state);
export const onReaction = (f: (i: number) => void) => { reactions.add(f); return () => { reactions.delete(f); }; };
export const send = (m: ClientMsg) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };
export const clearError = () => { if (state.error) set({ error: null }); };
export const inviteLink = (code: string) => `${location.origin}/r/${code}`;

function connect() {
  clearTimeout(timer);
  const sock = (ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`));
  sock.onopen = () => {
    retry = 400;
    lastPong = Date.now();
    if (seat) return send({ t: 'resume', ...seat, force: true });
    const code = state.invite;
    const tab = code && store.get('sessionStorage', code);
    const device = code && store.get('localStorage', code);
    if (code && (tab || device)) send({ t: 'resume', code, token: (tab || device)!, force: !!tab });
    else { set({ status: 'ready' }); if (code) send({ t: 'check', code }); }
  };
  sock.onmessage = (e) => receive(JSON.parse(e.data) as ServerMsg);
  sock.onclose = (e) => {
    if (sock !== ws) return;
    if (e.code === 4001) return set({ status: 'taken' });
    set({ status: state.view ? 'lost' : 'connecting' });
    timer = window.setTimeout(connect, retry);
    retry = Math.min(retry * 1.7, 4000);
  };
}

function receive(m: ServerMsg) {
  switch (m.t) {
    case 'welcome':
      seat = { code: m.code, token: m.token };
      store.set(m.code, m.token);
      history.replaceState(null, '', `/r/${m.code}`);
      break;
    case 'state': {
      if (!seat) { // вернулись по сохранённому месту
        const token = store.get('sessionStorage', m.view.code) ?? store.get('localStorage', m.view.code);
        if (token) { seat = { code: m.view.code, token }; store.set(m.view.code, token); }
      }
      const fresh = state.view?.turn !== m.view.turn;
      set({
        status: 'ready', view: m.view, live: m.view.answer, error: null,
        hint: fresh ? null : state.hint, boardEndsAt: Date.now() + m.view.boardMsLeft,
      });
      break;
    }
    case 'typing': set({ live: m.text }); break;
    case 'react': reactions.forEach((f) => f(m.i)); break;
    case 'hint': set({ hint: { text: m.text, n: (state.hint?.n ?? 0) + 1 } }); break;
    case 'pong': lastPong = Date.now(); break;
    case 'room': set({ invite: m.code, error: null }); break;
    case 'error':
      if (m.code === 'resume-failed' || (m.code === 'no-room' && (seat || state.status !== 'ready'))) {
        const code = seat?.code ?? state.invite;
        // Место занято другой вкладкой: сохранённый ключ не трогаем, просто входим как новый игрок.
        if (code && m.code === 'no-room') store.drop(code);
        seat = null;
        set({ status: 'ready', view: null, error: m.code === 'no-room' ? 'no-room' : null });
        if (code && m.code === 'resume-failed') { set({ invite: code }); send({ t: 'check', code }); }
      } else set({ error: m.code, status: 'ready' });
  }
}

export function leave() {
  send({ t: 'leave' });
  if (seat) store.drop(seat.code);
  goHome();
}
export function goHome() {
  seat = null;
  history.replaceState(null, '', '/');
  set({ view: null, invite: null, error: null, live: '', hint: null });
}
export function takeOver() { set({ status: 'connecting' }); connect(); }

connect();
setInterval(() => {
  if (ws.readyState !== WebSocket.OPEN) return;
  if (Date.now() - lastPong > 25_000) ws.close(); else send({ t: 'ping' });
}, 8000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden || state.status === 'taken') return;
  lastPong = Date.now();
  if (ws.readyState > WebSocket.OPEN) connect();
});
