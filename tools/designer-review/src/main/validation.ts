import { z } from 'zod';
import type { AiChoice, NewProject, NewPull } from '@tool/shared/ipc';
import type { Decision, Project, Run, Screen, Step } from '@tool/shared/model';
import { parsePull } from '@platform/shared/pull';
import type { Pull } from '@tool/shared/pull';
import { MAX_SIDE } from '@tool/shared/screens';
import { hasCredentials } from '@tool/shared/address';
import { isStart } from '@tool/shared/target';
import { isSite } from './browser/sessions';
import { locator } from './browser/schema';

/** The page renders text written by others, so everything it sends is checked. The same goes for what is read back from the disk. */
export const id = z.string().regex(/^[\w-]{1,60}$/);
const short = z.string().trim().min(1).max(200);
export const address = z
  .string()
  .max(2000)
  .refine(isSite, 'Use um endereço que comece com http:// ou https://.')
  // It would be written to the disk with the rest of the review.
  .refine((url) => !isSite(url) || !hasCredentials(url), 'Use o endereço sem o usuário e a senha.');
const side = z.number().int().min(1).max(MAX_SIDE);
const position = z.number().finite();
const rect = z.object({ x: position, y: position, width: z.number().positive(), height: z.number().positive() });

const common = { id, risky: z.boolean() };
const step: z.ZodType<Step> = z.discriminatedUnion('do', [
  z.object({ ...common, do: z.literal('open'), url: address }),
  z.object({ ...common, do: z.literal('click'), on: locator }),
  z.object({ ...common, do: z.literal('hover'), on: locator }),
  z.object({ ...common, do: z.literal('focus'), on: locator }),
  // Even if the page sent the text of a secret, it would not be kept.
  z.object({ ...common, do: z.literal('type'), on: locator, text: z.string().max(5000), secret: z.boolean() }).transform((value) => (value.secret ? { ...value, text: '' } : value)),
  z.object({ ...common, do: z.literal('select'), on: locator, value: z.string().max(300) }),
  z.object({ ...common, do: z.literal('press'), key: z.enum(['Enter', 'Escape', 'ArrowDown', 'ArrowUp']) }),
  z.object({ ...common, do: z.literal('scroll'), y: z.number().int().min(0).max(100_000) }),
  z.object({ ...common, do: z.literal('wait'), text: z.string().max(300), seconds: z.number().min(0.1).max(60) }),
]);
const steps = z.array(step).max(200);

const screen: z.ZodType<Screen> = z.object({ id, title: short, boardId: z.string().max(2000), width: side, height: side, referenceSteps: steps, url: z.union([z.string().refine(isStart), address]), steps, ignored: z.array(rect).max(100) });
export const screens = z.array(screen).max(500);

const decision = z.object({ status: z.enum(['open', 'accepted', 'ignored']), comment: z.string().max(5000), measured: z.string().max(3000) }) satisfies z.ZodType<Decision>;
export const decisionChange = decision.partial({ status: true, comment: true });
export const key = z.string().min(1).max(500);

const targetChoice = z.union([address, z.object({ choice: id })]);
export const changes = z.object({ name: short.optional(), target: targetChoice.optional(), frame: z.boolean().optional(), online: z.boolean().optional(), screens: screens.optional() }).strict();
export const newProject: z.ZodType<NewProject> = z.object({ name: short, reference: z.union([z.object({ choice: id }), z.object({ url: address })]), target: targetChoice });
export const ai: z.ZodType<AiChoice> = z.object({ provider: z.enum(['claude', 'codex']), model: z.string().min(1).max(200).nullable(), effort: z.string().min(1).max(200).nullable() });
/** Git would take one that begins with a dash for an option. */
const branch = z.string().trim().min(1).max(250).regex(/^[^-\s][^\s]*$/, 'Escreva o nome do branch como no Git.');
export const newPull: z.ZodType<NewPull> = z.object({
  source: z.union([z.object({ address: z.string().max(500).refine((text) => parsePull(text) !== null, 'Use o endereço da PR no GitHub, ou dono/repositório#número.') }), z.object({ choice: id, base: branch, head: branch })]),
  projectId: id.nullable(),
});
export const note = z.string().trim().max(5000);
export const goal = z.string().trim().min(3).max(2000);
export const pictureName = z.string().regex(/^[\w-]{1,80}\.png$/);

const board = z.object({ id: z.string().max(2000), title: z.string(), page: z.string().nullable(), kind: z.enum(['page', 'image']), scrolls: z.boolean(), scale: z.number().positive(), width: z.number(), height: z.number() });
export const project: z.ZodType<Project> = z.object({
  id,
  name: z.string(),
  reference: z.object({ kind: z.enum(['canvas', 'html', 'images', 'site']), source: z.string(), boards: z.array(board), notes: z.array(z.string()), online: z.boolean(), readAt: z.number() }),
  target: z.discriminatedUnion('kind', [z.object({ kind: z.literal('site'), url: z.string() }), z.object({ kind: z.literal('window'), program: z.string().min(1).max(1000), title: z.string().max(500), frame: z.boolean() })]),
  screens,
  decisions: z.record(z.string(), decision),
  audit: z.object({ startedAt: z.number(), endedAt: z.number().nullable(), by: z.string().max(200), summary: z.string().max(10_000), notes: z.record(z.string(), z.object({ status: z.enum(['missing', 'unverified']), why: z.string().max(2000), at: z.number() })) }).optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

/** Written only by this program, so the shape is enough. */
export const run = z.object({ id, at: z.number(), screens: z.array(z.looseObject({ screenId: id, findings: z.array(z.looseObject({ key: z.string() })) })) }) as unknown as z.ZodType<Run>;

const texts = z.array(z.string());
const stage = z.object({ status: z.enum(['waiting', 'running', 'done', 'failed', 'skipped']), detail: z.string() });
export const pull: z.ZodType<Pull> = z.object({
  id,
  source: z.discriminatedUnion('kind', [z.object({ kind: z.literal('github'), repo: z.string(), number: z.number().int().positive() }), z.object({ kind: z.literal('local'), path: z.string(), base: z.string(), head: z.string() })]),
  projectId: id.nullable(),
  info: z.object({ title: z.string(), body: z.string(), author: z.string(), baseRef: z.string(), headRef: z.string(), baseSha: z.string(), headSha: z.string(), additions: z.number(), deletions: z.number(), files: texts, checks: z.array(z.object({ name: z.string(), state: z.string() })), fork: z.boolean().optional() }).nullable(),
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
  stages: z.object({ collect: stage, understand: stage, code: stage, verify: stage, visual: stage }),
  understanding: z.object({ summary: z.string(), impact: z.enum(['none', 'low', 'high']), behaviors: texts, screens: texts, risks: texts }).nullable(),
  findings: z.array(z.object({ id: z.string(), lens: z.string(), severity: z.enum(['critical', 'high', 'medium', 'low']), title: z.string(), file: z.string(), line: z.number(), scenario: z.string(), evidence: z.string(), fix: z.string(), status: z.enum(['pending', 'confirmed', 'refuted', 'uncertain']), note: z.string(), by: z.string().optional(), checkedBy: z.string().optional() })),
  visual: z.object({ runId: id, name: z.string(), screens: z.array(z.object({ title: z.string(), verdict: z.enum(['same', 'different', 'missing', 'unverified']), why: z.string(), defects: z.number() })) }).nullable(),
  gaps: texts,
  by: texts,
  createdAt: z.number(),
  updatedAt: z.number(),
});
