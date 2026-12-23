import type { ProviderId } from '@platform/shared/provider';
import type { Kind, Outcome, Scenario } from './scenario';

/** What the scenarios are about. Paths are relative to the project, with forward slashes. */
export type Target =
  | { kind: 'files'; files: string[] }
  | { kind: 'changes'; files: string[] }
  | { kind: 'description'; text: string; source: string | null };

export interface AiChoice {
  provider: ProviderId;
  /** null uses the default configured in the CLI. */
  model: string | null;
  effort: string | null;
}

export interface GenerateOptions {
  kinds: Kind[];
  /** The most scenarios to come back with. */
  amount: number;
  /** What the user asks for in their own words. */
  request: string;
}

/** What the AI wants to write. Nothing is, until the user says so. */
export interface ProposedFile {
  path: string;
  /** What is on the disk. null when the file does not exist. */
  original: string | null;
  content: string;
  /** Why it cannot be written. */
  problem: string | null;
}

export interface Proposal {
  files: ProposedFile[];
  /** The scenarios it was asked to automate. */
  numbers: number[];
  notes: string;
}

export interface TestResult {
  numbers: number[];
  name: string;
  outcome: Outcome;
  message: string;
}

export interface Run {
  id: number;
  at: number;
  /** As it was run. */
  command: string;
  /** null when it was stopped. */
  code: number | null;
  took: number;
  output: string;
  /** null without a report, when only the exit code is known. */
  tests: TestResult[] | null;
}

/** A group of scenarios that came from the same target. */
export interface Suite {
  id: number;
  project: string;
  title: string;
  target: Target;
  createdAt: number;
  scenarios: Scenario[];
  proposal: Proposal | null;
  runs: Run[];
}

export interface SuiteSummary {
  id: number;
  title: string;
  kind: Target['kind'];
  createdAt: number;
  scenarios: number;
  accepted: number;
  automated: number;
  failed: number;
}

/** A file of the project and what is there to test it. */
export interface Coverage {
  file: string;
  scenarios: number;
  automated: number;
  passed: number;
  failed: number;
}

export interface Framework {
  id: string;
  name: string;
  /** May have `{arquivos}`, `{relatorio}` and `{pasta}`. */
  command: string;
}

export interface Project {
  path: string;
  /** null when it is not known how the project is tested. */
  framework: Framework | null;
  /** What the user runs, when it is not what was found. */
  command: string;
  suites: SuiteSummary[];
  coverage: Coverage[];
}

export interface ChangedFile {
  path: string;
  kind: 'add' | 'update' | 'delete';
  /** Looks like it keeps keys, so it is never sent. */
  secret: boolean;
}

export type JobKind = 'generate' | 'automate' | 'run';

/** Something under way in a suite. */
export interface Job {
  suite: number;
  kind: JobKind;
  startedAt: number;
  text: string;
}

/** How the last job of a suite ended, when there is something to say. */
export interface JobReport {
  tone: 'info' | 'error';
  text: string;
  /** What the AI answered, when it was of no use. */
  answer: string | null;
}

export type ToolEvent =
  | { type: 'test-generator:job'; suite: number; job: Job | null; report: JobReport | null }
  | { type: 'test-generator:output'; suite: number; text: string };

/** Whether it can run only some of the tests. */
export const takesFiles = (command: string) => command.includes('{arquivos}');

/** Whether each scenario that was asked for has a test in the proposal, by the code in its name. */
export function missingTests(proposal: Proposal, numbersIn: (text: string) => number[]): number[] {
  const found = new Set(proposal.files.filter(({ problem }) => !problem).flatMap(({ content }) => numbersIn(content)));
  return proposal.numbers.filter((number) => !found.has(number));
}
