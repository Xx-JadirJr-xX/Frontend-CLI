import { create } from 'zustand';
import { reportUnsaved } from '@platform/renderer/unsaved';
import { errorText } from '@platform/renderer/ui/format';
import type { Reference, Scenario, ScenarioText } from '@tool/shared/scenario';
import { reloadSuite, useTool } from './state';

/** The text of a scenario as it is in the fields, with one item on each line. */
export interface Draft extends Pick<ScenarioText, 'title' | 'kind' | 'priority' | 'expected' | 'references'> {
  setup: string;
  steps: string;
}

interface Entry {
  draft: Draft;
  saved: boolean;
  /** Why it could not be saved. */
  error: string | null;
}

/** What is being written, kept until it is on the disk, even when another scenario is opened. */
export const useDrafts = create<Record<number, Entry>>()(() => ({}));
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const WAIT = 400;

useDrafts.subscribe((drafts) => reportUnsaved('scenarios', Object.values(drafts).filter(({ saved }) => !saved).length));

const plainReference = ({ file, line, quote }: Reference): Reference => ({ file, line, quote });

export const toDraft = ({ title, kind, priority, setup, steps, expected, references }: Scenario): Draft => ({
  title, kind, priority, setup: setup.join('\n'), steps: steps.join('\n'), expected, references: references.map(plainReference),
});

const itemsOf = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);
export const toText = ({ setup, steps, ...rest }: Draft): ScenarioText => ({ ...rest, setup: itemsOf(setup), steps: itemsOf(steps) });

const update = (id: number, changes: Partial<Entry>) => useDrafts.setState((drafts) => (drafts[id] ? { [id]: { ...drafts[id], ...changes } } : {}));

export async function saveDraft(id: number): Promise<void> {
  clearTimeout(timers.get(id));
  timers.delete(id);
  const entry = useDrafts.getState()[id];
  if (!entry || entry.saved) return;
  const text = toText(entry.draft);
  try {
    await window.app.saveScenario(id, text);
    // Something else may have been typed while it was being saved.
    if (useDrafts.getState()[id]?.draft !== entry.draft) return;
    update(id, { saved: true, error: null });
    const { suite } = useTool.getState();
    const before = suite?.scenarios.find((scenario) => scenario.id === id);
    if (!suite || !before) return;
    const same = JSON.stringify(before.references.map(plainReference)) === JSON.stringify(text.references);
    // Only new references have to be compared with the project.
    if (!same) return await reloadSuite();
    useTool.setState({ suite: { ...suite, scenarios: suite.scenarios.map((scenario) => (scenario.id === id ? { ...scenario, ...text, references: scenario.references } : scenario)) } });
  } catch (error) {
    update(id, { error: errorText(error) });
  }
}

export function editDraft(scenario: Scenario, changes: Partial<Draft>): void {
  const { id } = scenario;
  const draft = { ...(useDrafts.getState()[id]?.draft ?? toDraft(scenario)), ...changes };
  useDrafts.setState({ [id]: { draft, saved: false, error: null } });
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => void saveDraft(id), WAIT));
}

/** When its scenario is closed. What was not saved stays. */
export async function closeDraft(id: number): Promise<void> {
  await saveDraft(id);
  if (useDrafts.getState()[id]?.saved && useTool.getState().selected !== id) dropDraft(id);
}

export function dropDraft(id: number): void {
  clearTimeout(timers.get(id));
  timers.delete(id);
  useDrafts.setState((drafts) => Object.fromEntries(Object.entries(drafts).filter(([key]) => Number(key) !== id)), true);
}
