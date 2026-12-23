import { AnimatePresence, LayoutGroup, motion, MotionConfig } from 'motion/react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { goHome, takeOver, useNet } from './net.ts';
import { Answering } from './screens/Answering.tsx';
import { Asking } from './screens/Asking.tsx';
import { Board } from './screens/Board.tsx';
import { Entry } from './screens/Entry.tsx';
import { Home } from './screens/Home.tsx';
import { Lobby } from './screens/Lobby.tsx';
import { useTheme } from './theme.ts';
import { Button, InviteButton, Menu, Name, Screen, spring } from './ui.tsx';

const Space = lazy(() => import('./Space.tsx').catch(() => ({ default: () => <></> })));

export function App() {
  const net = useNet();
  const { view } = net;
  const theme = useTheme();
  const [door, setDoor] = useState<'home' | 'create' | 'join'>(net.invite ? 'join' : 'home');
  useEffect(() => { if (view) setDoor('home'); }, [view]);
  const center = view?.players.find((p) => p.id === view.centerId);
  const playing = !!view && view.phase !== 'lobby';

  let key: string, screen;
  if (net.status === 'taken') {
    key = 'taken';
    screen = <Screen className="notice"><h2>Игра открыта в другой вкладке</h2><Button onClick={takeOver}>Играть здесь</Button></Screen>;
  } else if (view) {
    key = view.phase === 'answering' || view.phase === 'asking' ? `${view.phase}-${view.turn}` : view.phase;
    screen = view.phase === 'lobby' ? <Lobby view={view} /> : view.phase === 'asking' ? <Asking view={view} /> : view.phase === 'answering' ? <Answering view={view} /> : <Board view={view} />;
  } else if (net.status === 'connecting' && net.invite) {
    key = 'wait';
    screen = <Screen className="notice"><h2>Входим в комнату</h2><p className="muted">Если сайт давно не открывали, это займёт до минуты.</p></Screen>;
  } else if (door === 'home') {
    key = 'home';
    screen = <Home onCreate={() => setDoor('create')} onCode={() => setDoor('join')} />;
  } else {
    key = door;
    screen = <Entry create={door === 'create'} onBack={() => { goHome(); setDoor('home'); }} />;
  }

  return (
    <MotionConfig reducedMotion="user" transition={spring}>
      <div className="backdrop" data-lit={!!center || undefined} aria-hidden="true" />
      {theme === 'space' && <Suspense fallback={null}><Space tone={center?.tone ?? null} /></Suspense>}
      <LayoutGroup>
        <div className="shell" data-phase={view?.phase ?? 'out'}>
          <header className="top">
            {playing && view.phase !== 'board'
              ? <div className="queue" aria-label="Игроки">{view.players.filter((p) => p.id !== view.centerId).map((p) => <span key={p.id} data-done={p.done || undefined}><Name p={p} /></span>)}</div>
              : <span className="brand">Каверзные вопросы</span>}
            <Menu view={view} />
          </header>
          <main>
            <AnimatePresence initial={false}><motion.div key={key} className="screen-slot" exit={{ opacity: 1 }}>{screen}</motion.div></AnimatePresence>
          </main>
          <AnimatePresence>
            {(net.status === 'lost' || (net.status === 'connecting' && !net.invite && door !== 'home')) && (
              <motion.div className="toast" role="status" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }}>{net.status === 'lost' ? 'Связь пропала. Подключаемся снова' : 'Подключаемся'}</motion.div>
            )}
            {net.status === 'ready' && view?.paused && (
              <motion.div className="toast" role="status" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }}>Остальные вышли. Игра на паузе <InviteButton code={view.code} kind="soft" /></motion.div>
            )}
          </AnimatePresence>
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}
