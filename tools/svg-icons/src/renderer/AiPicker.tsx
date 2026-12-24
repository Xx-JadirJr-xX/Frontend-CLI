import { useEffect } from 'react';
import { useModels } from '@platform/renderer/agents/useModels';
import { useSettings } from '@platform/renderer/settings/useSettings';
import { isReady, PROVIDER_IDS, PROVIDERS, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import type { Ai } from '@tool/shared/drawing';
import { create } from 'zustand';
import { useDraft } from './draft';
import { go } from './store';

const EFFORTS: Record<string, string> = { low: 'Esforço leve', medium: 'Esforço médio', high: 'Esforço alto', xhigh: 'Esforço muito alto', max: 'Esforço máximo', ultra: 'Esforço ultra' };

/** Filled by the screen that looks for the CLIs. */
export const useStatuses = create<{ statuses: Partial<Record<ProviderId, EnvStatus>>; checking: boolean }>()(() => ({ statuses: {}, checking: true }));

/** The AI that will be asked, or null while none is ready. */
export function useAi(): Ai | null {
  const { statuses } = useStatuses();
  const { provider, models } = useDraft();
  const { defaults } = useSettings();
  const ready = PROVIDER_IDS.filter((id) => isReady(statuses[id]));
  const chosen = provider && ready.includes(provider) ? provider : ready[0];
  if (!chosen) return null;
  const { model, effort } = models[chosen] ?? defaults[chosen];
  return { provider: chosen, model, effort };
}

export function AiPicker({ disabled }: { disabled?: boolean }) {
  const { statuses, checking } = useStatuses();
  const ai = useAi();
  const models = useModels(ai?.provider ?? 'codex', ai !== null);
  const model = models.find(({ id }) => id === ai?.model) ?? models.find(({ isDefault }) => isDefault);
  const choose = (changes: Partial<Omit<Ai, 'provider'>>) => {
    if (!ai) return;
    useDraft.setState(({ models: known }) => ({ models: { ...known, [ai.provider]: { model: ai.model, effort: ai.effort, ...changes } } }));
  };
  // A level the model does not have would be refused by the CLI.
  const invalid = Boolean(ai?.effort && model && !model.efforts.includes(ai.effort));
  useEffect(() => {
    if (invalid) choose({ effort: null });
  });
  if (!ai) {
    if (checking) return <p className="hint">Procurando as IAs instaladas…</p>;
    return (
      <p className="hint">
        Nenhuma IA está pronta. Importar, editar e exportar funcionam sem ela.{' '}
        <button type="button" className="link" onClick={() => go({ name: 'environment' })}>
          Ver o que falta
        </button>
      </p>
    );
  }
  return (
    <div className="settings ai-picker">
      <label>
        <span className="visually-hidden">IA</span>
        <select value={ai.provider} disabled={disabled} onChange={(event) => useDraft.setState({ provider: event.target.value as ProviderId })}>
          {PROVIDER_IDS.map((id) => (
            <option key={id} value={id} disabled={!isReady(statuses[id])}>
              {PROVIDERS[id].name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="visually-hidden">Modelo</span>
        <select value={ai.model ?? ''} disabled={disabled} onChange={(event) => choose({ model: event.target.value || null })}>
          <option value="">Modelo padrão</option>
          {ai.model && !models.some(({ id }) => id === ai.model) && <option value={ai.model}>{ai.model}</option>}
          {models
            .filter(({ id }) => id !== 'default')
            .map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
        </select>
      </label>
      {Boolean(model?.efforts.length) && (
        <label>
          <span className="visually-hidden">Esforço</span>
          <select value={ai.effort ?? ''} disabled={disabled} onChange={(event) => choose({ effort: event.target.value || null })}>
            <option value="">Esforço padrão</option>
            {model!.efforts.map((effort) => (
              <option key={effort} value={effort}>
                {EFFORTS[effort] ?? effort}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
