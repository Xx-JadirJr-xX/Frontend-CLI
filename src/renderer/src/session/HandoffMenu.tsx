import { ArrowRightLeft } from 'lucide-react';
import { useState } from 'react';
import { PROVIDERS, type ProviderId } from '@shared/provider';
import type { SessionSnapshot } from '@shared/session';
import { loadChoices } from '../choices';
import { useApp } from '../store';
import { errorText } from '../ui/format';
import { handoffPrompt, lastAnswer, reviewReply, type HandoffKind } from './handoff';

const other = (provider: ProviderId): ProviderId => (provider === 'claude' ? 'codex' : 'claude');

/** Hands the work to the other agent, in the same folder. */
export function HandoffMenu({ session, ready }: { session: SessionSnapshot; ready: boolean }) {
  const createSession = useApp((state) => state.createSession);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = other(session.provider);
  const name = PROVIDERS[target].name;
  const reviewing = session.origin?.kind === 'review';
  if (!ready || reviewing || session.running || !session.items.some(({ kind }) => kind === 'assistant')) return null;

  const start = async (kind: HandoffKind) => {
    setBusy(true);
    setError(null);
    const preferred = loadChoices().settings[target];
    try {
      await createSession({
        provider: target,
        cwd: session.cwd,
        // A reviewer has no reason to write, so anything it tries to change is asked first.
        settings: { ...preferred, permission: kind === 'review' ? 'ask' : session.settings.permission },
        prompt: handoffPrompt(session, kind),
        isolate: false,
        origin: { sessionId: session.id, kind },
      });
    } catch (reason) {
      setError(errorText(reason));
      setBusy(false);
    }
  };

  return (
    <div className="handoff">
      <ArrowRightLeft size={14} aria-hidden />
      <button className="link" disabled={busy} onClick={() => void start('review')}>
        Pedir revisão ao {name}
      </button>
      <button className="link" disabled={busy} onClick={() => void start('continue')}>
        Continuar no {name}
      </button>
      {busy && <span className="muted">Iniciando…</span>}
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** Takes a finished review back to the conversation that asked for it. */
export function ReviewReturn({ session }: { session: SessionSnapshot }) {
  const { sessions, setDraft, show } = useApp();
  const author = session.origin?.kind === 'review' ? sessions[session.origin.sessionId] : undefined;
  if (!author || session.running || !lastAnswer(session)) return null;
  const send = () => {
    setDraft(author.id, (draft) => [draft.trimEnd(), reviewReply(session)].filter(Boolean).join('\n\n'));
    show({ screen: 'session', id: author.id });
  };
  return (
    <div className="handoff">
      <span>Revisão de “{author.title}”.</span>
      <button className="button" onClick={send}>
        Levar para o {PROVIDERS[author.provider].name}
      </button>
    </div>
  );
}
