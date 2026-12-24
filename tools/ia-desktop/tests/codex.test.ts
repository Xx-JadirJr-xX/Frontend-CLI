import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { policyFor } from '@platform/main/providers/codex';
import { mapFiles, mapItem, mapLimits, mapUsage, unwrapCommand } from '@platform/main/providers/codex/mapper';
import { mapRequest } from '@platform/main/providers/codex/requests';
import { Store } from '@tool/main/store';
import { answer, isWebUrl, newSession } from '@tool/main/validation';

describe('itens do Codex', () => {
  it('mostra o comando sem o shell que o envolve', () => {
    expect(unwrapCommand(`"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command 'Get-Content a.txt'`)).toBe('Get-Content a.txt');
    expect(unwrapCommand(`/bin/bash -lc "npm test"`)).toBe('npm test');
    expect(unwrapCommand('git status')).toBe('git status');
  });

  it('transforma o conteúdo de um arquivo novo em diff', () => {
    expect(mapFiles([{ path: 'a', kind: { type: 'add' }, diff: 'um\ndois\n' }])[0]!.diff).toBe('@@\n+um\n+dois');
    expect(mapFiles([{ path: 'a', kind: { type: 'update' }, diff: '@@ -1 +1 @@\n-a\n+b' }])[0]!.diff).toContain('@@ -1');
  });

  it('um comando com código de saída diferente de zero falhou', () => {
    const item = { type: 'commandExecution', id: '1', command: 'x', status: 'completed', aggregatedOutput: 'erro', exitCode: 1 } as const;
    expect(mapItem(item)).toMatchObject({ status: 'failed', output: 'erro' });
  });

  it('usa a última chamada para medir o contexto', () => {
    const tokens = (totalTokens: number) => ({ totalTokens, inputTokens: 90, cachedInputTokens: 40, outputTokens: 10 });
    expect(mapUsage({ total: tokens(500), last: tokens(100), modelContextWindow: 1000 })).toMatchObject({ input: 90, cached: 40, contextUsed: 100, costUsd: null });
  });

  it('nomeia os limites pela duração', () => {
    const limits = { limitName: null, primary: { usedPercent: 12.4, windowDurationMins: 300, resetsAt: 1 }, secondary: { usedPercent: 5, windowDurationMins: 10080, resetsAt: null } };
    expect(mapLimits(limits).map(({ label, usedPercent }) => [label, usedPercent])).toEqual([['5 horas', 12], ['7 dias', 5]]);
  });
});

describe('pedidos do Codex', () => {
  const request = (method: string, params = {}) => mapRequest('1', method, params, () => []);

  it('traduz cada decisão para o protocolo', () => {
    const { respond } = request('item/commandExecution/requestApproval', { command: 'ls' })!;
    expect((['allow', 'allow-session', 'deny'] as const).map((decision) => respond({ kind: 'decision', decision }))).toEqual([
      { decision: 'accept' }, { decision: 'acceptForSession' }, { decision: 'decline' },
    ]);
  });

  it('mostra tudo o que a aprovação libera', () => {
    const { request: shown } = request('item/commandExecution/requestApproval', {
      networkApprovalContext: { host: 'registry.npmjs.org', protocol: 'https' },
      additionalPermissions: { network: null, fileSystem: { read: null, write: ['C:\\fora'] } },
    })!;
    expect(shown).toMatchObject({ command: '', grants: ['Conexão https com registry.npmjs.org', 'Escrita em C:\\fora'] });
  });

  it('oferece só as decisões que o Codex aceita', () => {
    const { request: shown, respond } = request('item/commandExecution/requestApproval', { command: 'ls', availableDecisions: ['accept', 'cancel'] })!;
    expect(shown).toMatchObject({ decisions: ['allow', 'deny'] });
    expect(respond({ kind: 'decision', decision: 'deny' })).toEqual({ decision: 'cancel' });
  });

  it('recusar uma permissão adicional não concede nada', () => {
    const { respond } = request('item/permissions/requestApproval', { permissions: { network: { enabled: true }, fileSystem: null } })!;
    expect(respond({ kind: 'decision', decision: 'deny' })).toEqual({ permissions: {}, scope: 'turn' });
    expect(respond({ kind: 'decision', decision: 'allow' })).toEqual({ permissions: { network: { enabled: true } }, scope: 'turn' });
  });

  it('responde perguntas pelo identificador', () => {
    const questions = [{ id: 'cor', header: '', question: 'Cor?', isOther: false, isSecret: false, options: null }];
    const entry = request('item/tool/requestUserInput', { questions })!;
    expect(entry.request).toMatchObject({ questions: [{ allowOther: true }] });
    expect(entry.respond({ kind: 'answers', answers: { cor: ['Azul'] } })).toEqual({ answers: { cor: { answers: ['Azul'] } } });
  });

  it('não aceita o que não sabe exibir', () => {
    expect(request('mcpServer/elicitation/request', { mode: 'form', requestedSchema: { properties: { nome: {} } } })).toBeNull();
    expect(request('algo/novo')).toBeNull();
  });

  it('só o modo de edição libera escrita', () => {
    expect(policyFor('ask').sandbox).toBe('read-only');
    expect(policyFor('plan').sandbox).toBe('read-only');
    expect(policyFor('edits').sandbox).toBe('workspace-write');
  });
});

describe('Store', () => {
  let dir: string;
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'ia-desktop-db-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('entrega à lista comum as pastas que já eram confiáveis', () => {
    const file = join(dir, 'app.db');
    const before = new DatabaseSync(file);
    new Store(file).close();
    before.exec("INSERT INTO trusted_folders VALUES ('c:\\loja', 1), ('c:\\antiga', 1); INSERT INTO projects VALUES ('C:\\Loja', 7), ('C:\\Outra', 9);");
    before.close();
    const store = new Store(file);
    expect(store.trustedFolders()).toEqual([
      // Only Windows takes the two names for the same folder.
      ...(process.platform === 'win32' ? [{ path: 'C:\\Loja', usedAt: 7 }] : []),
      { path: 'c:\\antiga', usedAt: 0 },
      { path: 'c:\\loja', usedAt: 0 },
    ]);
    store.close();
  });
});

describe('validação', () => {
  it('recusa entradas fora do contrato', () => {
    const session = { provider: 'codex', cwd: 'C:\\p', prompt: 'oi', attachments: [], isolate: false, origin: null, settings: { model: null, effort: null, permission: 'ask' } };
    expect(newSession.safeParse(session).success).toBe(true);
    expect(newSession.safeParse({ ...session, settings: { ...session.settings, permission: 'bypass' } }).success).toBe(false);
    expect(newSession.safeParse({ ...session, prompt: '  ' }).success).toBe(false);
    expect(answer.safeParse({ kind: 'decision', decision: 'sempre' }).success).toBe(false);
  });

  it('só abre endereços da web', () => {
    expect(isWebUrl('https://exemplo.com')).toBe(true);
    expect(isWebUrl('file:///C:/Windows/system32/calc.exe')).toBe(false);
    expect(isWebUrl('javascript:alert(1)')).toBe(false);
  });
});
