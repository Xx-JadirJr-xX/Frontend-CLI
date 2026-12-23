import { Scale } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { describe, isJudgeable, TIE, type Comparison, type Verdict as Decision } from '@tool/shared/comparison';
import { useApp } from './store';

/** Keeps the choice and the note, on the screen and in the history. */
export function decide(id: string, changes: Partial<Decision>): void {
  const { open } = useApp.getState();
  if (open?.id !== id) return;
  const before = open.verdict;
  const verdict = { ...before, ...changes };
  const put = (value: Decision) => useApp.setState(({ open: now }) => (now?.id === id ? { open: { ...now, verdict: value } } : {}));
  put(verdict);
  attempt(
    window.app.setVerdict(id, verdict).catch((error: unknown) => {
      put(before);
      throw error;
    }),
  );
}

/** What the user thinks of the answers. */
export function Verdict({ comparison }: { comparison: Comparison }) {
  const { id, answers, verdict } = comparison;
  const winner = answers.find((answer) => answer.id === verdict.winner);
  return (
    <section className="verdict" aria-label="Sua escolha">
      <h2>Sua escolha</h2>
      {isJudgeable(comparison) ? (
        <div className="verdict-choice">
          <p>{winner ? <b>{describe(winner)}</b> : verdict.winner === TIE ? <b>Empate</b> : 'Escolha a melhor resposta no alto da coluna dela.'}</p>
          <button className="button" aria-pressed={verdict.winner === TIE} onClick={() => decide(id, { winner: verdict.winner === TIE ? null : TIE })}>
            <Scale size={13} aria-hidden /> Empate
          </button>
        </div>
      ) : (
        <p className="hint">{answers.some(({ status }) => status === 'running') ? 'Dá para escolher quando todos terminarem.' : 'São precisas duas respostas completas para escolher a melhor.'}</p>
      )}
      <Note id={id} initial={verdict.note} />
    </section>
  );
}

/** Kept while it is written, without a button to forget. */
function Note({ id, initial }: { id: string; initial: string }) {
  const [text, setText] = useState(initial);
  const pending = useRef<string | null>(null);
  const flush = useRef(() => {});
  flush.current = () => {
    if (pending.current === null) return;
    const note = pending.current;
    pending.current = null;
    // Straight to the history: by now another comparison may be on the screen.
    const { open } = useApp.getState();
    if (open?.id === id) decide(id, { note });
    else attempt(window.app.getComparison(id).then(({ verdict }) => window.app.setVerdict(id, { ...verdict, note })));
  };
  useEffect(() => {
    if (pending.current === null) return;
    const timer = setTimeout(() => flush.current(), 400);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => {
    const leave = () => flush.current();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);
  return (
    <textarea
      aria-label="Por quê"
      placeholder="Por quê? (opcional)"
      rows={2}
      maxLength={20_000}
      value={text}
      onBlur={() => flush.current()}
      onChange={(event) => {
        pending.current = event.target.value;
        setText(event.target.value);
      }}
    />
  );
}
