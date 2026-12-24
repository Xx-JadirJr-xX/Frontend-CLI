import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { byScenario, readReport } from '@tool/main/run/reports';
import { fillCommand, reportFolder, runTests } from '@tool/main/run/runner';
import { folderWith, put } from './helpers';

describe('o relatório', () => {
  it('JUnit, com grupos, textos escapados e CDATA', () => {
    const tests = readReport(`<?xml version="1.0"?>
      <testsuites><testsuite name="frete"><!-- <testcase name="CT-99"/> -->
        <testcase name="CT-1 aceita &quot;R$&quot; &lt;b> &#231;" classname="x"/>
        <testcase name="CT-2 falha"><failure message="1 == 2"><![CDATA[at a.js:3 <x>]]></failure></testcase>
        <testsuite name="CT-3 cupom"><testcase name="vencido"><error/></testcase><testcase name="futuro"><skipped/></testcase></testsuite>
        <testcase name="CT-4 depois"><system-out>failure</system-out></testcase>
      </testsuite></testsuites>`)!;
    expect(tests.map(({ name, numbers, outcome }) => [name, numbers, outcome])).toEqual([
      ['CT-1 aceita "R$" <b> ç', [1], 'passed'],
      ['CT-2 falha', [2], 'failed'],
      ['vencido', [3], 'failed'],
      ['futuro', [3], 'skipped'],
      ['CT-4 depois', [4], 'passed'],
    ]);
    expect(tests[1]!.message).toBe('1 == 2\nat a.js:3 <x>');
    // One failure is enough for the scenario to have failed.
    expect(byScenario(tests).get(3)).toMatchObject({ outcome: 'failed' });
  });

  it('TRX, do .NET', () => {
    const tests = readReport(`\uFEFF<?xml version="1.0"?><TestRun xmlns="x"><Results>
      <UnitTestResult testName="Loja.FreteTests.CT12_Recusa" outcome="Failed"><Output><ErrorInfo><Message>Esperado &lt;3&gt;</Message><StackTrace>em X</StackTrace></ErrorInfo></Output></UnitTestResult>
      <UnitTestResult testName="Loja.FreteTests.CT13_Aceita" outcome="Passed" /><UnitTestResult testName="Outro" outcome="NotExecuted" />
    </Results></TestRun>`);
    expect(tests).toEqual([
      { name: 'Loja.FreteTests.CT12_Recusa', numbers: [12], outcome: 'failed', message: 'Esperado <3>' },
      { name: 'Loja.FreteTests.CT13_Aceita', numbers: [13], outcome: 'passed', message: '' },
      { name: 'Outro', numbers: [], outcome: 'skipped', message: '' },
    ]);
  });

  it('JSON do Jest e do Vitest, e do Mocha', () => {
    const jest = readReport(JSON.stringify({ testResults: [{ assertionResults: [{ title: 'CT-1 ok', ancestorTitles: ['a'], status: 'passed', failureMessages: [] }, { title: 'x', ancestorTitles: ['CT-2'], status: 'failed', failureMessages: ['Erro'] }, { title: 'CT-3', status: 'pending' }] }] }));
    expect(jest!.map(({ numbers, outcome, message }) => [numbers, outcome, message])).toEqual([[[1], 'passed', ''], [[2], 'failed', 'Erro'], [[3], 'skipped', '']]);
    const mocha = readReport(JSON.stringify({ tests: [{ title: 'CT-1', fullTitle: 'a CT-1', err: {} }, { title: 'CT-2', fullTitle: 'a CT-2', err: { message: 'Erro' } }, { title: 'CT-3', fullTitle: 'a CT-3' }], failures: [{ fullTitle: 'a CT-2' }], pending: [{ fullTitle: 'a CT-3' }], passes: [] }));
    expect(mocha!.map(({ numbers, outcome }) => [numbers, outcome])).toEqual([[[1], 'passed'], [[2], 'failed'], [[3], 'skipped']]);
  });

  it.each(['', 'texto', '{"a": 1}', '{ quebrado', '<html></html>', 'null'])('não confunde %j com um', (text) => expect(readReport(text)).toBeNull());
});

describe('o comando', () => {
  it.runIf(process.platform !== 'win32')('no Linux, um nome de arquivo nunca vira comando', () => {
    expect(fillCommand('npx vitest run {arquivos} --outputFile={relatorio}', ['a b.js', "d'água.js", '$(rm x)`y`.js'], '/t')).toBe(`npx vitest run 'a b.js' 'd'\\''água.js' '$(rm x)\`y\`.js' --outputFile='/t/relatorio'`);
    for (const command of ['jest "{arquivos}"', "sh -c 'jest {arquivos}'", 'echo \\"a "x {arquivos}"']) expect(() => fillCommand(command, ['a.js'], '/t')).toThrow('Tire as aspas');
    expect(fillCommand('jest "-t a" {arquivos}', ['a.js'], '/t')).toBe(`jest "-t a" 'a.js'`);
    expect(fillCommand("# copo d'água\njest {arquivos}", ['a.js'], '/t')).toBe("# copo d'água\njest 'a.js'");
  });

  it.runIf(process.platform === 'win32')('recebe os arquivos e o lugar do relatório', () => {
    expect(fillCommand('npx vitest run {arquivos} --outputFile={relatorio}', ['a b.js', 'c&d.js'], 'C:\\t')).toBe('npx vitest run "a b.js" "c&d.js" --outputFile="C:\\t\\relatorio"');
    expect(fillCommand('npx jest --json --runTestsByPath {arquivos}', [], 'C:\\t')).toBe('npx jest --json');
    expect(fillCommand('dotnet test --results-directory {pasta}', ['x'], 'C:\\t')).toBe('dotnet test --results-directory "C:\\t"');
    expect(fillCommand('x  "a  b" {arquivos} -y', ['c  d.js'], 'C:\\t')).toBe('x  "a  b" "c  d.js" -y');
    expect(fillCommand('x {arquivos} -y', [], 'C:\\t')).toBe('x -y');
    expect(() => fillCommand('x {arquivos}', ['%PATH%.js'], 'C:\\t')).toThrow('não pode ir');
  });
});

describe('rodar', () => {
  const run = (cwd: string, command: string, signal = new AbortController().signal, onOutput = (_: string) => {}) => {
    const folder = reportFolder();
    return runTests({ cwd, command: fillCommand(command, [], folder), folder, signal, onOutput }).then((outcome) => ({ ...outcome, folder }));
  };

  it('lê o relatório, a saída e o código, e não deixa arquivos', async () => {
    const cwd = folderWith({ 'ação.test.mjs': `import test from 'node:test'; test('CT-1 é ✓', () => {}); test('CT-2', () => { throw new Error('ops'); });` });
    let seen = '';
    const { code, output, tests, folder } = await run(cwd, 'node --test --test-reporter=spec --test-reporter-destination=stdout --test-reporter=junit --test-reporter-destination={relatorio}', undefined, (text) => (seen += text));
    expect(code).toBe(1);
    expect(output).toContain('CT-1 é ✓');
    expect(seen).toBe(output);
    expect(byScenario(tests!)).toEqual(new Map([[1, { outcome: 'passed', message: '' }], [2, { outcome: 'failed', message: expect.stringContaining('ops') }]]));
    expect(existsSync(folder)).toBe(false);
  });

  it('sem relatório, não diz que sabe', async () => {
    expect(await run(folderWith(), 'node -e "console.error(process.argv[1]); process.exit(7)" "a & b"')).toMatchObject({ code: 7, tests: null, output: expect.stringContaining('a & b') });
    expect(await run(folderWith(), 'este-programa-nao-existe')).toMatchObject({ code: process.platform === 'win32' ? 1 : 127, tests: null });
  });

  it('acha os relatórios do Maven, mas não os de antes', async () => {
    const cwd = folderWith({ 'gravar.js': `require('fs').writeFileSync('target/surefire-reports/TEST-b.xml', '<testsuite><testcase name="ct2"/></testsuite>')` });
    put(cwd, 'target/surefire-reports/TEST-a.xml', '<testsuite><testcase name="ct1"/></testsuite>');
    await sleep(2500);
    expect((await run(cwd, 'node gravar.js')).tests).toMatchObject([{ numbers: [2] }]);
  });

  // A test may start a server and leave: nobody is its parent any more when the user presses stop.
  const LOOSE = `const { spawn } = require('node:child_process'); const fs = require('node:fs');
    const next = { undefined: 'meio', meio: 'solto' }[process.argv[2]];
    if (process.argv[2] === 'solto') { fs.writeFileSync('pid', String(process.pid)); setInterval(() => {}, 1000); }
    else { spawn(process.execPath, [__filename, next], { detached: true, stdio: 'ignore' }).unref(); if (process.argv[2] === undefined && process.env.CI) setInterval(() => fs.existsSync('pid') && (process.argv[3] ? process.exit(0) : console.log('pronto')), 50); }`;
  const alive = (pid: number) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  const gone = async (cwd: string) => {
    const pid = Number(readFileSync(join(cwd, 'pid'), 'utf8'));
    for (let left = 50; left > 0 && alive(pid); left -= 1) await sleep(100);
    return !alive(pid);
  };

  it('parar encerra até o que ficou sem pai', async () => {
    const cwd = folderWith({ 'solta.js': LOOSE });
    const control = new AbortController();
    const outcome = await run(cwd, 'node solta.js', control.signal, () => control.abort());
    expect(outcome).toMatchObject({ code: null, tests: null });
    expect(await gone(cwd)).toBe(true);
  });

  it('parar antes de começar não roda nada', async () => {
    const cwd = folderWith();
    const control = new AbortController();
    const waiting = run(cwd, 'node -e "require(\'fs\').writeFileSync(\'rodou\', \'\')"', control.signal);
    // The folder of the report is still being made.
    control.abort(new Error('parado'));
    await expect(waiting).rejects.toThrow('parado');
    expect(existsSync(join(cwd, 'rodou'))).toBe(false);
  });

  it('terminar também', async () => {
    const cwd = folderWith({ 'solta.js': LOOSE.replace('process.argv[3]', 'true') });
    expect((await run(cwd, 'node solta.js')).code).toBe(0);
    expect(await gone(cwd)).toBe(true);
  });
});
