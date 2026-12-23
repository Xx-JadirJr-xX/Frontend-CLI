import { z } from 'zod';
import { provider } from '@platform/main/validation';
import { FORMAT_IDS } from '@tool/shared/export';
import { KIND_IDS, PRIORITY_IDS, REVIEW_IDS } from '@tool/shared/scenario';

export const id = z.number().int().positive();
export const ids = z.array(id).max(5000);
export const path = z.string().min(1).max(4096);
export const query = z.string().max(500);
export const line = z.number().int().positive().nullable();
export const title = z.string().trim().min(1, 'Dê um nome ao conjunto.').max(200);
export const command = z.string().max(2000).regex(/^[^\r\n\0]*$/, 'O comando tem de caber em uma linha.');
export const format = z.enum(FORMAT_IDS);
export const review = z.enum(REVIEW_IDS);
export const places = z.number().int().min(-5000).max(5000);
export const content = z.string().max(1_000_000);
export const flag = z.boolean();
export const wish = z.string().max(4000);

const files = z.array(path).min(1, 'Escolha pelo menos um arquivo.').max(100, 'Escolha no máximo 100 arquivos.');
export const MAX_DESCRIPTION = 100_000;

export const target = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('files'), files }),
  z.object({ kind: z.literal('changes'), files }),
  z.object({ kind: z.literal('description'), text: z.string().max(MAX_DESCRIPTION, 'A descrição é longa demais.').refine((text) => text.trim() !== '', 'Descreva a funcionalidade.'), source: z.string().max(500).nullable() }),
]);

const option = z.string().min(1).max(200).nullable();
export const ai = z.object({ provider, model: option, effort: option });
export const options = z.object({ kinds: z.array(z.enum(KIND_IDS)), amount: z.number().int().min(1).max(40), request: wish });

const sentences = z.array(z.string().max(4000)).max(100);
export const scenario = z.object({
  title: z.string().trim().min(1, 'O cenário precisa de um título.').max(300, 'O título é longo demais.'),
  kind: z.enum(KIND_IDS),
  priority: z.enum(PRIORITY_IDS),
  setup: sentences,
  steps: sentences,
  expected: z.string().max(8000),
  references: z.array(z.object({ file: z.string().max(1000).nullable(), line, quote: z.string().max(4000) })).max(50),
});

/** Zod explains itself to programmers. The user only needs the reason. */
export function valid<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  throw new Error(issue?.message ?? 'Dados inválidos.');
}
