import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decide, parsePull, type CodeFinding, type Pull, type Stage, type StageId } from '@tool/shared/pull';
import { AgentService, type AgentTools } from '../src/main/agent/service';
import { pullComment, pullHtml, pullMarkdown } from '../src/main/pull/report';
import { readView, Repository } from '../src/main/pull/repository';
import { mergeCopies, reviewCode } from '../src/main/pull/stages';

const finding = (change: Partial<CodeFinding> = {}): CodeFinding => ({ id: 'A01', lens: 'Lógica', severity: 'high', title: 'Soma errada', file: 'soma.js', line: 1, scenario: '', evidence: '', fix: '', status: 'confirmed', note: '', ...change });
const done: Stage = { status: 'done', detail: '' };
const info = { title: 'Soma', body: '', author: 'ana', baseRef: 'main', headRef: 'soma', baseSha: 'a', headSha: 'b', additions: 1, deletions: 0, files: ['soma.js'], checks: [] };
const pull = (change: Partial<Pull> = {}): Pull => ({
  id: 'p', source: { kind: 'github', repo: 'ana/loja', number: 7 }, projectId: null, info, startedAt: 1, endedAt: 2,
  stages: { collect: done, understand: done, code: done, verify: done, visual: { status: 'skipped', detail: '' } },
  understanding: { summary: 'Soma.', impact: 'none', behaviors: [], screens: [], risks: [] }, findings: [], visual: null, gaps: [], by: ['Codex'], createdAt: 0, updatedAt: 0, ...change,
});
const visual = (change: object = {}) => ({ projectId: 'r', visual: { runId: 'x', name: 'Loja', screens: [{ title: 'Início', verdict: 'different' as const, why: '', defects: 2, ...change }] } });

describe('endereço da PR', () => {
  it('aceita o do GitHub e o curto, e mais nada', () => {
    expect(parsePull(' https://github.com/ana/loja.js/pull/12/files#diff ')).toEqual({ repo: 'ana/loja.js', number: 12 });
    expect(parsePull('ana/loja#3')).toEqual({ repo: 'ana/loja', number: 3 });
    for (const wrong of ['', 'ana/loja', 'https://github.com.exemplo.com/ana/loja/pull/1', 'https://exemplo.com/github.com/ana/loja/pull/1', '--upload/x#1', 'ana/..#1', 'https://github.com/ana/loja/pull/1x']) expect(parsePull(wrong), wrong).toBeNull();
  });

  it('lê o que o GitHub diz', () => {
    const told = { title: 'T', body: null, author: { login: 'ana' }, baseRefName: 'main', headRefName: 'x', baseRefOid: '1', headRefOid: '2', statusCheckRollup: [{ name: 'Build', conclusion: 'FAILURE', status: 'COMPLETED' }, { context: 'ci', state: 'SUCCESS' }, { name: 'e2e', conclusion: '', status: 'QUEUED' }] };
    expect(readView(JSON.stringify(told))).toMatchObject({ body: '', author: 'ana', checks: [{ name: 'Build', state: 'FAILURE' }, { name: 'ci', state: 'SUCCESS' }, { name: 'e2e', state: 'QUEUED' }] });
  });
});

describe('veredito', () => {
  const of = (change: Partial<Pull> = {}) => decide(pull(change))?.verdict;
  it('segue os achados do código e do visual', () => {
    expect(of()).toBe('approve');
    expect(of({ endedAt: null })).toBeUndefined();
    expect(of({ findings: [finding()] })).toBe('reject');
    expect(of({ findings: [finding({ severity: 'medium' })] })).toBe('comments');
    expect(of({ findings: [finding({ severity: 'low' }), finding({ status: 'refuted' })] })).toBe('approve');
    expect(of(visual())).toBe('comments');
    expect(of(visual({ verdict: 'missing' }))).toBe('comments');
    // Only other content, for the AI.
    expect(of(visual({ defects: 0 }))).toBe('approve');
    expect(of({ info: { ...info, checks: [{ name: 'Build', state: 'FAILURE' }] } })).toBe('comments');
  });

  it('nunca aprova o que não foi coberto', () => {
    expect(of({ findings: [finding({ status: 'uncertain' })] })).toBe('inconclusive');
    expect(of({ findings: [finding({ status: 'pending' })] })).toBe('inconclusive');
    expect(of({ gaps: ['Uma lente não rodou.'] })).toBe('inconclusive');
    expect(of(visual({ verdict: 'unverified' }))).toBe('inconclusive');
    expect(of({ projectId: 'r' })).toBe('inconclusive');
    expect(of({ understanding: { ...pull().understanding!, impact: 'low' } })).toBe('inconclusive');
    for (const id of ['collect', 'understand', 'code', 'verify', 'visual'] as StageId[]) expect(of({ stages: { ...pull().stages, [id]: { status: 'failed', detail: '' } } }), id).toBe('inconclusive');
    // What was found is enough to reject, whatever is left.
    expect(of({ findings: [finding()], gaps: ['Interrompida.'] })).toBe('reject');
  });
});

describe('etapas do código', () => {
  const json = (value: unknown) => `Li tudo {com calma}.\n\`\`\`json\n${JSON.stringify(value)}\n\`\`\``;
  const understood = { summary: 'Muda a soma.', impact: 'none', behaviors: [], screens: [], risks: [] };
  async function play(answer: (prompt: string, who: string) => unknown, files = ['soma.js']) {
    const stages: Record<string, string> = {};
    const gaps: string[] = [];
    let findings: CodeFinding[] = [];
    await reviewCode({
      id: 'p', info: { ...info, files }, diff: '+ a - b', signal: new AbortController().signal,
      ask: async (who, prompt) => {
        const said = answer(prompt, who);
        return typeof said === 'string' ? said : json(said);
      },
      stage: (id, status) => (stages[id] = status),
      tell: (change) => {
        if (change.findings) findings = change.findings;
        if (change.gap) gaps.push(change.gap);
      },
    });
    return { stages, gaps, findings };
  }
  const isLens = (prompt: string, name: string) => prompt.includes(`só a lente “${name}”`);
  const found = { severity: 'high', title: 'Subtrai', file: './soma.js', line: 1, scenario: 's', evidence: 'e', fix: 'f' };

  it('junta as lentes, e outra conversa confere', async () => {
    const { stages, gaps, findings } = await play((prompt, who) => {
      if (who === 'verifier') return { results: [{ id: 'A01', verdict: 'confirmed', severity: 'medium', reason: 'Vi.', duplicate_of: '' }, { id: 'A02', verdict: 'confirmed', severity: 'high', reason: 'Igual.', duplicate_of: 'A01' }] };
      if (prompt.includes('Entenda este PR')) return understood;
      return { findings: isLens(prompt, 'Lógica') || isLens(prompt, 'Interface') ? [found] : [], unreviewed: [] };
    });
    expect(stages).toEqual({ understand: 'done', code: 'done', verify: 'done' });
    expect(gaps).toEqual([]);
    expect(findings).toMatchObject([{ id: 'A01', file: 'soma.js', lens: 'Lógica, Interface', severity: 'high', status: 'confirmed', note: 'Vi.' }]);
  });

  it('pergunta de novo quando a resposta vem errada, e diz o que não rodou', async () => {
    let tries = 0;
    const { stages, gaps } = await play((prompt) => {
      if (prompt.includes('Entenda este PR')) return (tries += 1) === 1 ? 'Não sei.' : understood;
      return isLens(prompt, 'Lógica') ? 'Nada.' : { findings: [], unreviewed: [{ file: 'b\\longe.js', reason: 'grande' }] };
    }, ['soma.js', 'b/longe.js']);
    expect(tries).toBe(2);
    expect(stages).toEqual({ understand: 'done', code: 'done', verify: 'skipped' });
    expect(gaps).toEqual([expect.stringContaining('“Lógica” não rodou'), expect.stringContaining('b/longe.js')]);
    expect((await play(() => 'Nada.')).stages).toEqual({ understand: 'failed', code: 'failed', verify: 'skipped' });
  });

  it('não perde um achado cujo original foi refutado', () => {
    const [a, b] = [finding({ status: 'refuted' }), finding({ id: 'A02' })];
    expect(mergeCopies([a, b], new Map([['A02', 'A01']]))).toHaveLength(2);
    expect(mergeCopies([a, b], new Map([['A02', 'A01'], ['A01', 'A02']]))).toHaveLength(2);
  });
});

describe('repositório', () => {
  const root = mkdtempSync(join(tmpdir(), 'designer-review-pull-'));
  const source = join(root, 'loja');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Ana', '-c', 'user.email=ana@example.com', ...args], { cwd: source, stdio: 'pipe' }).toString();
  const write = (name: string, text: string) => writeFileSync(join(source, name), text);
  let code: Repository;
  beforeAll(async () => {
    mkdirSync(join(source, 'src'), { recursive: true });
    git('init', '-q', '-b', 'main');
    write('src/soma.js', 'const soma = (a, b) => a + b;\n');
    write('segredo.txt', 'fora\n');
    git('add', '.');
    git('commit', '-qm', 'Começo');
    git('switch', '-qc', 'mudança');
    write('src/soma.js', 'const soma = (a, b) => a - b;\nsoma(1, 2);\n');
    write('src/ação [1].js', 'x\n');
    git('add', '.');
    git('commit', '-qm', 'Troca a soma');
    git('switch', '-q', 'main');
    write('depois.txt', 'x\n');
    git('add', '.');
    git('commit', '-qm', 'Depois');
    // Work that was not committed is not part of it.
    write('src/soma.js', 'rascunho\n');
    code = await Repository.open({ kind: 'local', path: source, base: 'main', head: 'mudança' }, join(root, 'clones'), () => {});
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('mostra só o que a mudança traz, sem tocar na pasta', async () => {
    expect(code.info).toMatchObject({ title: 'Troca a soma', author: 'Ana', files: ['src/ação [1].js', 'src/soma.js'], additions: 3, deletions: 1 });
    expect(await code.diff('src/soma.js')).toContain('-const soma = (a, b) => a + b;');
    expect(await code.diff('src/ação [1].js')).toContain('+x');
    expect(await code.read('src/soma.js', true)).toContain('a + b');
    expect(await code.files('src')).toEqual(['src/ação [1].js', 'src/soma.js']);
    expect(await code.search('SOMA(1')).toEqual(['src/soma.js:2:soma(1, 2);']);
    expect(await code.search('nada disso')).toEqual([]);
    expect(git('status', '--short')).toBe(' M src/soma.js\n');
    expect(git('branch', '--format=%(refname:short)')).toBe('main\nmudança\n');
  });

  it('não sai do repositório', async () => {
    for (const path of ['../loja/segredo.txt', join(root, 'loja', 'segredo.txt'), '--output=x']) await expect(code.read(path)).rejects.toThrow('Não existe');
    await expect(Repository.open({ kind: 'local', path: source, base: 'main', head: 'outro' }, join(root, 'clones'), () => {})).rejects.toThrow('Não há o branch “outro”');
    await expect(Repository.open({ kind: 'local', path: source, base: 'main', head: 'main' }, join(root, 'clones'), () => {})).rejects.toThrow('Não há diferença');
  });

  it('quem revisa só lê, e só esta PR', async () => {
    const service = new AgentService({} as AgentTools);
    const ticket = service.inviteReader('p', code);
    const call = (action: string, input: object, by: string | undefined = ticket) => service.call({ action, input, agent: 'Codex', connection: {}, ticket: by, signal: new AbortController().signal }).then(([first]) => (first as { text: string }).text);
    expect(await call('code_read', { pull: 'p', file: 'src/soma.js', from: 2 })).toMatch(/2\tsoma\(1, 2\);/);
    await expect(call('code_read', { pull: 'outra', file: 'src/soma.js' })).rejects.toThrow('Esta não é a PR');
    await expect(call('reviews', {})).rejects.toThrow('use só as ações');
    await expect(call('create_review', { name: 'x', prototype: 'x', application: 'x' })).rejects.toThrow('use só as ações');
    await expect(call('code_read', { pull: 'p', file: 'src/soma.js' }, 'inventado')).rejects.toThrow('Esta ação só existe');
    service.dismiss(ticket);
    await expect(call('code_files', { pull: 'p' })).rejects.toThrow('Esta ação só existe');
  });
});

describe('relatório da PR', () => {
  it('não deixa o texto da PR virar marcação', () => {
    const told = pull({ ...visual(), info: { ...info, title: '<img src=x>' }, findings: [finding({ title: '**<b>oi</b>**' }), finding({ id: 'A02', title: 'Sumiu', status: 'refuted' })] });
    const [html, markdown] = [pullHtml(told, ['<figure></figure>']), pullMarkdown(told)];
    expect(html).not.toMatch(/<img|<b>oi/);
    expect(html).toContain('<figure></figure>');
    expect(html).not.toContain('Sumiu');
    expect(markdown).toContain('# Reprovar: \\<img src=x\\>');
    expect(markdown).toContain('| Início | Com diferenças |');
    // Nobody is called by what an AI wrote.
    expect(pullComment(pull({ findings: [finding({ title: 'Fale com @ana' })] }))).not.toContain('@ana');
    expect(() => pullMarkdown(pull({ startedAt: null }))).toThrow('ainda não foi revisada');
  });
});
