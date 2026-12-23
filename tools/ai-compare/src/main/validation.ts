import { z } from 'zod';
import { MAX_INPUT } from '@platform/main/attachments';
import * as common from '@platform/main/validation';
import { MAX_ATTACHMENTS } from '@platform/shared/session';
import { KIND_IDS, MAX_CRITERIA, MAX_PROMPT, PARTICIPANTS, sameParticipant, type Kind } from '@tool/shared/comparison';

export const { id, path } = common;
export const name = z.string().min(1).max(300);
export const searchText = z.string().trim().min(1).max(500);
export const kind = z.enum(KIND_IDS as [Kind, ...Kind[]]);
export const imageData = z.instanceof(Uint8Array).refine(({ length }) => length <= MAX_INPUT, 'A imagem é grande demais.');

const participant = z.object({ provider: common.provider, model: common.settings.shape.model, modelName: z.string().trim().min(1).max(200), effort: common.settings.shape.effort });
const criterion = z.string().trim().min(1).max(200);
const attachments = z.array(id).max(MAX_ATTACHMENTS);

export const comparison = z
  .object({ prompt: z.string().max(MAX_PROMPT, 'O pedido é longo demais.'), kind, attachments, participants: z.array(participant).min(PARTICIPANTS.min).max(PARTICIPANTS.max, `São no máximo ${PARTICIPANTS.max} participantes.`) })
  .refine(({ prompt }) => prompt.trim(), 'Escreva o pedido.')
  .refine(({ participants }) => participants.every((one, index) => !participants.slice(0, index).some((other) => sameParticipant(one, other))), 'Há dois participantes iguais.');

/** Half done is fine: it is only what the user has written so far. */
export const draft = z.object({
  prompt: z.string().max(MAX_PROMPT * 2),
  kind,
  attachments,
  participants: z.array(participant).max(PARTICIPANTS.max),
  criteria: z.array(z.string().max(200)).max(MAX_CRITERIA),
});

export const verdict = z.object({ winner: id.nullable(), note: z.string().max(20_000) });
export const judge = participant.extend({ criteria: z.array(criterion).min(1).max(MAX_CRITERIA) });
