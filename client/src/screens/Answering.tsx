import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { MAX_ANSWER, REACTIONS, type View } from '../../../shared/protocol.ts';
import { useFit } from '../fit.ts';
import { LiveText } from '../LiveText.tsx';
import { send, useNet } from '../net.ts';
import { Button, HostAction, Name, Pile, ReactionLayer, Screen, spring } from '../ui.tsx';

function Writer({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const size = useFit(box, text || 'Пиши, все смотрят', 1, 17);
  const last = useRef({ at: 0, timer: 0 });
  const latest = useRef(text);

  // Не чаще 20 раз в секунду, но последняя буква уходит всегда.
  const publish = (v: string) => {
    latest.current = v;
    const l = last.current;
    if (l.timer) return;
    l.timer = window.setTimeout(() => { l.timer = 0; l.at = Date.now(); send({ t: 'typing', text: latest.current }); }, Math.max(0, 50 - (Date.now() - l.at)));
  };
  useEffect(() => { area.current?.focus({ preventScroll: true }); const l = last.current; return () => { clearTimeout(l.timer); l.timer = 0; }; }, []);
  const submit = () => { if (text.trim()) { clearTimeout(last.current.timer); send({ t: 'answer', text }); } };

  return (
    <>
      <div className="live" ref={box}>
        <textarea ref={area} className="answer-type writer" style={{ fontSize: size }} value={text} maxLength={MAX_ANSWER} placeholder="Пиши, все смотрят" aria-label="Твой ответ"
          onChange={(e) => { setText(e.target.value); publish(e.target.value); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); submit(); } }} />
      </div>
      <div className="stage-foot">
        <Button onClick={submit} disabled={!text.trim()} onPointerDown={(e) => e.preventDefault()}>Ответить</Button>
        <span className="muted">{text.length > MAX_ANSWER - 60 ? `Осталось ${MAX_ANSWER - text.length}` : 'Видно каждую букву'}</span>
      </div>
    </>
  );
}

export function Answering({ view }: { view: View }) {
  const { live } = useNet();
  const center = view.players.find((p) => p.id === view.centerId)!;
  const me = view.you === center.id;
  const q = view.question!;
  const last = q.index + 1 === q.total;
  return (
    <Screen className="answering">
      <div className="stage-wrap">
        <AnimatePresence>
          <motion.div key={`${view.turn}-${q.index}`} layoutId={`slip-${view.turn}-${q.index}`} className="stage" style={{ borderRadius: 32, zIndex: q.index }} transition={spring} exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.35 } }}>
            <motion.div layout="position" className="stage-in" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.26, duration: 0.4 } }}>
              <p className="question stage-q">{q.text}</p>
              {me && !view.sent ? <Writer initial={view.answer} /> : (
                <>
                  <LiveText text={live} sent={view.sent} caret={false} placeholder={view.sent ? undefined : `${center.name} думает`} />
                  <div className="stage-foot">
                    {me ? null : (
                      <div className="react" role="group" aria-label="Реакции">
                        {REACTIONS.map((r, i) => <motion.button key={r} type="button" whileTap={{ scale: 0.75 }} aria-label={`Реакция ${r}`} onClick={() => send({ t: 'react', i })}>{r}</motion.button>)}
                      </div>
                    )}
                    {view.sent && <span className="muted">{last ? 'Это был последний вопрос' : 'Сейчас будет следующий'}</span>}
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        </AnimatePresence>
        <ReactionLayer />
      </div>
      <div className="answering-bar">
        <Name p={center} />
        <span className="muted">Вопрос {q.index + 1} из {q.total}</span>
        <Pile turn={view.turn} from={q.index + 1} to={q.total} />
        {view.hostId === view.you && !me && !view.sent && <HostAction label="Пропустить ход" confirm="Точно пропустить?" />}
      </div>
    </Screen>
  );
}
