import { ArrowUp, Square } from 'lucide-react';
import { useState } from 'react';
import type { SessionSnapshot } from '@shared/session';
import { useApp } from '../store';
import { errorText } from '../ui/format';
import { SettingsFields } from './SettingsFields';
import { useModels } from './useModels';

export function Composer({ session }: { session: SessionSnapshot }) {
  const text = useApp((state) => state.drafts[session.id] ?? '');
  const setDraft = useApp((state) => state.setDraft);
  const [error, setError] = useState<string | null>(null);
  const models = useModels(session.provider);
  const { id, running } = session;
  // Without an id there is nothing the CLI could resume.
  const lost = session.closed && !session.nativeId;

  const attempt = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
      return true;
    } catch (reason) {
      setError(errorText(reason));
      return false;
    }
  };
  const send = async () => {
    const message = text.trim();
    if (!message || lost) return;
    setDraft(id, '');
    // A message that was not delivered goes back to where the user can retry it.
    if (!(await attempt(() => window.dueto.sendMessage(id, message)))) setDraft(id, (current) => current || message);
  };
  const stop = () => void attempt(() => window.dueto.interruptSession(id));

  return (
    <div className="composer">
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="composer-box">
        <textarea
          autoFocus
          rows={2}
          aria-label="Mensagem"
          placeholder={lost ? 'Conversa encerrada' : running ? 'Acrescente uma instrução' : 'Continue a conversa'}
          disabled={lost}
          value={text}
          onChange={(event) => setDraft(id, event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
            if (event.key === 'Escape' && running) stop();
          }}
        />
        <div className="composer-row">
          <SettingsFields
            settings={session.settings}
            models={models}
            disabled={lost}
            onChange={(changes) => void attempt(() => window.dueto.updateSettings(id, changes))}
          />
          <div className="composer-actions">
            {running && (
              <button className="button" onClick={stop}>
                <Square size={12} aria-hidden /> Parar
              </button>
            )}
            <button className="button" data-kind="primary" aria-label="Enviar" disabled={lost || !text.trim()} onClick={() => void send()}>
              <ArrowUp size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
