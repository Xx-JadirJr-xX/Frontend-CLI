import { z } from 'zod';
import { parsePull } from '@platform/shared/pull';
import { LIMITS, type NewSource, type Options } from '@tool/shared/ipc';
import type { Commands, Review } from '@tool/shared/review';

/** The page renders text written by others, so everything it sends is checked. The same goes for what is read back from the disk. */
export const id = z.string().regex(/^[\w-]{1,60}$/);
/** A picture or a log, and never a path. */
export const fileName = z.string().regex(/^[\w-][\w.-]{0,80}\.(png|log)$/);
const branch = z.string().trim().min(1).max(250);
export const repository = z.string().trim().refine((text) => parsePull(`${text}#1`) !== null, 'Escreva o repositório como dono/nome.');

const command = z.string().max(4000).refine((text) => !/[\r\n\0]/.test(text), 'Cada comando fica em uma linha só.');
export const commands: z.ZodType<Commands> = z.object({ folder: z.string().max(500), install: command, build: command, test: command, run: command, notes: z.string().max(4000) });

const between = ([least, most]: readonly [number, number]) => z.number().int().min(least).max(most);
const ai = z.object({ provider: z.enum(['claude', 'codex']), model: z.string().min(1).max(200).nullable(), effort: z.string().min(1).max(200).nullable() });
export const options: z.ZodType<Options> = z.object({
  ais: z.array(ai).min(1, 'Nenhuma IA pronta.').max(2).refine((all) => new Set(all.map(({ provider }) => provider)).size === all.length, 'Escolha duas IAs diferentes.'),
  deep: z.boolean(),
  run: z.boolean(),
  scenarios: between(LIMITS.scenarios),
  answerLimit: between(LIMITS.answerLimit),
  commandLimit: between(LIMITS.commandLimit),
});
export const source: z.ZodType<NewSource> = z.union([
  z.strictObject({ address: z.string().max(500).refine((text) => parsePull(text) !== null, 'Use o endereço da PR no GitHub, ou dono/repositório#número.') }),
  z.strictObject({ choice: id, base: branch, head: branch }),
  z.strictObject({ again: id }),
]);

const texts = z.array(z.string());
const severity = z.enum(['critical', 'high', 'medium', 'low']);
const outcome = z.enum(['waiting', 'running', 'passed', 'failed', 'blocked', 'untested']);
const stage = z.object({ status: z.enum(['waiting', 'running', 'done', 'failed', 'skipped']), detail: z.string() });
export const review: z.ZodType<Review> = z.object({
  id,
  source: z.discriminatedUnion('kind', [z.object({ kind: z.literal('github'), repo: z.string(), number: z.number().int().positive() }), z.object({ kind: z.literal('local'), path: z.string(), base: z.string(), head: z.string() })]),
  info: z.object({ title: z.string(), body: z.string(), author: z.string(), baseRef: z.string(), headRef: z.string(), baseSha: z.string(), headSha: z.string(), additions: z.number(), deletions: z.number(), files: texts, checks: z.array(z.object({ name: z.string(), state: z.string() })), fork: z.boolean().optional() }).nullable(),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  stages: z.object({ collect: stage, understand: stage, code: stage, verify: stage, scenarios: stage, build: stage, execute: stage, design: stage }),
  understanding: z.object({ summary: z.string(), impact: z.enum(['none', 'low', 'high']), behaviors: texts, screens: texts, risks: texts }).nullable(),
  findings: z.array(z.object({ id: z.string(), lens: z.string(), severity, title: z.string(), file: z.string(), line: z.number(), scenario: z.string(), evidence: z.string(), fix: z.string(), status: z.enum(['pending', 'confirmed', 'refuted', 'uncertain']), note: z.string(), by: z.string().optional(), checkedBy: z.string().optional() })),
  scenarios: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      category: z.enum(['smoke', 'function', 'error', 'edge', 'data', 'regression', 'interface']),
      priority: severity,
      kind: z.enum(['ui', 'tests']),
      before: z.string(),
      steps: z.array(z.object({ text: z.string(), status: outcome, note: z.string() })),
      expected: z.string(),
      why: z.string(),
      status: outcome,
      observed: z.string(),
      problems: z.array(z.object({ title: z.string(), severity, text: z.string() })),
      pictures: z.array(fileName),
      by: z.string(),
    }),
  ),
  design: z.array(z.object({ area: z.enum(['visual', 'ux', 'accessibility']), criterion: z.string(), status: z.enum(['ok', 'problem', 'unverified']), severity, note: z.string(), fix: z.string(), pictures: z.array(fileName) })),
  runs: z.array(z.object({ name: z.enum(['install', 'build', 'test']), command: z.string(), ok: z.boolean(), code: z.number().nullable(), seconds: z.number(), log: fileName })),
  asking: z.object({ commands, saved: z.boolean() }).nullable(),
  gaps: texts,
  notes: texts,
  by: texts,
  updatedAt: z.number(),
});
