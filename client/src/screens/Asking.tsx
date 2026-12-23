import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { MAX_QUESTION, type View } from '../../../shared/protocol.ts';
import { send, useNet } from '../net.ts';
import { Button, HostAction, Name, Pile, plural, Screen, spring } from '../ui.tsx';

function Note({ name }: { name: string }) {
  const { hint } = useNet();
  const [text, setText] = useState('');
  useEffect(() => { if (hint) setText(hint.text); }, [hint]);
  const submit = () => { if (text.trim()) send({ t: 'question', text }); };
  return (
    <motion.form className="note" style={{ borderRadius: 28 }} initial={{ opacity: 0, y: 40, rotate: -1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }} exit={{ opacity: 0, scale: 0.08, y: 260, rotate: 14, transition: { duration: 0.5, ease: [0.5, 0, 0.8, 0.4] } }} transition={spring}
      onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <textarea value={text} maxLength={MAX_QUESTION} onChange={(e) => setText(e.target.value)} placeholder="Напиши свой вопрос" aria-label={`Вопрос. В центре ${name}`} enterKeyHint="send"
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
      <span className="note-count" data-near={text.length > MAX_QUESTION - 30 || undefined}>{MAX_QUESTION - text.length}</span>
      <div className="row">
        <Button type="submit" disabled={!text.trim()}>Отправить</Button>
        <Button kind="soft" onClick={() => send({ t: 'hint' })}>{hint ? 'Ещё подсказка' : 'Подсказка'}</Button>
      </div>
    </motion.form>
  );
}

export function Asking({ view }: { view: View }) {
  const center = view.players.find((p) => p.id === view.centerId)!;
  const me = view.you === center.id;
  const duo = view.needed === 1;
  return (
    <Screen className={me ? 'asking asking-me' : 'asking'}>
      <div className="asking-who">
        <p className="muted">{me ? 'Ты в центре внимания' : 'В центре внимания'}</p>
        <h2><Name p={center} big /></h2>
        <p className="lead">
          {me ? (duo ? 'Друг пишет тебе вопрос.' : 'Друзья пишут тебе вопросы. Кто какой задал, ты не узнаешь.')
            : view.youAsked ? 'Твой вопрос отправлен. Ждём остальных.'
              : duo ? 'Задай каверзный вопрос.' : `Задай каверзный вопрос. ${center.name} не узнает, кто его написал.`}
        </p>
      </div>
      <div className="asking-side">
        <AnimatePresence>{!me && !view.youAsked && <Note key="note" name={center.name} />}</AnimatePresence>
      </div>
      <div className="asking-foot">
        <Pile turn={view.turn} from={0} to={view.ready} />
        <span aria-live="polite">{view.ready ? `${plural(view.ready, 'Готов', 'Готово', 'Готово')} ${view.ready} из ${view.needed}` : 'Вопросов пока нет'}</span>
        {view.hostId === view.you && (view.ready > 0
          ? <HostAction label="Начать без остальных" confirm="Точно начать?" />
          : <HostAction label="Пропустить ход" confirm="Точно пропустить?" />)}
      </div>
    </Screen>
  );
}
