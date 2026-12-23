import { useEffect } from 'react';
import { useModels } from '@platform/renderer/agents/useModels';
import type { EnvironmentState } from '@platform/renderer/agents/useEnvironment';
import { useSettings } from '@platform/renderer/settings/useSettings';
import { isReady, PROVIDER_IDS, PROVIDERS, type ProviderId } from '@platform/shared/provider';
import { chooseAi, hasSavedAi, show, useTool } from './state';

const EFFORTS: Record<string, string> = { low: 'Leve', medium: 'Médio', high: 'Alto', xhigh: 'Muito alto', max: 'Máximo', ultra: 'Ultra' };

/** Which AI answers. It always only reads, so there is no permission to choose. */
export function AiPicker({ environment: { statuses, checking } }: { environment: EnvironmentState }) {
  const ai = useTool((state) => state.ai);
  const { defaults } = useSettings();
  const models = useModels(ai.provider, isReady(statuses[ai.provider]));
  const choices = models.filter(({ id }) => id !== 'default');
  const model = models.find(({ id }) => id === ai.model) ?? models.find(({ isDefault }) => isDefault);
  const choose = (provider: ProviderId) => chooseAi({ provider, model: defaults[provider].model, effort: defaults[provider].effort });

  // The first time, the one that works.
  useEffect(() => {
    const ready = PROVIDER_IDS.filter((id) => isReady(statuses[id]));
    if (!checking && !hasSavedAi() && ready[0] && !ready.includes(ai.provider)) choose(ready[0]);
  });

  return (
    <div className="settings ai-picker">
      <label>
        <span>IA</span>
        <select value={ai.provider} onChange={(event) => choose(event.target.value as ProviderId)}>
          {PROVIDER_IDS.map((id) => (
            <option key={id} value={id}>
              {PROVIDERS[id].name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Modelo</span>
        <select value={ai.model ?? ''} onChange={(event) => chooseAi({ ...ai, model: event.target.value || null, effort: null })}>
          <option value="">Padrão do CLI</option>
          {ai.model && !choices.some(({ id }) => id === ai.model) && <option value={ai.model}>{ai.model}</option>}
          {choices.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {(model?.efforts.length ?? 0) > 0 && (
        <label>
          <span>Esforço</span>
          <select value={ai.effort ?? ''} onChange={(event) => chooseAi({ ...ai, effort: event.target.value || null })}>
            <option value="">Padrão</option>
            {model!.efforts.map((effort) => (
              <option key={effort} value={effort}>
                {EFFORTS[effort] ?? effort}
              </option>
            ))}
          </select>
        </label>
      )}
      {!checking && !isReady(statuses[ai.provider]) && (
        <button className="link" onClick={() => show('environment')}>
          O {PROVIDERS[ai.provider].name} não está pronto. Ver o que falta
        </button>
      )}
    </div>
  );
}
