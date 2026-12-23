import { PROVIDERS, type ProviderId } from '@platform/shared/provider';
import { effortName, type Participant } from '@tool/shared/comparison';
import { changeModel, choicesOf, nextParticipant, type Models } from './participants';

interface Props {
  participant: Participant;
  models: Models;
  /** Goes at the end of each label, so each field has a name of its own. */
  of: string;
  onChange: (participant: Participant) => void;
}

/** An AI, one of its models and an effort. */
export function ParticipantFields({ participant, models, of, onChange }: Props) {
  const { provider, model, modelName, effort } = participant;
  const choices = choicesOf(models[provider]);
  const chosen = choices.find(({ id }) => id === model);
  const available = Object.keys(models) as ProviderId[];
  const changeProvider = (id: ProviderId) => {
    const first = nextParticipant([], { [id]: models[id] ?? [] });
    if (first) onChange(first);
  };
  return (
    <>
      <select aria-label={`IA ${of}`} value={provider} data-provider={provider} onChange={(event) => changeProvider(event.target.value as ProviderId)}>
        {/* What was chosen before stays on the list even when it cannot be used now. */}
        {[...new Set([...available, provider])].map((id) => (
          <option key={id} value={id}>
            {PROVIDERS[id].name}
          </option>
        ))}
      </select>
      <select aria-label={`Modelo ${of}`} value={model ?? ''} onChange={(event) => onChange(changeModel(participant, choices.find(({ id }) => id === event.target.value)!))}>
        {!chosen && (
          <option value={model ?? ''} disabled={choices.length > 0}>
            {modelName}
          </option>
        )}
        {choices.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <select aria-label={`Esforço ${of}`} value={effort ?? ''} disabled={!chosen?.efforts.length} onChange={(event) => onChange({ ...participant, effort: event.target.value || null })}>
        <option value="">Esforço padrão</option>
        {effort && !chosen?.efforts.includes(effort) && <option value={effort}>{effortName(effort)}</option>}
        {chosen?.efforts.map((name) => (
          <option key={name} value={name}>
            {effortName(name)}
          </option>
        ))}
      </select>
    </>
  );
}
