import { useEnvironment } from '@platform/renderer/agents/useEnvironment';
import { useModels } from '@platform/renderer/agents/useModels';
import { isReady, PROVIDER_IDS, PROVIDERS, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import { create } from 'zustand';
import { useEffect } from 'react';
import type { AiChoice } from '@tool/shared/ipc';

const KEY = 'designer-review.ai';

function saved(): AiChoice {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<AiChoice>;
    if (value.provider && PROVIDER_IDS.includes(value.provider)) return { provider: value.provider, model: value.model ?? null, effort: value.effort ?? null };
  } catch {
    // Never chosen.
  }
  return { provider: 'claude', model: null, effort: null };
}

interface Ai {
  choice: AiChoice;
  statuses: Partial<Record<ProviderId, EnvStatus>>;
}
export const useAi = create<Ai>()(() => ({ choice: saved(), statuses: {} }));

function choose(choice: AiChoice): void {
  localStorage.setItem(KEY, JSON.stringify(choice));
  useAi.setState({ choice });
}

const EFFORTS: Record<string, string> = { low: 'Esforço leve', medium: 'Esforço médio', high: 'Esforço alto', xhigh: 'Esforço muito alto', max: 'Esforço máximo', ultra: 'Esforço ultra' };

/** Looks for the AIs once, for every place that offers them. */
export function useAiStatuses(): void {
  const { statuses, checking } = useEnvironment();
  useEffect(() => {
    if (checking) return;
    useAi.setState({ statuses });
    const { choice } = useAi.getState();
    const ready = PROVIDER_IDS.filter((id) => isReady(statuses[id]));
    // Only for now, so the choice is still there when that AI comes back.
    if (ready[0] && !ready.includes(choice.provider)) useAi.setState({ choice: { provider: ready[0], model: null, effort: null } });
  }, [statuses, checking]);
}

export const useAiReady = () => useAi(({ choice, statuses }) => isReady(statuses[choice.provider]));

export function AiPicker() {
  const { choice, statuses } = useAi();
  const ready = PROVIDER_IDS.filter((id) => isReady(statuses[id]));
  const models = useModels(choice.provider, ready.includes(choice.provider));
  const model = models.find(({ id }) => id === choice.model) ?? models.find(({ isDefault }) => isDefault);
  if (!ready.length) return <span className="hint">Nenhuma IA pronta. Entre no Claude Code ou no Codex pelo terminal e reabra a ferramenta.</span>;
  return (
    <span className="settings ai-picker">
      <select aria-label="IA" value={choice.provider} onChange={(event) => choose({ provider: event.target.value as ProviderId, model: null, effort: null })}>
        {ready.map((id) => (
          <option key={id} value={id}>
            {PROVIDERS[id].name}
          </option>
        ))}
      </select>
      <select aria-label="Modelo" value={choice.model ?? ''} onChange={(event) => choose({ ...choice, model: event.target.value || null, effort: null })}>
        <option value="">Modelo padrão</option>
        {choice.model && !models.some(({ id }) => id === choice.model) && <option value={choice.model}>{choice.model}</option>}
        {models
          .filter(({ id }) => id !== 'default')
          .map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
      </select>
      {!!model?.efforts.length && (
        <select aria-label="Esforço" value={choice.effort ?? ''} onChange={(event) => choose({ ...choice, effort: event.target.value || null })}>
          <option value="">Esforço padrão</option>
          {model.efforts.map((effort) => (
            <option key={effort} value={effort}>
              {EFFORTS[effort] ?? effort}
            </option>
          ))}
        </select>
      )}
    </span>
  );
}
