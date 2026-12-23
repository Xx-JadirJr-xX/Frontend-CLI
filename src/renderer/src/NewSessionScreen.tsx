import { FolderOpen } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { PROVIDER_IDS, PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@shared/provider';
import { PERMISSIONS, type SessionSettings } from '@shared/session';
import { SettingsFields } from './session/SettingsFields';
import { useModels } from './session/useModels';
import { useApp } from './store';
import { errorText, folderName } from './ui/format';

interface Choices {
  provider: ProviderId;
  cwd: string | null;
  settings: Record<ProviderId, SessionSettings>;
}

const STORAGE_KEY = 'dueto.last-choices';
const initial: SessionSettings = { model: null, effort: null, permission: 'ask' };

function loadChoices(): Choices {
  const fallback: Choices = { provider: 'claude', cwd: null, settings: { claude: initial, codex: initial } };
  try {
    return { ...fallback, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Choices>) };
  } catch {
    return fallback;
  }
}

export function NewSessionScreen({ statuses }: { statuses: Partial<Record<ProviderId, EnvStatus>> }) {
  const createSession = useApp((state) => state.createSession);
  const show = useApp((state) => state.show);
  const [choices, setChoices] = useState(loadChoices);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If the remembered provider cannot run, offer the one that can.
  const ready = (id: ProviderId) => isReady(statuses[id]);
  const provider = statuses[choices.provider] && !ready(choices.provider) ? (PROVIDER_IDS.find(ready) ?? choices.provider) : choices.provider;
  const settings = choices.settings[provider];
  const models = useModels(provider, ready(provider));
  const canStart = ready(provider) && choices.cwd !== null && prompt.trim() !== '' && !busy;

  const update = (changes: Partial<Choices>) => {
    const next = { ...choices, ...changes };
    setChoices(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };

  const start = async () => {
    if (!canStart || !choices.cwd) return;
    setBusy(true);
    setError(null);
    try {
      await createSession({ provider, cwd: choices.cwd, settings, prompt });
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
              onClick={() => void window.dueto.pickFolder().then((cwd) => cwd && update({ cwd }))}
            >
              <FolderOpen size={15} aria-hidden /> {choices.cwd ? folderName(choices.cwd) : 'Escolher pasta'}
            </button>
            <button className="button" data-kind="primary" disabled={!canStart}>
              {busy ? 'Iniciando…' : 'Iniciar'}
            </button>
          </div>
        </div>
        <SettingsFields
          settings={settings}
          models={models}
          onChange={(changes) => update({ settings: { ...choices.settings, [provider]: { ...settings, ...changes } } })}
        />
        <p className="hint">{PERMISSIONS[settings.permission].description}.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
