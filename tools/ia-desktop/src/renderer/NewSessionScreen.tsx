import { useSettings } from '@platform/renderer/settings/useSettings';
import { tell } from '@platform/renderer/notices';
import { FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PROVIDER_IDS, PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import { PERMISSIONS, sessionStatus, type SessionSettings } from '@platform/shared/session';
import { loadChoices, saveChoices, type Choices } from './choices';
import { NEW_DRAFT } from './session/drafts';
import { PromptField } from './session/PromptField';
import { SettingsFields } from '@platform/renderer/agents/SettingsFields';
import { useModels } from '@platform/renderer/agents/useModels';
import { useApp } from './store';
import { Suggestions } from './welcome/Suggestions';
import { errorText, folderName, samePath } from '@platform/renderer/ui/format';

export function NewSessionScreen({ statuses }: { statuses: Partial<Record<ProviderId, EnvStatus>> }) {
  const createSession = useApp((state) => state.createSession);
  const show = useApp((state) => state.show);
  const sessions = useApp((state) => state.sessions);
  /** null while the folder is being checked. */
  const [canIsolate, setCanIsolate] = useState<boolean | null>(null);
  const [choices, setChoices] = useState(loadChoices);
  const prompt = useApp((state) => state.drafts[NEW_DRAFT] ?? '');
  const attaching = useApp((state) => Boolean(state.attaching[NEW_DRAFT]));
  const attached = useApp((state) => (state.attachments[NEW_DRAFT]?.length ?? 0) > 0);
  const busy = useApp((state) => state.starting);
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const [error, setError] = useState<string | null>(null);

  // If the remembered provider cannot run, offer the one that can.
  const ready = (id: ProviderId) => isReady(statuses[id]);
  const provider = statuses[choices.provider] && !ready(choices.provider) ? (PROVIDER_IDS.find(ready) ?? choices.provider) : choices.provider;
  const defaults = useSettings((state) => state.defaults[provider]);
  /** What was changed for this conversation only. */
  const [changes, setChanges] = useState<Partial<Record<ProviderId, Partial<SessionSettings>>>>({});
  const settings = { ...defaults, ...changes[provider] };
  const models = useModels(provider, ready(provider));
  // Starting before the check is over could ignore the user's wish for a separate copy.
  const checkingFolder = choices.isolate && canIsolate === null;
  const canStart = !checkingFolder && !attaching && ready(provider) && choices.cwd !== null && (prompt.trim() !== '' || attached) && !busy;

  const { cwd } = choices;
  useEffect(() => {
    let current = true;
    setCanIsolate(null);
    if (cwd) void window.app.canIsolate(cwd).then((value) => current && setCanIsolate(value));
    return () => {
      current = false;
    };
  }, [cwd]);
  const isolate = canIsolate === true && choices.isolate;
  const busyHere = Object.values(sessions).find(
    (session) => cwd !== null && samePath(session.cwd, cwd) && ['running', 'waiting'].includes(sessionStatus(session)),
  );

  const update = (changes: Partial<Choices>) => {
    const next = { ...choices, ...changes };
    setChoices(next);
    saveChoices(next);
  };

  const field = useRef<HTMLTextAreaElement>(null);
  const suggest = (text: string, inPlace: boolean) => {
    if (inPlace && choices.isolate) update({ isolate: false });
    useApp.getState().setDraft(NEW_DRAFT, text);
    field.current?.focus();
  };
  const start = async () => {
    if (!canStart || !choices.cwd) return;
    setError(null);
    const { takeDraft, returnDraft } = useApp.getState();
    // Taken now: the user may come back and write the next one while this one starts.
    const taken = takeDraft(NEW_DRAFT);
    useApp.setState({ starting: true });
    try {
      const started = await createSession({ provider, cwd: choices.cwd, settings, prompt: taken.text, attachments: taken.attachments.map(({ id }) => id), isolate, origin: null });
      // Back when the user did not trust the folder, to try again.
      if (!started) returnDraft(NEW_DRAFT, taken);
    } catch (reason) {
      returnDraft(NEW_DRAFT, taken);
      if (here.current) setError(errorText(reason));
      else tell(errorText(reason), 'error');
    } finally {
      useApp.setState({ starting: false });
    }
  };

  return (
    <main className="new-session">
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void start();
        }}
      >
        <h1>O que vamos fazer?</h1>
        <fieldset className="provider-choice">
          <legend className="visually-hidden">IA</legend>
          <div className="segments">
            {PROVIDER_IDS.map((id) => (
              <label key={id} data-provider={id}>
                <input type="radio" name="provider" checked={provider === id} disabled={!ready(id)} onChange={() => update({ provider: id })} />
                {PROVIDERS[id].name}
              </label>
            ))}
          </div>
          {PROVIDER_IDS.some((id) => statuses[id] && !ready(id)) && (
            <button type="button" className="link" onClick={() => show({ screen: 'environment' })}>
              Ver pendências
            </button>
          )}
        </fieldset>
        <PromptField draft={NEW_DRAFT} cwd={choices.cwd} provider={provider} committedOnly={isolate} label="Tarefa" placeholder="Descreva a tarefa" rows={5} field={field} onSubmit={() => void start()}>
          <button
            type="button"
            className="button"
            title={choices.cwd ?? undefined}
            onClick={() => void window.app.pickFolder().then((folder) => folder && update({ cwd: folder }))}
          >
            <FolderOpen size={15} aria-hidden /> {choices.cwd ? folderName(choices.cwd) : 'Escolher pasta'}
          </button>
          <button className="button" data-kind="primary" disabled={!canStart}>
            {busy ? 'Iniciando…' : 'Iniciar'}
          </button>
        </PromptField>
        <div className="session-choices">
          <SettingsFields
            settings={settings}
            models={models}
            onChange={(change) => setChanges({ ...changes, [provider]: { ...changes[provider], ...change } })}
          />
          <p className="hint">{PERMISSIONS[settings.permission].description}.</p>
          {canIsolate && (
            <label className="isolate">
              <input type="checkbox" checked={choices.isolate} onChange={(event) => update({ isolate: event.target.checked })} />
              <span>
                Trabalhar em uma cópia
                <small>Usa um worktree e uma branch próprios, a partir do último commit. Alterações sem commit não vão junto.</small>
              </span>
            </label>
          )}
          {busyHere && !isolate && (
            <p className="notice">
              “{busyHere.title}” está trabalhando nesta pasta. As duas conversas podem alterar os mesmos arquivos.
            </p>
          )}
        </div>
        {!prompt && !busy && <Suggestions onChoose={suggest} />}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
