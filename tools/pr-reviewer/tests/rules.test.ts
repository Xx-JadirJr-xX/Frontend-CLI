import { describe, expect, it } from 'vitest';
import type { CodeFinding, CodeSeverity, FindingStatus } from '@platform/shared/pull';
import { decide, gate, type DesignCheck, type Outcome, type Review, type Scenario } from '@tool/shared/review';
import { leftOut, toComment, toHtml, toMarkdown } from '../src/main/report';
import * as valid from '../src/main/validation';
import { designCheck, finding, review, run, scenario } from './samples';

describe('o que a IA diz que passou', () => {
  const of = (status: Outcome, steps: Outcome[], change: Partial<Scenario> = {}, tests = false) => gate(scenario({ status, steps: steps.map((step) => ({ text: 'p', status: step, note: '' })), ...change }), tests);
  it('vale com imagem e com todos os passos', () => {
    expect(of('passed', ['passed', 'passed']).status).toBe('passed');
    const unproved = of('passed', ['passed'], { pictures: [] });
    expect(unproved.status).toBe('untested');
    expect(unproved.observed).toContain('imagem');
  });
  it('cai com um passo que não passou', () => {
    expect(of('passed', ['passed', 'failed']).status).toBe('failed');
    expect(of('passed', ['passed', 'waiting']).status).toBe('untested');
    expect(of('passed', ['passed', 'blocked']).status).toBe('untested');
  });
  it('nos testes do projeto, depende de eles terem passado', () => {
    expect(of('passed', [], { kind: 'tests', pictures: [] }, true).status).toBe('passed');
    expect(of('passed', [], { kind: 'tests', pictures: [] }).status).toBe('untested');
  });
  it('nunca sobe um resultado', () => {
    for (const status of ['failed', 'blocked', 'untested'] as const) expect(of(status, ['passed'], {}, true).status).toBe(status);
  });
});

describe('veredito', () => {
  const found = (severity: CodeSeverity, status: FindingStatus = 'confirmed'): CodeFinding => finding({ severity, status });
  const checks = (...states: string[]) => ({ ...review().info!, checks: states.map((state, index) => ({ name: `c${index}`, state })) });
  const more = (change: Partial<Scenario>) => ({ scenarios: [scenario(), scenario({ id: 'C02', ...change })] });
  const design = (change: Partial<DesignCheck>) => ({ design: [designCheck({ status: 'problem', ...change })] });
  const broken = run({ name: 'build', ok: false, code: 1 });
  const cases: [string, Partial<Review>, string][] = [
    ['limpo', {}, 'approve'],
    ['achado grave', { findings: [found('high')] }, 'reject'],
    ['achado médio', { findings: [found('medium')] }, 'comments'],
    ['achado baixo', { findings: [found('low')] }, 'approve'],
    ['achado refutado', { findings: [found('critical', 'refuted')] }, 'approve'],
    ['achado grave incerto', { findings: [found('high', 'uncertain')] }, 'inconclusive'],
    ['achado grave não conferido', { findings: [found('high', 'pending')] }, 'inconclusive'],
    ['grave e incerto', { findings: [found('high'), found('high', 'uncertain')] }, 'reject'],
    ['cenário importante falhou', more({ status: 'failed' }), 'reject'],
    ['cenário menor falhou', more({ status: 'failed', priority: 'low' }), 'comments'],
    ['cenário importante sem prova', more({ status: 'untested' }), 'inconclusive'],
    ['cenário menor sem prova', more({ status: 'untested', priority: 'low' }), 'approve'],
    ['problema visto em um cenário que passou', more({ problems: [{ title: 'x', severity: 'medium', text: '' }] }), 'comments'],
    ['não compilou', { runs: [broken] }, 'reject'],
    ['não compilou aqui, e no GitHub sim', { runs: [broken], info: checks('SUCCESS', 'SKIPPED') }, 'inconclusive'],
    ['não compilou nem no GitHub', { runs: [broken], info: checks('SUCCESS', 'FAILURE') }, 'reject'],
    ['testes falharam', { runs: [run({ name: 'test', ok: false, code: 1 })] }, 'comments'],
    ['verificação do GitHub falhou', { info: checks('FAILURE') }, 'comments'],
    ['visual com problema', design({ severity: 'medium' }), 'comments'],
    ['visual com problema crítico', design({ severity: 'critical' }), 'reject'],
    ['visual com problema baixo', design({ severity: 'low' }), 'approve'],
    ['etapa falhou', { stages: { ...review().stages, code: { status: 'failed', detail: '' } } }, 'inconclusive'],
    ['sem cenários', { scenarios: [] }, 'inconclusive'],
    ['lacuna', { gaps: ['Uma lente não rodou.'] }, 'inconclusive'],
    ['observação', { notes: ['Os testes são instáveis.'] }, 'approve'],
  ];
  it.each(cases)('%s', (_name, change, expected) => {
    const result = decide(review(change))!;
    expect(result.verdict).toBe(expected);
    expect(result.reasons.length).toBeGreaterThan(0);
  });
  it('só existe no fim', () => expect(decide(review({ endedAt: null }))).toBeNull());
});

describe('relatório', () => {
  const told = review({ gaps: ['Faltou @ana ver.'], findings: [finding({ title: 'Quebra <b>tudo</b>' }), finding({ id: 'A02', title: 'Sumiu', status: 'refuted' })], ...{ scenarios: [scenario({ title: 'Abre' }), scenario({ id: 'C02', title: 'Outro', status: 'untested' })] }, design: [designCheck({ criterion: 'Nada <i>cortado</i>' })] });
  it('marca só o que passou', () => {
    const markdown = toMarkdown(told);
    expect(markdown).toContain('- [x] **C01. Abre**');
    expect(markdown).toContain('- [ ] **C02. Outro**');
    expect(markdown).not.toContain('Sumiu');
    expect(leftOut(told)[0]).toBe('Faltou @ana ver.');
  });
  it('não deixa o texto da PR virar marcação nem chamar ninguém', async () => {
    const html = await toHtml(told, async (name) => (name === 'c01-01-tela.png' ? 'data:image/png;base64,AAAA' : null));
    expect(html).not.toMatch(/<b>tudo|<i>cortado/);
    expect(html).toContain('src="data:image/png;base64,AAAA"');
    expect(toMarkdown(told)).not.toContain('<b>');
    expect(toComment(told)).not.toContain('@ana');
  });
  it('não existe antes do fim', () => expect(() => toMarkdown(review({ endedAt: null }))).toThrow('ainda não terminou'));
});

describe('o que vem da página', () => {
  const options = { ais: [{ provider: 'codex', model: null, effort: null }], deep: false, run: true, scenarios: 12, answerLimit: 20, commandLimit: 20 };
  it('tem limites', () => {
    expect(valid.options.safeParse(options).success).toBe(true);
    for (const wrong of [{ ais: [] }, { ais: [options.ais[0], options.ais[0]] }, { scenarios: 0 }, { scenarios: 61 }, { answerLimit: 1 }, { commandLimit: 181 }]) expect(valid.options.safeParse({ ...options, ...wrong }).success).toBe(false);
  });
  it('não vira caminho nem opção de outro programa', () => {
    for (const wrong of ['../x.png', 'a/b.png', 'x.exe', '.png', 'C:\\x.log']) expect(valid.fileName.safeParse(wrong).success, wrong).toBe(false);
    for (const wrong of ['--upload/x', 'a', 'a/b/c', '']) expect(valid.repository.safeParse(wrong).success, wrong).toBe(false);
    expect(valid.repository.parse('ana/loja.js')).toBe('ana/loja.js');
  });
  it('cada comando é uma linha', () => {
    const commands = { folder: '.', install: '', build: 'a', test: '', run: '', notes: 'x\ny' };
    expect(valid.commands.safeParse(commands).success).toBe(true);
    expect(valid.commands.safeParse({ ...commands, build: 'a\ndel x' }).success).toBe(false);
  });
});
