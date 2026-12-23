import { AnimatePresence, motion } from 'motion/react';
import { MAX_PLAYERS, type View } from '../../../shared/protocol.ts';
import { send } from '../net.ts';
import { Button, InviteButton, Name, Screen } from '../ui.tsx';

export function Lobby({ view }: { view: View }) {
  const host = view.hostId === view.you;
  const online = view.players.filter((p) => p.online).length;
  const hostName = view.players.find((p) => p.id === view.hostId)?.name;
  return (
    <Screen className="lobby">
      <div className="lobby-code">
        <p className="muted">Код комнаты</p>
        <p className="code">{view.code.slice(0, 3)}<span />{view.code.slice(3)}</p>
      </div>
      <motion.ul layout className="lobby-names" aria-label={`Игроки, ${view.players.length} из ${MAX_PLAYERS}`}>
        <AnimatePresence>
          {view.players.map((p) => <motion.li layout key={p.id} initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.7 }}><Name p={p} /></motion.li>)}
        </AnimatePresence>
      </motion.ul>
      <div className="lobby-foot">
        <p className="muted">
          {online < 2 ? 'Позови хотя бы одного друга, и можно начинать.' : host ? `Вас ${online}. Начинай, когда все зайдут.` : `Игру начнёт ${hostName}.`}
        </p>
        <div className="row">
          {host && online >= 2 && <Button onClick={() => send({ t: 'start' })}>Начать игру</Button>}
          <InviteButton code={view.code} kind={host && online >= 2 ? 'soft' : 'main'} />
        </div>
      </div>
    </Screen>
  );
}
