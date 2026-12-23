import type { ProviderId } from '@platform/shared/provider';
import type { ModelOption } from '@platform/shared/session';
import { PARTICIPANTS, sameParticipant, type Participant } from '@tool/shared/comparison';

/** What can be chosen from each AI. Only the ones ready to use have a list, empty when it could not be read. */
export type Models = Partial<Record<ProviderId, ModelOption[]>>;

/** The CLI's own "default" entry stands for a model the scoreboard would not know the name of. */
export const choicesOf = (models: ModelOption[] = []): ModelOption[] => (models.length > 1 ? models.filter(({ id }) => id !== 'default') : models);

function* possibilities(provider: ProviderId, models: ModelOption[]): Generator<Participant> {
  const choices = choicesOf(models);
  if (!choices.length) yield { provider, model: null, modelName: 'Padrão do CLI', effort: null };
  const first = choices.toSorted((a, b) => Number(b.isDefault) - Number(a.isDefault));
  for (const { id, name } of first) yield { provider, model: id, modelName: name, effort: null };
  for (const { id, name, efforts } of first) for (const effort of efforts) yield { provider, model: id, modelName: name, effort };
}

/** Someone who is not there yet: from the AI with the fewest so far, and another model before another effort. */
export function nextParticipant(present: Participant[], models: Models): Participant | null {
  const count = (id: ProviderId) => present.filter(({ provider }) => provider === id).length;
  const providers = (Object.keys(models) as ProviderId[]).sort((a, b) => count(a) - count(b));
  for (const provider of providers) {
    for (const candidate of possibilities(provider, models[provider]!)) if (!present.some((one) => sameParticipant(one, candidate))) return candidate;
  }
  return null;
}

/** Fills up to the smallest comparison there can be. */
export function withEnough(present: Participant[], models: Models): Participant[] {
  const next = present.length < PARTICIPANTS.min ? nextParticipant(present, models) : null;
  return next ? withEnough([...present, next], models) : present;
}

/** The first of another AI is its default. An effort the new model does not have goes back to the default. */
export function changeModel(participant: Participant, model: ModelOption): Participant {
  const { effort } = participant;
  return { ...participant, model: model.id, modelName: model.name, effort: effort && model.efforts.includes(effort) ? effort : null };
}

export const hasTwins = (list: Participant[]): boolean => list.some((one, index) => list.slice(0, index).some((other) => sameParticipant(one, other)));
