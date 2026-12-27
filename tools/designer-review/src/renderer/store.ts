import { create } from 'zustand';
import { attempt, tell } from '@platform/renderer/notices';
import type { AgentChat, AiChoice, Choice, DesignerReviewEvent, NewPull, ProjectSummary, PullSummary } from '@tool/shared/ipc';
import type { Pull } from '@tool/shared/pull';
import { measured, type DecisionStatus, type Finding, type Project, type Run, type RunSummary, type Screen, type ScreenResult, type Step } from '@tool/shared/model';

export type Tab = 'result' | 'steps' | 'setup';
/** What was filled in for a new review. A `Choice` is of the main process, which knows the path. */
export interface NewReviewDraft {
  source: 'file' | 'folder' | 'url';
  choice: Choice | null;
  referenceUrl: string;
  name: string;
  kind: 'site' | 'window';
  target: string;
  program: Choice | null;
}
const EMPTY_DRAFT: NewReviewDraft = { source: 'file', choice: null, referenceUrl: '', name: '', kind: 'site', target: '', program: null };
/** What was filled in for the review of a pull request. */
export interface NewPullDraft {
  from: 'github' | 'folder';
  address: string;
  choice: Choice | null;
  base: string;
  head: string;
  projectId: string | null;
}
const EMPTY_PULL: NewPullDraft = { from: 'github', address: '', choice: null, base: 'main', head: '', projectId: null };
/** What is shown in place of a screen. */
export type Panel = 'coverage' | 'reference';

interface State {
  projects: ProjectSummary[] | null;
  pulls: PullSummary[] | null;
  /** The pull request that is open. Never at the same time as a project. */
  pull: Pull | null;
  creating: 'review' | 'pull' | null;
  /** Stays while the user goes somewhere else, until the review is made or given up. */
  draft: NewReviewDraft;
  pullDraft: NewPullDraft;
  project: Project | null;
  runs: RunSummary[];
  /** The latest result of each screen, wherever it came from. */
  results: Record<string, { runId: string; result: ScreenResult }>;
  screenId: string | null;
  panel: Panel | null;
  tab: Tab;
  /** The key of the finding being looked at. */
  selected: string | null;
  work: { text: string; waits: boolean } | null;
  /** Whether comparing everything also tests the links between the screens. */
  links: boolean;
  /** The conversation with the agent that leads a review. */
  chat: AgentChat | null;
  /** What was typed for the agent and not sent yet, by the id of the project. */
  drafts: Record<string, { note?: string; message?: string }>;
  /** The steps of the recording that is going on, and of which screen. */
  recording: { screenId: string; side: 'reference' | 'target'; steps: Step[] } | null;
}

export const useReview = create<State>()(() => ({ projects: null, pulls: null, pull: null, creating: null, draft: EMPTY_DRAFT, pullDraft: EMPTY_PULL, project: null, runs: [], results: {}, screenId: null, panel: null, tab: 'result', selected: null, work: null, links: true, recording: null, chat: null, drafts: {} }));
const { getState: get, setState: set } = useReview;

export async function loadProjects(): Promise<void> {
  const [projects, pulls] = await Promise.all([window.app.listProjects(), window.app.listPulls()]);
  set({ projects, pulls });
}

/** `stay` keeps the screen that was open. */
export async function openProject(id: string, stay = false): Promise<void> {
  const { project, runs } = await window.app.openProject(id);
  const results: State['results'] = {};
  // A run may be of only some of the screens, so each one shows the last time it was compared.
  for (const { id: runId } of runs) {
    if (project.screens.every((screen) => results[screen.id])) break;
    const run = await window.app.getRun(id, runId).catch(() => null);
    for (const result of run?.screens ?? []) results[result.screenId] ??= { runId, result };
  }
  if (stay) {
    if (get().project?.id === id) set({ project, runs, results });
    return;
  }
  set({ project, runs, results, screenId: project.screens[0]?.id ?? null, panel: null, tab: 'result', selected: null, creating: null, pull: null });
}

/** A field is saved when it loses the focus, and one that disappears from the page never tells that it did. */
const leaveField = () => document.activeElement instanceof HTMLElement && document.activeElement.matches('input, textarea, select') && document.activeElement.blur();

export function goHome(): void {
  leaveField();
  set({ project: null, pull: null, creating: null, selected: null });
  attempt(loadProjects());
}

export function openScreen(screenId: string, tab: Tab = get().tab): void {
  leaveField();
  set({ screenId, tab, panel: null, selected: null });
}

/** `null` goes back to the screens: to the one that was open or, if it left the review, to the first. */
export function openPanel(panel: Panel | null): void {
  leaveField();
  const { project, screenId } = get();
  const [first] = project?.screens ?? [];
  if (panel === null && first && !project!.screens.some(({ id }) => id === screenId)) return openScreen(first.id);
  set({ panel });
}
export const openTab = (tab: Tab) => set({ tab });
export const setLinks = (links: boolean) => set({ links });
export const select = (selected: string | null) => set({ selected });
export function startCreating(creating: 'review' | 'pull' = 'review'): void {
  leaveField();
  set({ creating, project: null, pull: null });
}

// ---- Pull requests

export const changePullDraft = (change: Partial<NewPullDraft>) => set(({ pullDraft }) => ({ pullDraft: { ...pullDraft, ...change } }));
export async function openPull(id: string): Promise<void> {
  set({ pull: await window.app.openPull(id), project: null, creating: null, selected: null });
}
export async function createPull(value: NewPull): Promise<void> {
  const pull = await window.app.createPull(value);
  set({ pull, project: null, creating: null, pullDraft: EMPTY_PULL });
}
/** Shows a pull request that changed, unless the user already went to another one or what is shown is newer. */
export function showPull(pull: Pull): void {
  const shown = get().pull;
  if (shown?.id === pull.id && shown.updatedAt <= pull.updatedAt) set({ pull });
}

/** `null` gives up on it. */
export const changeDraft = (change: Partial<NewReviewDraft> | null) => set(({ draft }) => ({ draft: change ? { ...draft, ...change } : EMPTY_DRAFT }));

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

/** `projectId` and `screenId` are the ones of the finding: by the time a comment is saved, the user may be somewhere else. */
export async function decide(projectId: string, screenId: string, finding: Finding, change: { status?: DecisionStatus; comment?: string }): Promise<void> {
  showProject(await window.app.decide(projectId, screenId, finding.key, { ...change, measured: measured(finding) }));
}

export async function searchSteps(projectId: string, screenId: string, goal: string, ai: Parameters<typeof window.app.navigate>[3]): Promise<void> {
  showProject(await window.app.navigate(projectId, screenId, goal, ai));
}

// ---- Recording

export async function startRecording(screenId: string, side: 'reference' | 'target'): Promise<void> {
  const { project } = get();
  if (!project) return;
  await window.app.startRecording(project.id, screenId, side);
  set({ recording: { screenId, side, steps: [] } });
}

/** Ends the recording. `keep` puts the steps in the screen, in place of the ones it had. */
export async function finishRecording(keep: boolean): Promise<void> {
  const project = await window.app.stopRecording(keep);
  set({ recording: null });
  if (project) showProject(project);
}

export const setDraft = (projectId: string, change: { note?: string; message?: string }) => set(({ drafts }) => ({ drafts: { ...drafts, [projectId]: { ...drafts[projectId], ...change } } }));
export const startAgent = (projectId: string, ai: AiChoice, note: string) => window.app.startAgent(projectId, ai, note);

export function followReview(): void {
  attempt(window.app.agentChat().then((chat) => set({ chat })));
  window.app.onEvent<DesignerReviewEvent>((event) => {
    if (event.type === 'review-work') set({ work: event.work });
    else if (event.type === 'review-recorded') set(({ recording }) => ({ recording: recording && { ...recording, steps: event.steps } }));
    else if (event.type === 'review-chat') set({ chat: event.chat });
    else if (event.type === 'review-pull') {
      showPull(event.pull);
      const { project, pull, projects } = get();
      if (event.pull.endedAt) {
        if (pull?.id !== event.pull.id) tell('A revisão da PR terminou.');
        if (!project && !pull && projects) attempt(loadProjects());
      }
    } else if (event.type === 'review-changed') {
      const { project } = get();
      if (project?.id === event.id) attempt(openProject(event.id, true));
      else if (!project) attempt(loadProjects());
    } else if (event.type === 'review-recording-closed') {
      set({ recording: null });
      if (!event.project) return;
      showProject(event.project);
      tell('A janela foi fechada, e os passos até ali foram guardados.');
    }
  });
}
