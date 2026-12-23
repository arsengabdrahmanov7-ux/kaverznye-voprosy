/** Держит размер приложения равным видимой области, чтобы клавиатура ничего не закрывала. */
export function trackViewport() {
  const vv = window.visualViewport;
  const root = document.documentElement;
  const apply = () => {
    // При увеличении щипком область меньше экрана, но раскладку менять не нужно.
    if (vv && vv.scale > 1.05) return;
    const h = vv?.height ?? window.innerHeight;
    root.style.setProperty('--vh', `${h}px`);
    root.style.setProperty('--vt', `${vv?.offsetTop ?? 0}px`);
    root.toggleAttribute('data-short', h < 460);
    root.toggleAttribute('data-tiny', h < 270);
  };
  vv?.addEventListener('resize', apply);
  vv?.addEventListener('scroll', apply);
  window.addEventListener('resize', apply);
  apply();
}
