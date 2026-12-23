import { AnimatePresence, motion, type HTMLMotionProps, type Transition } from 'motion/react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { PlayerView, View } from '../../shared/protocol.ts';
import { inviteLink, leave, onReaction, send } from './net.ts';
import { REACTIONS } from '../../shared/protocol.ts';
import { reducedMotion, setTheme, THEMES, useTheme } from './theme.ts';

export const spring: Transition = { type: 'spring', stiffness: 210, damping: 27, mass: 1 };
export const quick: Transition = { type: 'spring', stiffness: 420, damping: 34 };

export function plural(n: number, one: string, few: string, many: string) {
  const d = n % 10, h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}

export function Button({ kind = 'main', ...p }: HTMLMotionProps<'button'> & { kind?: 'main' | 'soft' | 'text' }) {
  return <motion.button type="button" whileTap={{ scale: 0.96 }} transition={quick} {...p} className={`btn btn-${kind} ${p.className ?? ''}`} />;
}

/** Экран целиком. Содержимое сменяется мягко, а движение несут общие элементы: имена и записки. */
export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <motion.section className={`screen ${className}`} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.4, delay: 0.12 } }} exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: 0.16 } }}>
      {children}
    </motion.section>
  );
}

/** Имя игрока. Один и тот же элемент перелетает из очереди в центр и обратно. */
export function Name({ p, big = false, className = '' }: { p: Pick<PlayerView, 'id' | 'name' | 'tone'> & { online?: boolean }; big?: boolean; className?: string }) {
  return (
    <motion.span layoutId={`name-${p.id}`} transition={spring} className={`name ${big ? 'name-big' : ''} ${className}`} data-tone={p.tone} data-away={p.online === false || undefined} style={{ '--len': Math.max(5, p.name.length) } as CSSProperties}>
      <i className="planet" aria-hidden="true" />
      {p.name}
      {p.online === false && <span className="sr"> не в сети</span>}
    </motion.span>
  );
}

/** Стопка закрытых записок. Верхняя вырастает в экран ответа. */
export function Pile({ turn, from, to }: { turn: number; from: number; to: number }) {
  return (
    <div className="pile" aria-hidden="true">
      <AnimatePresence>
        {Array.from({ length: Math.max(0, to - from) }, (_, k) => from + k).map((i) => (
          <motion.i key={`${turn}-${i}`} layoutId={`slip-${turn}-${i}`} className="slip" style={{ borderRadius: 7, rotate: ((i * 37) % 13) - 6 }}
            initial={{ opacity: 0, y: -70, scale: 1.7 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring} />
        ))}
      </AnimatePresence>
    </div>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* нет https: пробуем старый способ */ }
  const t = document.createElement('textarea');
  t.value = text;
  t.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px';
  document.body.append(t);
  t.select();
  const ok = document.execCommand('copy');
  t.remove();
  return ok;
}

export function InviteButton({ code, kind = 'main' }: { code: string; kind?: 'main' | 'soft' | 'text' }) {
  const [note, setNote] = useState('');
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 2200); return () => clearTimeout(t); }, [note]);
  const link = inviteLink(code);
  const share = async () => {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'Каверзные вопросы', url: link }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    setNote((await copyText(link)) ? 'Ссылка скопирована' : link);
  };
  return <Button kind={kind} onClick={share} aria-live="polite">{note || 'Позвать друзей'}</Button>;
}

/** Действие создателя комнаты с подтверждением вторым нажатием. */
export function HostAction({ label, confirm }: { label: string; confirm: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return <Button kind="text" onClick={() => { if (armed) send({ t: 'force' }); setArmed(!armed); }}>{armed ? confirm : label}</Button>;
}

export function Menu({ view }: { view: View | null }) {
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const theme = useTheme();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    setSure(false);
    const down = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    addEventListener('pointerdown', down);
    addEventListener('keydown', key);
    return () => { removeEventListener('pointerdown', down); removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div className="menu" ref={root}>
      <motion.button ref={button} type="button" className="menu-button" whileTap={{ scale: 0.9 }} aria-expanded={open} aria-label={view ? 'Меню и тема' : 'Сменить тему'} onClick={() => setOpen(!open)}>
        <i className={`swatch swatch-${theme}`} />
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div className="menu-sheet" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.14 } }} transition={quick}>
            <div className="themes" role="group" aria-label="Тема">
              {THEMES.map((t) => (
                <button key={t.id} type="button" aria-pressed={theme === t.id} onClick={(e) => setTheme(t.id, e.currentTarget.querySelector('i')!)}>
                  <i className={`swatch swatch-${t.id}`} />{t.label}
                </button>
              ))}
            </div>
            {view && (
              <div className="menu-actions">
                <span>Комната {view.code}</span>
                <InviteButton code={view.code} kind="soft" />
                <Button kind="text" onClick={() => (sure ? leave() : setSure(true))}>{sure ? 'Точно выйти?' : 'Выйти из игры'}</Button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Реакции всплывают поверх ответа у всех сразу. */
export function ReactionLayer() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => onReaction((i) => {
    const layer = ref.current;
    if (!layer || layer.childElementCount > 30) return;
    const el = document.createElement('span');
    el.textContent = REACTIONS[i]!;
    el.style.left = `${12 + Math.random() * 76}%`;
    layer.append(el);
    const h = layer.clientHeight, sway = (Math.random() - 0.5) * 70;
    const frames = reducedMotion()
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }]
      : [
          { opacity: 0, transform: 'translate(-50%,0) scale(.3)' },
          { opacity: 1, transform: `translate(calc(-50% + ${sway * 0.4}px),${-h * 0.22}px) scale(1.15)`, offset: 0.22 },
          { opacity: 1, transform: `translate(calc(-50% + ${sway}px),${-h * 0.45}px) scale(1)`, offset: 0.6 },
          { opacity: 0, transform: `translate(calc(-50% + ${sway * 0.5}px),${-h * 0.7}px) scale(.85)` },
        ];
    el.animate(frames, { duration: 2100, easing: 'cubic-bezier(.2,.7,.3,1)' }).finished.then(() => el.remove(), () => el.remove());
  }), []);
  return <div className="reactions-layer" ref={ref} aria-hidden="true" />;
}
