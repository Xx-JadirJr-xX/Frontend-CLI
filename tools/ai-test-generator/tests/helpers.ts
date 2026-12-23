import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach } from 'vitest';
import type { ScenarioText } from '@tool/shared/scenario';

const made: string[] = [];
// A process that was stopped takes a moment to leave its folder.
afterEach(() => Promise.all(made.splice(0).map((folder) => rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))));

/** A folder with these files, removed after the test. */
export function folderWith(files: Record<string, string> = {}): string {
  const folder = mkdtempSync(join(tmpdir(), 'gerador de testes '));
  made.push(folder);
  for (const [path, content] of Object.entries(files)) put(folder, path, content);
  return folder;
}

export function put(folder: string, path: string, content: string): void {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), content);
}

export const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=Teste', '-c', 'user.email=teste@example.com', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });

export function repositoryWith(files: Record<string, string>): string {
  const folder = folderWith(files);
  git(folder, 'init', '-q');
  git(folder, 'add', '-A');
  git(folder, 'commit', '-qm', 'início');
  return folder;
}

export const scenarioWith = (changes: Partial<ScenarioText> = {}): ScenarioText => ({ title: 'Soma dois números', kind: 'happy', priority: 'high', setup: [], steps: ['Somar 1 e 2'], expected: 'O resultado é 3', references: [], ...changes });
