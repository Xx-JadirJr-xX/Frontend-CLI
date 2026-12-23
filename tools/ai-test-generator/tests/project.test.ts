import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { projectFiles, readSnippet, searchFiles } from '@tool/main/project';
import { checkNewPath, currentContent, readProjectFile, writeProposed } from '@tool/main/project/files';
import { detectFramework, exampleTests } from '@tool/main/project/framework';
import { diffOf, isRepository, listChanges } from '@tool/main/project/git';
import { isSecretFile, isTestFile } from '@tool/main/project/names';
import { checkReferences } from '@tool/main/project/references';
import { folderWith, git, put, repositoryWith } from './helpers';

/** A folder link, which needs no special rights on Windows. */
const junction = (target: string, place: string) => symlinkSync(target, place, 'junction');

describe('gravar um teste', () => {
  it('cria o arquivo e as pastas, e recusa se ele apareceu depois', () => {
    const cwd = folderWith();
    expect(currentContent(cwd, 'tests/novo/a.test.js')).toBeNull();
    writeProposed(cwd, 'tests/novo/a.test.js', null, 'um');
    expect(readFileSync(join(cwd, 'tests/novo/a.test.js'), 'utf8')).toBe('um');
    expect(() => writeProposed(cwd, 'tests/novo/a.test.js', null, 'dois')).toThrow('mudou no disco');
    expect(readFileSync(join(cwd, 'tests/novo/a.test.js'), 'utf8')).toBe('um');
  });

  it('altera um teste que está como foi visto, e só ele', () => {
    const cwd = folderWith({ 'tests/a.test.js': 'antes', 'src/a.js': 'código' });
    writeProposed(cwd, 'tests/a.test.js', 'antes', 'depois');
    expect(readFileSync(join(cwd, 'tests/a.test.js'), 'utf8')).toBe('depois');
    expect(() => writeProposed(cwd, 'tests/a.test.js', 'antes', 'outro')).toThrow('mudou no disco');
    expect(() => writeProposed(cwd, 'src/a.js', 'código', 'x')).toThrow('não é um teste');
    expect(readFileSync(join(cwd, 'src/a.js'), 'utf8')).toBe('código');
  });

  it('não sai do projeto por um link', async () => {
    const outside = folderWith({ 'tests/segredo.test.js': 'de fora' });
    const cwd = folderWith({ 'src/a.js': 'x', '.oculta/x.js': '' });
    junction(outside, join(cwd, 'atalho'));
    junction(join(cwd, '.oculta'), join(cwd, 'visivel'));
    junction(join(cwd, 'src'), join(cwd, 'tests'));
    expect(() => writeProposed(cwd, 'atalho/novo.test.js', null, 'x')).toThrow('fora da pasta');
    expect(() => writeProposed(cwd, 'atalho/tests/segredo.test.js', 'de fora', 'x')).toThrow('fora da pasta');
    expect(() => writeProposed(cwd, 'visivel/novo.test.js', null, 'x')).toThrow('ocultos');
    // The link is called tests, but the code of the project is what is there.
    expect(() => writeProposed(cwd, 'tests/a.js', 'x', 'y')).toThrow('não é um teste');
    await expect(readProjectFile(cwd, 'atalho/tests/segredo.test.js')).rejects.toThrow('fora da pasta');
    expect(readFileSync(join(outside, 'tests/segredo.test.js'), 'utf8')).toBe('de fora');
    expect(existsSync(join(outside, 'novo.test.js'))).toBe(false);
  });

  it('não segue um link que não leva a lugar nenhum', () => {
    const cwd = folderWith();
    const gone = join(folderWith(), 'depois');
    mkdirSync(gone);
    junction(gone, join(cwd, 'tests'));
    rmSync(gone, { recursive: true });
    // Making the folder it points to would write outside.
    expect(() => writeProposed(cwd, 'tests/a.test.js', null, 'x')).toThrow('não leva a lugar nenhum');
    expect(existsSync(gone)).toBe(false);
  });

  it('não grava em arquivo que não é UTF-8, nem em pasta', () => {
    const cwd = folderWith({ 'tests/a.test.js': '', 'tests/pasta.test.js/x': '' });
    linkSync(join(cwd, 'tests/a.test.js'), join(cwd, 'tests/b.test.js'));
    expect(currentContent(cwd, 'tests/b.test.js')).toBe('');
    expect(() => currentContent(cwd, 'tests/pasta.test.js')).toThrow('não é um arquivo');
    put(cwd, 'tests/c.test.js', Buffer.from([0x61, 0xe7]) as unknown as string);
    expect(() => currentContent(cwd, 'tests/c.test.js')).toThrow('UTF-8');
  });

  it.each(['../fora.test.js', 'a/../../b.js', 'C:\\x.js', '/etc/x', '.git/hooks/x', 'a/.env', 'node_modules/x/a.js', 'NODE_MODULES/x.js', 'a.js:fluxo', 'con.js', 'a/aux', 'a./b.js', 'x%PATH%.js', '', '.', 'a/b?.js'])('recusa o nome %j', (path) => {
    expect(checkNewPath(path)).toHaveProperty('problem');
  });

  it('aceita e arruma um nome normal', () => {
    expect(checkNewPath('.\\tests\\çã o.test.ts')).toEqual({ path: 'tests/çã o.test.ts' });
  });
});

describe('arquivos do projeto', () => {
  it('segue o .gitignore e esconde os que guardam chaves', async () => {
    const cwd = repositoryWith({ '.gitignore': 'saida/', 'src/frete.js': '1', '.env': 'CHAVE=1', '.env.example': '', 'saida/x.js': '' });
    put(cwd, 'src/novo é.js', '');
    expect(await projectFiles(cwd)).toEqual(expect.arrayContaining(['src/frete.js', 'src/novo é.js', '.env.example']));
    expect(await projectFiles(cwd)).not.toEqual(expect.arrayContaining(['.env']));
    expect((await projectFiles(cwd)).join()).not.toContain('saida');
    expect((await searchFiles(cwd, 'frt'))[0]).toBe('src/frete.js');
  });

  it('funciona fora do Git, sem as pastas que não são do usuário', async () => {
    const cwd = folderWith({ 'a.py': '', 'node_modules/x/i.js': '', '.venv/b.py': '', 'pacote/c.py': '' });
    expect(await isRepository(cwd)).toBe(false);
    expect(await projectFiles(cwd)).toEqual(['a.py', 'pacote/c.py']);
  });

  it('sabe o que mudou desde o último commit', async () => {
    const cwd = repositoryWith({ 'a.js': 'um\n', 'b.js': 'x\n', 'sub/c.js': 'x\n' });
    put(cwd, 'a.js', 'dois\n');
    git(cwd, 'rm', '-q', 'b.js');
    put(cwd, 'sub/[1].js', 'novo\n');
    put(cwd, 'chave.pem', 'x');
    expect(await listChanges(cwd)).toEqual([
      { path: 'a.js', kind: 'update', secret: false },
      { path: 'b.js', kind: 'delete', secret: false },
      { path: 'chave.pem', kind: 'add', secret: true },
      { path: 'sub/[1].js', kind: 'add', secret: false },
    ]);
    expect(await diffOf(cwd, ['a.js', 'b.js'])).toMatch(/-um\n\+dois[\s\S]*--- a\/b\.js/);
    // In a folder inside the repository, everything is about that folder.
    expect((await listChanges(join(cwd, 'sub'))).map(({ path }) => path)).toEqual(['[1].js']);
  });

  it('funciona antes do primeiro commit', async () => {
    const cwd = folderWith({ 'a.js': '1' });
    git(cwd, 'init', '-q');
    expect(await listChanges(cwd)).toEqual([{ path: 'a.js', kind: 'add', secret: false }]);
    git(cwd, 'add', '-A');
    expect(await listChanges(cwd)).toEqual([{ path: 'a.js', kind: 'add', secret: false }]);
  });

  it('não abre um arquivo que guarda chaves, por nenhum caminho', async () => {
    const cwd = folderWith({ '.env': 'CHAVE=1', 'sub/secrets.json': '{}', 'tests/secrets.json': '{}' });
    junction(join(cwd, 'sub'), join(cwd, 'atalho'));
    for (const path of ['.env', 'sub/../.env', 'sub\\..\\.ENV', '.env::$DATA', 'atalho/secrets.json']) await expect(readSnippet(cwd, path, 1), path).rejects.toThrow();
    expect(() => currentContent(cwd, 'tests/secrets.json')).toThrow('chaves');
    expect(await checkReferences(cwd, null, [{ file: '.env', line: 1, quote: '' }])).toMatchObject([{ state: 'secret' }]);
  });

  it('mostra as linhas em volta', async () => {
    const cwd = folderWith({ 'a.js': Array.from({ length: 30 }, (_, index) => `linha ${index + 1}`).join('\n') });
    expect(await readSnippet(cwd, 'a.js', 20)).toMatchObject({ first: 14, lines: expect.arrayContaining(['linha 20']) });
    expect((await readSnippet(cwd, 'a.js', 999)).lines).toContain('linha 30');
    expect((await readSnippet(cwd, 'a.js', null)).first).toBe(1);
  });

  it.each(['.env', 'a/.env.local', 'x/id_rsa', 'cert.PFX', '.npmrc', 'config/secrets.yml'])('%s guarda chaves', (path) => expect(isSecretFile(path)).toBe(true));
  it.each(['.env.example', 'src/chave.ts', 'keys.js', 'monkey'])('%s não guarda chaves', (path) => expect(isSecretFile(path)).toBe(false));
  it.each(['tests/a.py', 'src/a.test.ts', 'src/a_test.go', 'test_a.py', 'src/FreteTest.java', 'Loja.Tests/Frete.cs', 'src/__tests__/a.js'])('%s é teste', (path) => expect(isTestFile(path)).toBe(true));
  it.each(['src/a.ts', 'contest.js', 'src/latest.ts', 'src/Testing.java', 'package.json'])('%s não é teste', (path) => expect(isTestFile(path)).toBe(false));
});

describe('como o projeto testa', () => {
  const manifest = (value: object) => ({ 'package.json': JSON.stringify(value) });
  it.each([
    ['vitest', manifest({ devDependencies: { vitest: '1' } })],
    ['jest', manifest({ devDependencies: { jest: '1' }, scripts: { test: 'jest' } })],
    ['jest', manifest({ devDependencies: { jest: '1', '@playwright/test': '1', vitest: '1' }, scripts: { test: 'jest --ci' } })],
    ['mocha', manifest({ devDependencies: { mocha: '1' } })],
    ['node', manifest({ scripts: { test: 'node --test tests' } })],
    ['node', { ...manifest({}), 'a.test.mjs': '' }],
    ['npm', manifest({ scripts: { test: 'tap' } })],
    ['pytest', { 'requirements.txt': 'pytest==8' }],
    ['pytest', { 'pacote/test_a.py': '' }],
    ['maven', { 'pom.xml': '' }],
    ['gradle', { 'build.gradle.kts': '' }],
    ['dotnet', { 'Loja/Loja.csproj': '' }],
  ])('reconhece %s', async (id, files) => expect((await detectFramework(folderWith(files as Record<string, string>)))?.id).toBe(id));

  it('não inventa', async () => {
    expect(await detectFramework(folderWith({ 'leia.md': '' }))).toBeNull();
    expect(await detectFramework(folderWith(manifest({ scripts: { test: 'echo "Error: no test specified" && exit 1' } })))).toBeNull();
    expect(await detectFramework(folderWith({ 'package.json': '{ quebrado' }))).toBeNull();
  });

  it('escolhe como exemplo o teste mais próximo do alvo', async () => {
    const cwd = folderWith({ 'tests/a.test.js': '', 'tests/frete.test.js': '', 'tests/dados.json': '', 'src/frete.js': '' });
    expect(await exampleTests(cwd, ['src/frete.js'], 1)).toEqual(['tests/frete.test.js']);
    expect(await exampleTests(cwd, [], 9)).toHaveLength(2);
  });
});

it('confere cada referência com o projeto de agora', async () => {
  const cwd = folderWith({ 'a.js': 'um\ndois\n  tres( x )\nquatro\ndois' });
  const at = (line: number | null, quote = '', file: string | null = 'a.js') => ({ file, line, quote });
  const checked = await checkReferences(cwd, 'O frete é  grátis\nacima de R$ 100.', [
    at(2, 'dois'), at(1, 'tres( x )'), at(4, 'dois'), at(2, 'cinco'), at(99), at(99, 'seis'), at(null, 'quatro'), at(1, '', 'sumiu.js'), at(1, '', '../fora.js'), at(null, 'frete é grátis acima', null), at(null, 'frete pago', null),
  ]);
  expect(checked.map(({ state, line }) => `${state}:${line}`)).toEqual(['found:2', 'moved:3', 'moved:5', 'changed:2', 'no-line:99', 'no-line:99', 'found:4', 'no-file:1', 'no-file:1', 'found:null', 'no-requirement:null']);
});
