import { create } from 'zustand';
import { attempt } from '@platform/renderer/notices';
import type { AiChoice, Job, JobReport, Project, Suite, ToolEvent } from '@tool/shared/suite';

export type View = 'new' | 'project' | 'suite' | 'settings' | 'environment';
export type Tab = 'scenarios' | 'tests' | 'runs';

interface State {
  project: Project | null;
  suite: Suite | null;
  view: View;
  tab: Tab;
  /** The scenario whose text is open beside the table. */
  selected: number | null;
  jobs: Record<number, Job>;
  reports: Record<number, JobReport>;
  /** What the running tests have printed so far. */
  output: Record<number, string>;
  ai: AiChoice;
}

const AI_KEY = 'ai-test-generator.ai';
const PROJECT_KEY = 'ai-test-generator.project';
/** The page keeps only the end. All of it is in the run, when it ends. */
const MAX_OUTPUT = 100_000;

function savedAi(): AiChoice {
  const fallback: AiChoice = { provider: 'claude', model: null, effort: null };
  try {
    return { ...fallback, ...(JSON.parse(localStorage.getItem(AI_KEY) ?? '{}') as Partial<AiChoice>) };
  } catch {
    return fallback;
  }
}

export const useTool = create<State>()(() => ({ project: null, suite: null, view: 'new', tab: 'scenarios', selected: null, jobs: {}, reports: {}, output: {}, ai: savedAi() }));
const { getState: get, setState: set } = useTool;

/** Whether the user has chosen an AI here before. */
export const hasSavedAi = () => localStorage.getItem(AI_KEY) !== null;

export function chooseAi(ai: AiChoice): void {
  localStorage.setItem(AI_KEY, JSON.stringify(ai));
  set({ ai });
}

export async function openProject(path: string): Promise<void> {
  const project = await window.app.openProject(path);
  localStorage.setItem(PROJECT_KEY, path);
  set({ project, suite: null, selected: null, view: project.suites.length ? 'project' : 'new' });
}

export async function pickProject(): Promise<void> {
  const path = await window.app.pickFolder();
  if (path) await openProject(path);
}

export async function reloadProject(): Promise<void> {
  const path = get().project?.path;
  if (!path) return;
  const project = await window.app.openProject(path);
  if (get().project?.path === path) set({ project });
}

/** Only the last answer counts, even when an older one takes longer. */
let asked = 0;

async function loadSuite(id: number): Promise<Suite | null> {
  const turn = (asked += 1);
  const suite = await window.app.getSuite(id);
  return turn === asked ? suite : null;
}

export async function openSuite(id: number, tab: Tab = 'scenarios'): Promise<void> {
  const suite = await loadSuite(id);
  if (suite) set({ suite, view: 'suite', tab, selected: null });
}

export async function reloadSuite(): Promise<void> {
  const id = get().suite?.id;
  if (id === undefined) return;
  const suite = await loadSuite(id);
  // The user may have gone to another one in the meantime.
  if (suite && get().suite?.id === id) set({ suite });
}

/** After something changed in the open suite, which also counts in the list and in the coverage. */
export const reloadAll = () => Promise.all([reloadSuite(), reloadProject()]);

/** Runs an action on the open suite and shows what became of it. */
export function change(action: Promise<unknown>): void {
  attempt(action.finally(reloadAll));
}

export const show = (view: View) => set({ view });
export const showTab = (tab: Tab) => get().suite && set({ view: 'suite', tab });
export const select = (selected: number | null) => set({ selected });

const without = <T>(record: Record<number, T>, id: number) => Object.fromEntries(Object.entries(record).filter(([key]) => Number(key) !== id)) as Record<number, T>;
export const dismissReport = (id: number) => set({ reports: without(get().reports, id) });

function onJob({ suite, job, report }: Extract<ToolEvent, { type: 'test-generator:job' }>): void {
  const before = get().jobs[suite];
  set((state) => ({
    jobs: job ? { ...state.jobs, [suite]: job } : without(state.jobs, suite),
    reports: report ? { ...state.reports, [suite]: report } : without(state.reports, suite),
    // A run begins with an empty screen.
    output: job && !before ? without(state.output, suite) : state.output,
  }));
  if (!job) attempt(get().suite?.id === suite ? reloadAll() : reloadProject());
}

/** Follows what the main process does, and opens the project of the last time. */
export async function start(): Promise<void> {
  window.app.onEvent<ToolEvent>((event) => {
    if (event.type === 'test-generator:job') onJob(event);
    else if (event.type === 'test-generator:output') set(({ output }) => ({ output: { ...output, [event.suite]: ((output[event.suite] ?? '') + event.text).slice(-MAX_OUTPUT) } }));
  });
  const { jobs, reports } = await window.app.runningState();
  set({ jobs: Object.fromEntries(jobs.map((job) => [job.suite, job])), reports: Object.fromEntries(reports.map(({ suite, report }) => [suite, report])) });
  const last = localStorage.getItem(PROJECT_KEY);
  // A folder that is gone or no longer trusted only means choosing again.
  if (last) await openProject(last).catch(() => localStorage.removeItem(PROJECT_KEY));
}
