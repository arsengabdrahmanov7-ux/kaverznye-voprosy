import { useLayoutEffect, useState, type RefObject } from 'react';

const WORD_MIN = 22;
/** Обычный кегль ответа: около 31px на телефоне и 58px на широком экране. */
const base = (width: number) => Math.min(58, 22 + width * 0.029);

/** Самый крупный кегль, при котором весь текст помещается в рамку. */
export function useFit(box: RefObject<HTMLElement | null>, text: string, zoom: number, min: number): number {
  const [size, setSize] = useState(32);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const mirror = document.createElement('div');
    mirror.className = 'answer-type fit-mirror';
    mirror.setAttribute('aria-hidden', 'true');
    // Невидимый знак в конце оставляет место под курсор и пустую последнюю строку.
    mirror.textContent = text + '\u200b';
    el.append(mirror);
    const measure = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      const fits = (px: number) => {
        mirror.style.fontSize = `${px}px`;
        return mirror.scrollHeight <= h && mirror.scrollWidth <= w;
      };
      const search = (lo: number, hi: number) => {
        while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (fits(mid)) lo = mid; else hi = mid - 1; }
        return lo;
      };
      // Сначала уменьшаем, не разрывая слов. Рвём слово, только если иначе станет слишком мелко.
      mirror.style.overflowWrap = 'normal';
      const top = Math.max(WORD_MIN, Math.round(Math.min(base(w) * zoom, h / 1.6)));
      if (fits(WORD_MIN)) return setSize(search(WORD_MIN, top));
      mirror.style.overflowWrap = 'anywhere';
      setSize(search(min, WORD_MIN));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    let live = true;
    document.fonts.ready.then(() => { if (live) measure(); });
    return () => { live = false; ro.disconnect(); mirror.remove(); };
  }, [box, text, zoom, min]);
  return size;
}
