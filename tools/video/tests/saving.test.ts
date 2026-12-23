import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '@tool/shared/project';

const saves: { project: Project; done: () => void; fail: (error: Error) => void }[] = [];
const app = {
  onEvent: () => () => {},
  setUnsavedFiles: vi.fn(async () => {}),
  releasePreviews: vi.fn(async () => {}),
  preparePreview: async () => '',
  saveProject: (project: Project) => new Promise<void>((done, fail) => saves.push({ project, done, fail })),
};
vi.stubGlobal('window', { app });
const { useNotice } = await import('@platform/renderer/notices');
const { change, closeProject, flush, newProject, redo, setSoundtrack, undo, useEditor } = await import('@tool/renderer/editor/store');

const rename = (name: string) => change((project) => ({ ...project, name }));
const state = () => useEditor.getState();
const turn = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('salvamento do projeto', () => {
  beforeEach(async () => {
    saves.length = 0;
    useEditor.setState({ project: null, saving: 'saved' });
    useNotice.setState({ notice: null });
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
    expect(app.releasePreviews).toHaveBeenCalled();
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

  it('uma falha passageira não incomoda, e a mudança é gravada depois', async () => {
    rename('um');
    const first = flush();
    saves[0]!.fail(new Error('preso'));
    expect(await first).toBe(false);
    expect(state()).toMatchObject({ saving: 'pending', project: { name: 'um' } });
    expect(useNotice.getState().notice).toBeNull();
    // Closing the window now still asks.
    expect(app.setUnsavedFiles).toHaveBeenLastCalledWith(1);
    const second = flush();
    saves[1]!.done();
    expect(await second).toBe(true);
    expect(saves[1]!.project.name).toBe('um');
    expect(state().saving).toBe('saved');
    expect(useNotice.getState().notice).toBeNull();
  });

  it('avisa quando continua sem conseguir, uma vez, e de novo quando consegue', async () => {
    rename('um');
    for (const index of [0, 1, 2]) {
      const trying = flush();
      saves[index]!.fail(new Error('preso'));
      await trying;
      expect(useNotice.getState().notice?.tone ?? null).toBe(index === 1 ? 'error' : null);
      useNotice.setState({ notice: null });
    }
    expect(state()).toMatchObject({ saving: 'failed', project: { name: 'um' } });
    const last = flush();
    saves[3]!.done();
    await last;
    expect(state().saving).toBe('saved');
    expect(useNotice.getState().notice?.text).toBe('O projeto foi salvo.');
  });

  it('uma trilha nova começa do começo dela, com o volume que já estava', () => {
    const sound = (id: string) => ({ id, name: id, folder: '', duration: 10, size: 1, format: 'mp3', video: null, audio: { codec: 'mp3', channels: 2 } });
    setSoundtrack(sound('a'));
    change((project) => ({ ...project, soundtrack: { ...project.soundtrack!, offset: 8, volume: 0.5 } }));
    setSoundtrack(sound('b'));
    expect(state().project!.soundtrack).toMatchObject({ media: 'b', offset: 0, volume: 0.5 });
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
