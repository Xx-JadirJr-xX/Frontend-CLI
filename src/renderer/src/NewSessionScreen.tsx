import { FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PROVIDER_IDS, PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@shared/provider';
import { PERMISSIONS, sessionStatus, type SessionSettings } from '@shared/session';
import { loadChoices, saveChoices, type Choices } from './choices';
import { SettingsFields } from './session/SettingsFields';
import { useModels } from './session/useModels';
import { useApp } from './store';
import { Suggestions } from './welcome/Suggestions';
import { errorText, folderName, samePath } from './ui/format';

export function NewSessionScreen({ statuses }: { statuses: Partial<Record<ProviderId, EnvStatus>> }) {
  const createSession = useApp((state) => state.createSession);
  const show = useApp((state) => state.show);
  const sessions = useApp((state) => state.sessions);
  /** null while the folder is being checked. */
  const [canIsolate, setCanIsolate] = useState<boolean | null>(null);
  const [choices, setChoices] = useState(loadChoices);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If the remembered provider cannot run, offer the one that can.
  const ready = (id: ProviderId) => isReady(statuses[id]);
  const provider = statuses[choices.provider] && !ready(choices.provider) ? (PROVIDER_IDS.find(ready) ?? choices.provider) : choices.provider;
  const defaults = useApp((state) => state.settings.defaults[provider]);
  /** What was changed for this conversation only. */
  const [changes, setChanges] = useState<Partial<Record<ProviderId, Partial<SessionSettings>>>>({});
  const settings = { ...defaults, ...changes[provider] };
  const models = useModels(provider, ready(provider));
  // Starting before the check is over could ignore the user's wish for a separate copy.
  const checkingFolder = choices.isolate && canIsolate === null;
  const canStart = !checkingFolder && ready(provider) && choices.cwd !== null && prompt.trim() !== '' && !busy;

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
    setPrompt(text);
    field.current?.focus();
  };
  const start = async () => {
    if (!canStart || !choices.cwd) return;
    setBusy(true);
    setError(null);
    try {
      await createSession({ provider, cwd: choices.cwd, settings, prompt, isolate, origin: null });
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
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
          {PROVIDER_IDS.map((id) => (
            <label key={id} data-provider={id}>
              <input type="radio" name="provider" checked={provider === id} disabled={!ready(id)} onChange={() => update({ provider: id })} />
              {PROVIDERS[id].name}
            </label>
          ))}
          {PROVIDER_IDS.some((id) => statuses[id] && !ready(id)) && (
            <button type="button" className="link" onClick={() => show({ screen: 'environment' })}>
              Ver pendências
            </button>
          )}
        </fieldset>
        <div className="composer-box">
          <textarea
            autoFocus
            rows={5}
            ref={field}
            aria-label="Tarefa"
            placeholder="Descreva a tarefa"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void start();
              }
            }}
          />
          <div className="composer-row">
            <button
              type="button"
              className="button"
              title={choices.cwd ?? undefined}
              onClick={() => void window.app.pickFolder().then((cwd) => cwd && update({ cwd }))}
            >
              <FolderOpen size={15} aria-hidden /> {choices.cwd ? folderName(choices.cwd) : 'Escolher pasta'}
            </button>
            <button className="button" data-kind="primary" disabled={!canStart}>
              {busy ? 'Iniciando…' : 'Iniciar'}
            </button>
          </div>
        </div>
        {!prompt && <Suggestions onChoose={suggest} />}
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
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
