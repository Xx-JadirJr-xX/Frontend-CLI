/// <reference path="../src/renderer/src/global.d.ts" />
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '@shared/session';

vi.mock('../src/renderer/src/editor/documents', () => ({ assertSaved: vi.fn(), closeAll: vi.fn() }));
vi.mock('../src/renderer/src/panel/terminals', () => ({ closeTerminal: vi.fn() }));

const memory = () => {
  const values = new Map<string, string>();
  return { getItem: (name: string) => values.get(name) ?? null, setItem: (name: string, value: string) => void values.set(name, value) };
};
const session = (id: string, nativeId: string | null) => ({ id, provider: 'codex', nativeId, cwd: 'C:\\loja', title: id, seq: 0 }) as SessionSnapshot;
const app = { closeSession: vi.fn(async () => {}), listProjects: vi.fn(async () => []), openHistory: vi.fn(), readInstructions: vi.fn(), setUnsavedFiles: vi.fn(async () => {}) };
vi.stubGlobal('localStorage', memory());
vi.stubGlobal('sessionStorage', memory());
vi.stubGlobal('window', { app, addEventListener: vi.fn() });

const { useApp } = await import('../src/renderer/src/store');
const { loadInstructions, useInstructions, write } = await import('../src/renderer/src/extensions/instructions');
const drafts = () => Object.fromEntries(Object.entries(useApp.getState().drafts).filter(([, text]) => text));

describe('mensagem de uma conversa que fechou', () => {
  beforeEach(() => useApp.setState({ drafts: {}, attachments: {}, pair: null }));

  it('volta para onde o usuário a encontra quando o envio falha depois', async () => {
    useApp.setState({ sessions: { s1: session('s1', 'n1') }, drafts: { s1: 'enviando' } });
    const taken = useApp.getState().takeDraft('s1');
    await useApp.getState().closeSession('s1');
    useApp.getState().returnDraft('s1', taken);
    expect(drafts()).toEqual({ 'codex:n1': 'enviando' });

    // Opened again in the meantime, with another id.
    app.openHistory.mockResolvedValue(session('s2', 'n1'));
    await useApp.getState().openHistory({} as never);
    expect(drafts()).toEqual({ s2: 'enviando' });
    useApp.getState().returnDraft('s1', { text: 'antes', attachments: [] });
    expect(drafts()).toEqual({ s2: 'antes\n\nenviando' });
  });

  it('vira a próxima tarefa se a conversa ainda não tinha resposta', async () => {
    useApp.setState({ sessions: { s3: session('s3', null) }, drafts: { s3: 'não perca' } });
    await useApp.getState().closeSession('s3');
    expect(drafts()).toEqual({ new: 'não perca' });
  });
});

it('instruções não salvas continuam à vista quando o Codex passa a ler outro arquivo', async () => {
  const file = (path: string, text: string) => ({ provider: 'codex', scope: 'project', path, text, readOnly: false });
  app.readInstructions.mockResolvedValueOnce([file('AGENTS.md', 'um')]).mockResolvedValue([file('AGENTS.override.md', 'dois')]);
  expect(await loadInstructions('C:\\loja')).toEqual(['AGENTS.md']);
  write('AGENTS.md', 'meu');
  expect(await loadInstructions('C:\\loja')).toEqual(['AGENTS.override.md', 'AGENTS.md']);
  expect(await loadInstructions('C:\\outra')).toEqual(['AGENTS.override.md']);
  expect(useInstructions.getState().files['AGENTS.md']!.draft).toBe('meu');
});
