import { ArrowUp, Square } from 'lucide-react';
import { useState } from 'react';
import type { SessionSnapshot } from '@platform/shared/session';
import { useApp } from '../store';
import { errorText } from '@platform/renderer/ui/format';
import { PromptField } from './PromptField';
import { SettingsFields } from '@platform/renderer/agents/SettingsFields';
import { useModels } from '@platform/renderer/agents/useModels';

export function Composer({ session, focused }: { session: SessionSnapshot; focused: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const models = useModels(session.provider);
  const { id, running } = session;
  /** Nothing to send, or something still on its way in. */
  const empty = useApp((state) => Boolean(state.attaching[id]) || (!state.drafts[id]?.trim() && !state.attachments[id]?.length));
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
    if (empty || lost) return;
    const { takeDraft, returnDraft } = useApp.getState();
    const taken = takeDraft(id);
    if (await attempt(() => window.app.sendMessage(id, taken.text, taken.attachments.map((item) => item.id)))) return;
    // A message that was not delivered goes back to where the user can retry it.
    returnDraft(id, taken);
  };
  const stop = () => void attempt(() => window.app.interruptSession(id));

  return (
    <div className="composer">
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <PromptField
        draft={id}
        cwd={session.cwd}
        provider={session.provider}
        label="Mensagem"
        placeholder={lost ? 'Conversa encerrada' : running ? 'Acrescente uma instrução' : 'Continue a conversa'}
        rows={2}
        disabled={lost}
        autoFocus={focused}
        onSubmit={() => void send()}
        onEscape={() => running && stop()}
      >
        <SettingsFields
          settings={session.settings}
          models={models}
          disabled={lost}
          onChange={(changes) => void attempt(() => window.app.updateSession(id, changes))}
        />
        <div className="composer-actions">
          {running && (
            <button className="button" onClick={stop}>
              <Square size={12} aria-hidden /> Parar
            </button>
          )}
          <button className="button" data-kind="primary" aria-label="Enviar" disabled={lost || empty} onClick={() => void send()}>
            <ArrowUp size={16} />
          </button>
        </div>
      </PromptField>
    </div>
  );
}
