import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark' | 'space';
export const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Белая' },
  { id: 'dark', label: 'Тёмная' },
  { id: 'space', label: 'Космос' },
];
const BAR: Record<Theme, string> = { light: '#ffffff', dark: '#1c1d21', space: '#05061a' };
const root = document.documentElement;
const listeners = new Set<() => void>();
const current = () => root.dataset.theme as Theme;
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function apply(theme: Theme) {
  root.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', BAR[theme]);
  listeners.forEach((f) => f());
}
apply(current());

/** Новая тема разливается кругом от нажатой кнопки. */
export function setTheme(theme: Theme, from: HTMLElement) {
  if (theme === current()) return;
  try { localStorage.setItem('theme', theme); } catch { /* приватный режим */ }
  if (!document.startViewTransition || reducedMotion()) return apply(theme);
  const r = from.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(() => apply(theme)).ready.then(() => {
    root.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
      { duration: 750, easing: 'cubic-bezier(.65,0,.15,1)', pseudoElement: '::view-transition-new(root)' },
    );
  }, () => {});
}

export const useTheme = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, current);
