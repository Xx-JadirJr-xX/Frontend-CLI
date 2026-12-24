import { describe, expect, it } from 'vitest';
import { coverageOf, inShort, type Latest } from '../src/shared/coverage';
import { measured, type Audit, type Board, type Finding, type Project, type ScreenResult } from '../src/shared/model';
import { screenFor } from '../src/shared/screens';

const board = (id: string): Board => ({ id, title: id.toUpperCase(), page: null, kind: 'page', scrolls: false, scale: 1, width: 100, height: 100 });
const finding = (key: string, change: Partial<Finding> = {}): Finding => ({ key, property: 'width', subject: 'Botão', text: 'Outra', expected: '1', actual: '2', severity: 'low', reference: null, target: null, isNew: false, opinion: null, ...change });
const boards = ['a', 'b', 'c'].map(board);
const screens = boards.map((item) => ({ ...screenFor(item, 'http://localhost/'), id: item.id }));
const project = (change: Partial<Project> = {}): Project => ({ id: 'p', name: 'Loja', reference: { kind: 'canvas', source: '', boards, notes: [], online: false, readAt: 0 }, target: { kind: 'site', url: 'http://localhost/' }, screens, decisions: {}, createdAt: 0, updatedAt: 0, ...change });
const audit = (change: Partial<Audit> = {}): Audit => ({ startedAt: 100, endedAt: null, by: 'Codex', summary: '', notes: {}, ...change });
const last = (screenId: string, at: number, findings: Finding[] = [], error: string | null = null): Record<string, Latest> => ({ [screenId]: { at, result: { screenId, title: '', width: 1, height: 1, error, images: null, difference: 0, findings, resolved: [], notes: [], controls: [], summary: null } satisfies ScreenResult } });
const verdicts = (...asked: Parameters<typeof coverageOf>) => coverageOf(...asked).map(({ verdict }) => verdict);

describe('o veredito de cada tela', () => {
  it('vem das medidas, e nenhuma tela fica de fora', () => {
    const latest = { ...last('a', 1), ...last('b', 1, [finding('x')]) };
    expect(verdicts(project(), latest)).toEqual(['same', 'different', 'unverified']);
    expect(verdicts(project({ screens: [] }), latest)).toEqual(['unverified', 'unverified', 'unverified']);
    expect(inShort(coverageOf(project(), latest))).toBe('Conforme: 1 · Com diferenças: 1 · Não verificada: 1');
  });
  it('uma que falhou, ou medida antes da revisão, não foi verificada', () => {
    const latest = { ...last('a', 99), ...last('b', 101, [], 'Não abriu'), ...last('c', 101) };
    expect(coverageOf(project({ audit: audit() }), latest).map(({ verdict, why }) => [verdict, why])).toEqual([['unverified', 'Só foi comparada antes desta revisão.'], ['unverified', 'Não abriu'], ['same', 'Nenhuma diferença medida.']]);
  });
  it('só fica conforme quando todos os estados dela foram medidos', () => {
    const states = [...screens, { ...screens[0]!, id: 'a2', title: 'A com o menu' }];
    expect(verdicts(project({ screens: states }), last('a', 1))[0]).toBe('unverified');
    expect(verdicts(project({ screens: states }), { ...last('a', 1), ...last('a2', 1) })[0]).toBe('same');
    const half = last('a', 101, [finding('x')]);
    expect(coverageOf(project({ screens: states }), half)[0]).toMatchObject({ verdict: 'different', pending: true });
    const told = project({ screens: states, audit: audit({ notes: { a: { status: 'unverified', why: 'O menu não abre.', at: 150 } } }) });
    expect(coverageOf(told, half)[0]).toMatchObject({ verdict: 'different', pending: false, why: expect.stringContaining('O menu não abre.') as string });
  });
  it('a opinião da IA e o que foi aceito não tornam nada conforme. O que o usuário ignorou, sim', () => {
    const wrong = finding('x', { opinion: { verdict: 'noise', why: '' } });
    const decided = (status: 'accepted' | 'ignored') => project({ decisions: { 'a/x': { status, comment: '', measured: measured(wrong) } } });
    expect(verdicts(project(), last('a', 1, [wrong]))[0]).toBe('different');
    expect(verdicts(decided('accepted'), last('a', 1, [wrong]))[0]).toBe('different');
    expect(coverageOf(decided('ignored'), last('a', 1, [wrong]))[0]).toMatchObject({ verdict: 'same', why: 'Só 1 diferença que você ignorou.' });
  });
  it('dizer que não existe vale até ela ser medida', () => {
    const missing = project({ audit: audit({ notes: { a: { status: 'missing', why: 'Não há menu para ela.', at: 150 } } }) });
    expect(coverageOf(missing, {})[0]).toMatchObject({ verdict: 'missing', why: 'Não há menu para ela.' });
    expect(verdicts(missing, last('a', 120, [], 'Não abriu'))[0]).toBe('missing');
    expect(verdicts(missing, last('a', 200))[0]).toBe('same');
  });
});
