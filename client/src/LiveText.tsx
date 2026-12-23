import { useLayoutEffect, useRef } from 'react';
import { useFit } from './fit.ts';
import { reducedMotion } from './theme.ts';

const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter('ru', { granularity: 'grapheme' }) : null;
const split = (s: string) => (segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s));

interface Props { text: string; sent?: boolean; caret?: boolean; zoom?: number; placeholder?: string }

/** Живой ответ: новые буквы проступают чернилами, стёртые отрываются от строки и тают. */
export function LiveText({ text, sent = false, caret = true, zoom = 1, placeholder }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const ghosts = useRef<HTMLDivElement>(null);
  const chars = useRef<{ ch: string; el: HTMLSpanElement }[]>([]);
  const cursor = useRef<HTMLSpanElement | null>(null);
  const size = useFit(box, text, zoom, 14);

  useLayoutEffect(() => {
    const host = line.current!;
    const calm = reducedMotion();
    if (!cursor.current) {
      cursor.current = document.createElement('span');
      cursor.current.className = 'caret';
      host.append(cursor.current);
    }
    const next = split(text), prev = chars.current;
    let a = 0;
    while (a < prev.length && a < next.length && prev[a]!.ch === next[a]) a++;
    let z = 0;
    while (z < prev.length - a && z < next.length - a && prev[prev.length - 1 - z]!.ch === next[next.length - 1 - z]) z++;

    const removed = prev.slice(a, prev.length - z);
    if (!calm) {
      const spots = removed.slice(-50).map(({ ch, el }) => ({ ch, x: el.offsetLeft, y: el.offsetTop }));
      const px = getComputedStyle(host).fontSize;
      spots.forEach(({ ch, x, y }, i) => {
        if (!ch.trim()) return;
        const g = document.createElement('span');
        g.textContent = ch;
        g.style.cssText = `left:${x}px;top:${y}px;font-size:${px}`;
        ghosts.current!.append(g);
        const spin = (Math.random() - 0.5) * 50, drift = (Math.random() - 0.5) * 0.5;
        g.animate(
          [
            { opacity: 0.9, transform: 'none', filter: 'blur(0)' },
            { opacity: 0.55, transform: `translate(${drift * 0.3}em,.12em) rotate(${spin * 0.3}deg)`, filter: 'blur(0)', offset: 0.3 },
            { opacity: 0, transform: `translate(${drift}em,.85em) rotate(${spin}deg)`, filter: 'blur(5px)' },
          ],
          { duration: 560, delay: Math.min(i, 12) * 12, easing: 'cubic-bezier(.4,0,.7,.6)', fill: 'both' },
        ).finished.then(() => g.remove(), () => g.remove());
      });
    }
    removed.forEach(({ el }) => el.remove());

    const at = prev[prev.length - z]?.el ?? null;
    const added = next.slice(a, next.length - z).map((ch) => {
      const el = document.createElement('span');
      el.textContent = ch;
      if (!calm) el.className = 'ink';
      return { ch, el };
    });

    cursor.current.remove();
    for (const { el } of added) host.insertBefore(el, at);
    host.insertBefore(cursor.current, at);
    chars.current = [...prev.slice(0, a), ...added, ...prev.slice(prev.length - z)];
  }, [text]);

  // Если даже мелкий текст не влез, держим на виду место, где печатают.
  useLayoutEffect(() => {
    const el = box.current!;
    // У зрителей курсор скрыт и места не занимает, поэтому смотрим на букву перед ним.
    const c = cursor.current?.previousElementSibling as HTMLElement | null;
    if (c && el.scrollHeight > el.clientHeight + 1) el.scrollTop = c.offsetTop - el.clientHeight * 0.7;
  }, [text, size]);

  return (
    <div className="live" ref={box} data-sent={sent || undefined}>
      {!text && placeholder && <span className="live-placeholder" style={{ fontSize: size }}>{placeholder}</span>}
      <div className="answer-type live-line" ref={line} style={{ fontSize: size }} data-caret={(caret && !sent) || undefined} aria-hidden="true" />
      <div className="answer-type live-ghosts" ref={ghosts} aria-hidden="true" />
      <span className="sr" aria-live="polite">{sent ? text : ''}</span>
    </div>
  );
}
