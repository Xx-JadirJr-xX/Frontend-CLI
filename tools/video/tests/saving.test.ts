import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '@tool/shared/project';

const saves: { project: Project; done: () => void; fail: (error: Error) => void }[] = [];
const app = {
  onEvent: () => () => {},
  setUnsavedFiles: vi.fn(async () => {}),
  saveProject: (project: Project) => new Promise<void>((done, fail) => saves.push({ project, done, fail })),
};
vi.stubGlobal('window', { app });
const { change, closeProject, flush, newProject, redo, undo, useEditor } = await import('@tool/renderer/editor/store');

const rename = (name: string) => change((project) => ({ ...project, name }));
const state = () => useEditor.getState();
const turn = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('salvamento do projeto', () => {
  beforeEach(async () => {
    saves.length = 0;
    useEditor.setState({ project: null, saving: 'saved' });
    newProject();
    await turn();
  });

  it('o que muda enquanto o projeto fecha também é gravado', async () => {
    rename('um');
    const closing = closeProject();
    rename('dois');
    saves[0]!.done();
    await turn();
    // Still open: the last change is not written yet.
    expect(state().project?.name).toBe('dois');
    expect(saves.map(({ project }) => project.name)).toEqual(['um', 'dois']);
    saves[1]!.done();
    expect(await closing).toBe(true);
    expect(state().project).toBeNull();
  });

  it('não fecha quando não consegue gravar, e avisa que há algo não salvo', async () => {
    rename('um');
    expect(app.setUnsavedFiles).toHaveBeenLastCalledWith(1);
    const closing = closeProject();
    saves[0]!.fail(new Error('disco cheio'));
    expect(await closing).toBe(false);
    expect(state()).toMatchObject({ saving: 'failed', project: { name: 'um' } });
    const again = flush();
    saves[1]!.done();
    expect(await again).toBe(true);
    expect(app.setUnsavedFiles).toHaveBeenLastCalledWith(0);
  });

  it('desfaz passo a passo, e o que muda aos poucos é um passo só', () => {
    const first = state().project!.name;
    rename('um');
    for (const name of ['a', 'ab', 'abc']) change((project) => ({ ...project, name }), 'nome');
    undo();
    expect(state().project!.name).toBe('um');
    undo();
    expect(state().project!.name).toBe(first);
    redo();
    redo();
    expect(state().project!.name).toBe('abc');
    expect(state().future).toEqual([]);
  });
});
