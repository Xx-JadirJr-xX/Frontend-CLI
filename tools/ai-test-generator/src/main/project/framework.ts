import { basename } from 'node:path';
import type { Framework } from '@tool/shared/suite';
import { projectFiles } from '.';
import { readProjectFile } from './files';
import { isTestFile } from './names';

export interface TestStyle extends Framework {
  /** How the code of a scenario goes in the name of its test. */
  naming: string;
}

const IN_TEXT = 'comece o nome do teste pelo código do cenário, como em "CT-12 recusa um cupom vencido"';
const inName = (example: string) => `coloque o código do cenário no nome da função de teste, como em ${example}`;

const NODE = '--test --test-reporter=spec --test-reporter-destination=stdout --test-reporter=junit --test-reporter-destination={relatorio} {arquivos}';

/** `npx --no-install` never downloads a program that the project does not have. */
const NODE_RUNNERS: { id: string; name: string; library: string; command: string }[] = [
  { id: 'vitest', name: 'Vitest', library: 'vitest', command: 'npx --no-install vitest run {arquivos} --reporter=default --reporter=json --outputFile.json={relatorio}' },
  { id: 'jest', name: 'Jest', library: 'jest', command: 'npx --no-install jest --json --outputFile={relatorio} --runTestsByPath {arquivos}' },
  // Playwright takes the place of its report from a variable, which this tool always sets.
  { id: 'playwright', name: 'Playwright', library: '@playwright/test', command: 'npx --no-install playwright test {arquivos} --reporter=line,junit' },
  { id: 'mocha', name: 'Mocha', library: 'mocha', command: 'npx --no-install mocha {arquivos} --reporter json --reporter-option output={relatorio}' },
];

interface Manifest {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const isWindows = process.platform === 'win32';

/** From the files at the root of the project. null when nothing there says how it is tested. */
export async function detectFramework(cwd: string): Promise<TestStyle | null> {
  const files = await projectFiles(cwd).catch(() => []);
  const atRoot = new Set(files.filter((file) => !file.includes('/')));
  const read = (file: string) => (atRoot.has(file) ? readProjectFile(cwd, file).catch(() => '') : Promise.resolve(''));

  /** The program that the project brings along. Through `sh`, for one that lost its permission to run. */
  const wrapped = (unix: string, windows: string) => (isWindows ? atRoot.has(windows) && `.\\${windows} test` : atRoot.has(unix) && `sh ./${unix} test`) || null;

  if (atRoot.has('package.json')) {
    const manifest = await read('package.json').then((text) => JSON.parse(text) as Manifest).catch((): Manifest => ({}));
    const libraries = { ...manifest.dependencies, ...manifest.devDependencies };
    const script = manifest.scripts?.test ?? '';
    const used = NODE_RUNNERS.filter(({ library }) => library in libraries);
    // With more than one, `npm test` says which is the main one.
    const runner = used.find(({ id }) => script.includes(id)) ?? used[0];
    if (runner && !/node\s[^&|]*--test\b/.test(script)) return { id: runner.id, name: runner.name, command: runner.command, naming: IN_TEXT };
    if (/--test\b/.test(script) || (!script && files.some((file) => /\.test\.[cm]?js$/.test(file)))) return { id: 'node', name: 'node:test', command: `node ${NODE}`, naming: IN_TEXT };
    if (script && !script.includes('no test specified')) return { id: 'npm', name: 'npm test', command: 'npm test', naming: IN_TEXT };
  }

  const python = (await Promise.all(['pyproject.toml', 'setup.cfg', 'tox.ini', 'requirements.txt', 'requirements-dev.txt'].map(read))).join('\n');
  if (atRoot.has('pytest.ini') || /pytest/.test(python) || files.some((file) => /^test_.*\.py$|^conftest\.py$/.test(basename(file)))) {
    return { id: 'pytest', name: 'pytest', command: `${isWindows ? 'python' : 'python3'} -m pytest {arquivos} --junitxml={relatorio}`, naming: inName('`def test_ct_12_recusa_cupom_vencido()`') };
  }
  if (atRoot.has('pom.xml')) return { id: 'maven', name: 'Maven', command: wrapped('mvnw', 'mvnw.cmd') ?? 'mvn test', naming: inName('`void ct12RecusaCupomVencido()`') };
  if (atRoot.has('build.gradle') || atRoot.has('build.gradle.kts')) {
    return { id: 'gradle', name: 'Gradle', command: wrapped('gradlew', 'gradlew.bat') ?? 'gradle test', naming: inName('`void ct12RecusaCupomVencido()`') };
  }
  if (files.some((file) => /\.(?:csproj|sln|slnx|fsproj|vbproj)$/i.test(file))) {
    return { id: 'dotnet', name: '.NET', command: 'dotnet test --logger trx --results-directory {pasta}', naming: inName('`public void CT12_RecusaCupomVencido()`') };
  }
  return null;
}

const partsInCommon = (a: string, b: string) => {
  const [one, other] = [a.toLowerCase().split(/[/._-]/), b.toLowerCase().split(/[/._-]/)];
  return one.filter((part) => other.includes(part)).length;
};

/** Tests that already exist, the ones closest to the target first. They show the style of the project. */
export async function exampleTests(cwd: string, near: string[], limit: number): Promise<string[]> {
  const tests = (await projectFiles(cwd)).filter((file) => isTestFile(file) && /\.(?:[cm]?[jt]sx?|py|java|kt|cs|fs|vb|rb|php|go|rs|scala|groovy|swift|dart)$/i.test(file));
  const closeness = (file: string) => Math.max(0, ...near.map((target) => partsInCommon(file, target)));
  return tests.map((file) => ({ file, score: closeness(file) })).sort((a, b) => b.score - a.score || a.file.length - b.file.length).slice(0, limit).map(({ file }) => file);
}
