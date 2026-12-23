import { useEffect, useState } from 'react';
import { LiveText } from '../LiveText.tsx';
import { reducedMotion } from '../theme.ts';
import { Button, Screen } from '../ui.tsx';

const SCENES = [
  { q: 'Кому ты соврал последним?', first: 'Никому', then: 'Маме. Сказал, что поел' },
  { q: 'Что ты удалил из телефона?', first: 'Ничего такого', then: 'Переписку. Всю' },
  { q: 'Кто здесь тебя бесит?', first: 'Да вы все класс', then: 'Да вы все бесите' },
];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Главный экран сразу показывает саму игру: человек пишет, передумывает и пишет другое. */
function useDemo() {
  const [scene, setScene] = useState(0);
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (reducedMotion()) { setText(SCENES[0]!.then); return; }
    let live = true;
    (async () => {
      await wait(900);
      for (let i = 0; live; i = (i + 1) % SCENES.length) {
        const { first, then } = SCENES[i]!;
        setScene(i); setSent(false); setText('');
        await wait(900);
        let keep = 0;
        while (first[keep] === then[keep]) keep++;
        for (let n = 1; n <= first.length && live; n++) { setText(first.slice(0, n)); await wait(70 + Math.random() * 90); }
        await wait(1100);
        for (let n = first.length - 1; n >= keep && live; n--) { setText(first.slice(0, n)); await wait(55); }
        await wait(650);
        for (let n = keep + 1; n <= then.length && live; n++) { setText(then.slice(0, n)); await wait(60 + Math.random() * 100); }
        await wait(500);
        if (live) setSent(true);
        await wait(2800);
      }
    })();
    return () => { live = false; };
  }, []);
  return { q: SCENES[scene]!.q, text, sent };
}

export function Home({ onCreate, onCode }: { onCreate: () => void; onCode: () => void }) {
  const demo = useDemo();
  return (
    <Screen className="home">
      <h1 className="sr">Каверзные вопросы</h1>
      <div className="home-demo" aria-hidden="true">
        <p className="question">{demo.q}</p>
        <LiveText text={demo.text} sent={demo.sent} zoom={1.5} />
      </div>
      <div className="home-foot">
        <p>Друзья задают вопросы анонимно. Ты отвечаешь, и все видят каждую букву, даже стёртую.</p>
        <div className="row">
          <Button onClick={onCreate}>Создать комнату</Button>
          <Button kind="soft" onClick={onCode}>Войти по коду</Button>
        </div>
      </div>
    </Screen>
  );
}
