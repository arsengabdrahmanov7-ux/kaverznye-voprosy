import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { MAX_AGE, MAX_NAME, MIN_AGE, type ErrorCode } from '../../../shared/protocol.ts';
import { clearError, send, useNet } from '../net.ts';
import { Button, Screen, spring } from '../ui.tsx';

const ERRORS: Record<ErrorCode, string> = {
  'no-room': 'Комнаты с таким кодом нет. Проверь код или создай свою.',
  full: 'В комнате уже 10 человек, больше не войти.',
  'bad-name': 'Напиши имя, хотя бы одну букву.',
  'bad-age': `Возраст: от ${MIN_AGE} до ${MAX_AGE}.`,
  'resume-failed': 'Не удалось вернуться на своё место. Войди заново.',
  'slow-down': 'Слишком много попыток. Подожди минуту.',
};
const recall = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const remember = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } };

type Step = 'code' | 'name' | 'age';

export function Entry({ create, onBack }: { create: boolean; onBack: () => void }) {
  const net = useNet();
  const [step, setStep] = useState<Step>(create || net.invite ? 'name' : 'code');
  const [code, setCode] = useState(net.invite ?? '');
  const [name, setName] = useState(() => recall('name'));
  const [age, setAge] = useState(() => recall('age'));
  const [local, setLocal] = useState<ErrorCode | null>(null);
  const error = local ?? net.error;

  useEffect(() => { if (step === 'code' && net.invite && net.invite === code) setStep('name'); }, [net.invite, step, code]);
  useEffect(() => { if (net.error === 'no-room') setStep('code'); }, [net.error]);

  const fields = {
    code: { title: 'Код комнаты', hint: 'Шесть цифр, их видит создатель.', value: code, set: (v: string) => setCode(v.replace(/\D/g, '').slice(0, 6)), ok: code.length === 6, action: 'Дальше' },
    name: { title: 'Как тебя зовут?', hint: 'Так тебя увидят друзья.', value: name, set: (v: string) => setName(v.slice(0, MAX_NAME)), ok: !!name.trim(), action: 'Дальше' },
    age: { title: 'Сколько тебе лет?', hint: 'Другим не покажем. Возраст нужен, чтобы подобрать подсказки.', value: age, set: (v: string) => setAge(v.replace(/\D/g, '').slice(0, 2)), ok: !!age, action: create ? 'Создать комнату' : 'Войти в комнату' },
  };
  const f = fields[step];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    clearError();
    setLocal(null);
    if (step === 'code') { if (f.ok) { if (net.invite === code) setStep('name'); else send({ t: 'check', code }); } return; }
    if (step === 'name') { if (!name.trim()) return setLocal('bad-name'); remember('name', name.trim()); return setStep('age'); }
    const n = Number(age);
    if (!age || n < MIN_AGE || n > MAX_AGE) return setLocal('bad-age');
    remember('age', age);
    send(create ? { t: 'create', name, age: n } : { t: 'join', code: net.invite ?? code, name, age: n });
  };
  const back = () => { clearError(); setLocal(null); if (step === 'age') setStep('name'); else onBack(); };

  return (
    <Screen className="entry">
      <form onSubmit={submit} noValidate>
        <div className="entry-stage">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.label key={step} className="entry-field" initial={{ opacity: 0, scale: 0.94, filter: 'blur(8px)' }} animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }} exit={{ opacity: 0, scale: 1.05, filter: 'blur(8px)', transition: { duration: 0.2 } }} transition={spring}>
              <span className="question">{f.title}</span>
              <input
                autoFocus value={f.value} onChange={(e) => { setLocal(null); clearError(); f.set(e.target.value); }}
                inputMode={step === 'name' ? 'text' : 'numeric'} autoComplete={step === 'name' ? 'nickname' : 'off'} enterKeyHint={step === 'age' ? 'go' : 'next'}
                autoCapitalize="words" spellCheck={false} aria-invalid={!!error} aria-describedby="entry-hint"
                style={{ '--len': Math.max(6, f.value.length + 1) } as CSSProperties}
              />
            </motion.label>
          </AnimatePresence>
          <p id="entry-hint" className={error ? 'error' : 'muted'} role={error ? 'alert' : undefined}>{error ? ERRORS[error] : f.hint}</p>
        </div>
        <div className="row">
          <Button type="submit" disabled={!f.ok}>{f.action}</Button>
          <Button kind="text" onClick={back}>Назад</Button>
        </div>
      </form>
    </Screen>
  );
}
