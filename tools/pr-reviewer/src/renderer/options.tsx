import { useEnvironment } from '@platform/renderer/agents/useEnvironment';
import { useModels } from '@platform/renderer/agents/useModels';
import { attempt } from '@platform/renderer/notices';
import { isReady, PROVIDER_IDS, PROVIDERS, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { LIMITS, type AiChoice, type Options } from '@tool/shared/ipc';

const KEY = 'pr-reviewer.options';
type Saved = Omit<Options, 'ais'> & { ais: Record<ProviderId, { use: boolean; model: string | null; effort: string | null }> };
const DEFAULTS: Saved = { ais: { claude: { use: true, model: null, effort: null }, codex: { use: true, model: null, effort: null } }, deep: false, run: true, scenarios: 12, answerLimit: 20, commandLimit: 20 };

function saved(): Saved {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<Saved>;
    return { ...DEFAULTS, ...value, ais: { ...DEFAULTS.ais, ...value.ais } };
  } catch {
    // Never chosen.
    return DEFAULTS;
  }
}

interface State {
  options: Saved;
  statuses: Partial<Record<ProviderId, EnvStatus>>;
  checking: boolean;
}
const useOptions = create<State>()(() => ({ options: saved(), statuses: {}, checking: true }));

function change(next: Partial<Saved>): void {
  const options = { ...useOptions.getState().options, ...next };
  localStorage.setItem(KEY, JSON.stringify(options));
  useOptions.setState({ options });
}

const readyAis = ({ options, statuses }: State): AiChoice[] => PROVIDER_IDS.filter((id) => options.ais[id].use && isReady(statuses[id])).map((provider) => ({ provider, model: options.ais[provider].model, effort: options.ais[provider].effort }));
/** What the user chose, without the AIs that are not ready now. */
export const chosenOptions = (): Options => ({ ...useOptions.getState().options, ais: readyAis(useOptions.getState()) });
export const useCanStart = () => useOptions((state) => readyAis(state).length > 0);
export const useRuns = () => useOptions(({ options }) => options.run);

/** Looks for the AIs once, for every place that needs them. */
export function useAiStatuses(): void {
  const { statuses, checking } = useEnvironment();
  useEffect(() => useOptions.setState({ statuses, checking }), [statuses, checking]);
}

const EFFORTS: Record<string, string> = { low: 'Esforço leve', medium: 'Esforço médio', high: 'Esforço alto', xhigh: 'Esforço muito alto', max: 'Esforço máximo', ultra: 'Esforço ultra' };

function AiRow({ id }: { id: ProviderId }) {
  const { options, statuses, checking } = useOptions();
  const ready = isReady(statuses[id]);
  const { use, model, effort } = options.ais[id];
  const models = useModels(id, ready);
  const known = models.find((candidate) => candidate.id === model) ?? models.find(({ isDefault }) => isDefault);
  const set = (next: Partial<Saved['ais'][ProviderId]>) => change({ ais: { ...options.ais, [id]: { ...options.ais[id], ...next } } });
  const { name } = PROVIDERS[id];
  return (
    <div className="ai-row">
      <label className="check">
        <input type="checkbox" checked={use && ready} disabled={!ready} onChange={(event) => set({ use: event.target.checked })} /> {name}
      </label>
      {ready ? (
        <span className="settings">
          <select aria-label={`Modelo do ${name}`} value={model ?? ''} disabled={!use} onChange={(event) => set({ model: event.target.value || null, effort: null })}>
            <option value="">Modelo padrão</option>
            {model && !models.some((candidate) => candidate.id === model) && <option value={model}>{model}</option>}
            {models
              .filter((candidate) => candidate.id !== 'default')
              .map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </option>
              ))}
          </select>
          {!!known?.efforts.length && (
            <select aria-label={`Esforço do ${name}`} value={effort ?? ''} disabled={!use} onChange={(event) => set({ effort: event.target.value || null })}>
              <option value="">Esforço padrão</option>
              {known.efforts.map((value) => (
                <option key={value} value={value}>
                  {EFFORTS[value] ?? value}
                </option>
              ))}
            </select>
          )}
        </span>
      ) : (
        <span className="muted">{checking ? 'Verificando' : 'Não está pronto. Entre na conta pelo terminal e reabra a ferramenta.'}</span>
      )}
    </div>
  );
}

function NumberField({ name, label }: { name: keyof typeof LIMITS; label: string }) {
  const value = useOptions(({ options }) => options[name]);
  const [least, most] = LIMITS[name];
  const [text, setText] = useState(String(value));
  return (
    <label className="number">
      {label}
      <input
        className="field"
        type="number"
        min={least}
        max={most}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          const next = Math.round(Number(event.target.value));
          if (next >= least && next <= most) change({ [name]: next });
        }}
        // What was left out of the limits goes back to what is in use.
        onBlur={() => setText(String(useOptions.getState().options[name]))}
      />
    </label>
  );
}

/** The commands that were approved, which only serve as a suggestion the next time. */
function SavedCommands() {
  const [repos, setRepos] = useState<string[]>([]);
  const load = () => attempt(window.app.savedCommands().then(setRepos));
  useEffect(load, []);
  if (!repos.length) return null;
  return (
    <div className="saved">
      <h3>Comandos guardados</h3>
      <ul>
        {repos.map((repo) => (
          <li key={repo}>
            <span>{repo}</span>
            <button type="button" className="link" aria-label={`Esquecer os comandos de ${repo}`} onClick={() => attempt(window.app.forgetCommands(repo).then(load))}>
              Esquecer
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function OptionsForm() {
  const options = useOptions((state) => state.options);
  return (
    <>
      <fieldset>
        <legend>Quem revisa</legend>
        {PROVIDER_IDS.map((id) => (
          <AiRow key={id} id={id} />
        ))}
        <p className="muted">Com as duas, elas dividem o trabalho e uma confere o que a outra achou.</p>
        <label className="check">
          <input type="checkbox" checked={options.deep} onChange={(event) => change({ deep: event.target.checked })} />
          <span>
            Revisão profunda
            <small>Cada IA olha o código por todos os ângulos. Gasta mais do seu plano.</small>
          </span>
        </label>
      </fieldset>
      <fieldset>
        <legend>Aplicativo</legend>
        <label className="check">
          <input type="checkbox" checked={options.run} onChange={(event) => change({ run: event.target.checked })} />
          <span>
            Compilar e testar na tela
            <small>Você aprova os comandos antes. Sem isto, a revisão fica só no código e o resultado nunca é “Aprovar”.</small>
          </span>
        </label>
        <div className="numbers">
          <NumberField name="scenarios" label="Máximo de cenários" />
          <NumberField name="answerLimit" label="Minutos por resposta da IA" />
          <NumberField name="commandLimit" label="Minutos por comando" />
        </div>
        <SavedCommands />
      </fieldset>
    </>
  );
}
