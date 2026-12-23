import { create } from 'zustand';
import { attempt, tell } from '@platform/renderer/notices';
import type { DesignerReviewEvent, ProjectSummary } from '@tool/shared/ipc';
import { measured, type Decision, type DecisionStatus, type Finding, type Project, type Run, type RunSummary, type Screen, type ScreenResult, type Step } from '@tool/shared/model';

export type Tab = 'result' | 'steps' | 'setup';

interface State {
  projects: ProjectSummary[] | null;
  creating: boolean;
  project: Project | null;
  runs: RunSummary[];
  /** The latest result of each screen, wherever it came from. */
  results: Record<string, { runId: string; result: ScreenResult }>;
  screenId: string | null;
  tab: Tab;
  /** The key of the finding being looked at. */
  selected: string | null;
  work: { text: string; waits: boolean } | null;
  /** The steps of the recording that is going on, and of which screen. */
  recording: { screenId: string; steps: Step[] } | null;
}

export const useReview = create<State>()(() => ({ projects: null, creating: false, project: null, runs: [], results: {}, screenId: null, tab: 'result', selected: null, work: null, recording: null }));
const { getState: get, setState: set } = useReview;

export async function loadProjects(): Promise<void> {
  set({ projects: await window.app.listProjects() });
}

export async function openProject(id: string): Promise<void> {
  const { project, runs } = await window.app.openProject(id);
  const results: State['results'] = {};
  // A run may be of only some of the screens, so each one shows the last time it was compared.
  for (const { id: runId } of runs) {
    if (project.screens.every((screen) => results[screen.id])) break;
    const run = await window.app.getRun(id, runId).catch(() => null);
    for (const result of run?.screens ?? []) results[result.screenId] ??= { runId, result };
  }
  set({ project, runs, results, screenId: project.screens[0]?.id ?? null, tab: 'result', selected: null, creating: false });
}

export function goHome(): void {
  set({ project: null, creating: false, selected: null });
  attempt(loadProjects());
}

export const openScreen = (screenId: string, tab: Tab = get().tab) => set({ screenId, tab, selected: null });
export const openTab = (tab: Tab) => set({ tab });
export const select = (selected: string | null) => set({ selected });
export const startCreating = () => set({ creating: true, project: null });

/** Shows a project that came back changed, unless the user already went to another one. */
export function showProject(project: Project): void {
  if (get().project?.id === project.id) set({ project });
}

/** Changes one screen. What is on the page changes at once, and goes back if it could not be saved. */
export async function changeScreens(change: (screens: Screen[]) => Screen[]): Promise<void> {
  const { project } = get();
  if (!project) return;
  const screens = change(project.screens);
  set({ project: { ...project, screens } });
  try {
    showProject(await window.app.updateProject(project.id, { screens }));
  } catch (error) {
    showProject((await window.app.openProject(project.id)).project);
    throw error;
  }
}
export const changeScreen = (screenId: string, change: Partial<Screen>) => changeScreens((screens) => screens.map((screen) => (screen.id === screenId ? { ...screen, ...change } : screen)));

function showRun(run: Run): void {
  set(({ results }) => ({ results: { ...results, ...Object.fromEntries(run.screens.map((result) => [result.screenId, { runId: run.id, result }])) } }));
}

export async function runScreens(screenIds: string[], links: boolean): Promise<void> {
  const { project, work, recording } = get();
  if (!project || work || recording || !screenIds.length) return;
  const run = await window.app.run(project.id, screenIds, { links });
  if (!run || get().project?.id !== project.id) return;
  showRun(run);
  set(({ runs }) => ({ runs: [{ id: run.id, at: run.at }, ...runs], tab: 'result', selected: null }));
  const failed = run.screens.filter(({ error }) => error).length;
  if (failed) tell(failed === 1 ? 'Uma tela não pôde ser comparada.' : `${failed} telas não puderam ser comparadas.`, 'error');
}

export async function judgeScreen(screenId: string, ai: Parameters<typeof window.app.judge>[3]): Promise<void> {
  const { project, results } = get();
  const known = results[screenId];
  if (!project || !known) return;
  const run = await window.app.judge(project.id, known.runId, screenId, ai);
  const result = run.screens.find((candidate) => candidate.screenId === screenId);
  if (result && get().project?.id === project.id) set((state) => ({ results: { ...state.results, [screenId]: { runId: run.id, result } } }));
}

export async function decide(finding: Finding, change: { status?: DecisionStatus; comment?: string }): Promise<void> {
  const { project } = get();
  if (!project) return;
  const before = project.decisions[finding.key];
  const next: Decision = { status: before?.status ?? 'open', comment: before?.comment ?? '', ...change, measured: measured(finding) };
  showProject(await window.app.decide(project.id, finding.key, next.status === 'open' && !next.comment.trim() ? null : next));
}

// ---- Recording

export async function startRecording(screenId: string): Promise<void> {
  const { project } = get();
  if (!project) return;
  await window.app.startRecording(project.id, screenId);
  set({ recording: { screenId, steps: [] } });
}

/** Ends the recording. `keep` puts the steps in the screen, in place of the ones it had. */
export async function finishRecording(keep: boolean): Promise<void> {
  const { recording } = get();
  if (!recording) return;
  const steps = await window.app.stopRecording();
  set({ recording: null });
  if (keep && steps.length) await changeScreen(recording.screenId, { steps });
}

export function followReview(): void {
  window.app.onEvent<DesignerReviewEvent>((event) => {
    if (event.type === 'review-work') set({ work: event.work });
    else if (event.type === 'review-recorded') set(({ recording }) => ({ recording: recording && { ...recording, steps: event.steps } }));
    else if (event.type === 'review-recording-closed') {
      if (get().recording) tell('A janela foi fechada, e os passos até ali foram guardados.');
      attempt(finishRecording(true));
    }
  });
}
