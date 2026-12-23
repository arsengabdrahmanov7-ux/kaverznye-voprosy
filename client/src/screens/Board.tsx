import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import type { View } from '../../../shared/protocol.ts';
import { send, useNet } from '../net.ts';
import { Button, Name, Screen, spring } from '../ui.tsx';

export function Board({ view }: { view: View }) {
  const { boardEndsAt } = useNet();
  const [left, setLeft] = useState(30);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((view.paused ? view.boardMsLeft : boardEndsAt - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 200);
    return () => clearInterval(t);
  }, [boardEndsAt, view.paused, view.boardMsLeft]);
  return (
    <Screen className="board">
      <div className="board-scroll" tabIndex={0} aria-label="Все ответы круга">
        <h2 className="board-title">Кто что ответил</h2>
        {view.board.length === 0 && <p className="lead">В этом круге никто не ответил. Попробуем ещё раз.</p>}
        {view.board.map((g, i) => (
          <motion.section key={g.playerId} className="board-group" initial={{ opacity: 0, y: 90, scale: 0.92 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ ...spring, delay: 0.1 + Math.min(i, 5) * 0.09 }}>
            <h3><Name p={{ id: g.playerId, name: g.name, tone: g.tone }} /></h3>
            <dl>
              {g.items.map((it, k) => <div key={k}><dt>{it.q}</dt><dd>{it.a}</dd></div>)}
            </dl>
          </motion.section>
        ))}
      </div>
      <div className="board-foot">
        <p><span className="board-num">{left}</span><span className="muted">до нового круга</span></p>
        <Button onClick={() => send({ t: 'skip' })} disabled={view.youSkipped}>
          {view.youSkipped ? `Готовы ${view.skips} из ${view.skipsNeeded}` : view.skips ? `Пропустить (${view.skips} из ${view.skipsNeeded})` : 'Пропустить'}
        </Button>
      </div>
    </Screen>
  );
}
