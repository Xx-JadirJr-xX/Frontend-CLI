import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isReady, type ProviderId } from '@platform/shared/provider';
import type { PermissionLevel, SessionSnapshot, TimelineItem } from '@platform/shared/session';
import { Attachments } from '@platform/main/attachments';
import { createWorktree } from '@tools/ia-desktop/main/workspace/worktrees';
import { conflictPrompt } from '@tools/ia-desktop/renderer/git/conflictPrompt';
import { handoffPrompt } from '@tools/ia-desktop/renderer/session/handoff';
import { CHEAP, cleanup, finish, manager, project, providers, snapshot, usage } from './harness';

const dirs: string[] = [];
const start = async (provider: ProviderId, permission: PermissionLevel, prompt: string) => {
  const cwd = project();
  dirs.push(cwd);
  const { id } = await manager.create({ provider, cwd, project: cwd, worktree: null, origin: null, attachments: [], prompt, settings: { ...CHEAP[provider], permission } });
  return { id, cwd };
};
const transcript = (id: string) => JSON.stringify(snapshot(id).items, null, 1);

/** A picture of a single colour, 64 pixels wide. */
function square(...colour: [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(64, 0);
  header.writeUInt32BE(64, 4);
  header.set([8, 2], 8);
  const row = Buffer.from([0, ...Array.from({ length: 64 }, () => colour).flat()]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: 64 }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

const ready: Partial<Record<ProviderId, boolean>> = {};
beforeAll(async () => {
  for (const id of ['claude', 'codex'] as const) ready[id] = isReady(await providers[id].checkEnvironment());
});
afterAll(async () => {
  await manager.dispose();
  Object.values(providers).forEach((provider) => provider.dispose());
  await new Promise((resolve) => setTimeout(resolve, 1500));
  dirs.forEach(cleanup);
});

const CREATE = 'Crie o arquivo ola.txt na pasta atual contendo exatamente a palavra oi. Depois responda só: pronto.';

describe.concurrent.each(['claude', 'codex'] as const)('%s', (provider) => {
  it('lista modelos', async ({ expect }) => {
    const models = await providers[provider].listModels();
    expect(models.map(({ id }) => id)).toContain(CHEAP[provider].model);
  });

  it('cria um arquivo depois da aprovação e informa os tokens', async (context) => {
    if (!ready[provider]) context.skip('CLI sem login');
    const { id, cwd } = await start(provider, 'ask', CREATE);
    const requests = await finish(id, () => ({ kind: 'decision', decision: 'allow' }));
    expect(requests.length, transcript(id)).toBeGreaterThan(0);
    expect(readFileSync(join(cwd, 'ola.txt'), 'utf8').trim()).toBe('oi');
    const { items, usage: tokens, nativeId } = snapshot(id);
    expect(items.some((item) => item.kind === 'assistant' && item.text)).toBe(true);
    expect(tokens!.input).toBeGreaterThan(tokens!.cached);
    expect(tokens!.contextWindow).toBeGreaterThan(tokens!.contextUsed!);
    expect(usage.some((record) => record.nativeId === nativeId)).toBe(true);
  });

  it('enxerga uma imagem anexada', async (context) => {
    if (!ready[provider]) context.skip('CLI sem login');
    const cwd = project();
    dirs.push(cwd);
    const image = await new Attachments(join(cwd, 'anexos')).addImage('cor.png', square(255, 140, 0));
    const prompt = 'Que cor tem esta imagem? Responda só a cor, sem usar ferramentas.';
    const settings = { ...CHEAP[provider], permission: 'plan' as const };
    const { id } = await manager.create({ provider, cwd, project: cwd, worktree: null, origin: null, attachments: [image], settings, prompt });
    await finish(id);
    expect(transcript(id)).toMatch(/laranja|amarel|dourad|âmbar|mostarda/i);
  });

  it('continua a conversa de outra IA sabendo o que foi combinado', async (context) => {
    if (!ready[provider]) context.skip('CLI sem login');
    const said: TimelineItem[] = [
      { kind: 'user', id: '1', text: 'Vamos criar um site. Não use a biblioteca Zeta, porque ela deu erro aqui.' },
      { kind: 'assistant', id: '2', text: 'Combinado. O nome do projeto fica sendo Jacarandá.' },
      { kind: 'user', id: '3', text: 'Certo. Por enquanto é só isso.' },
    ];
    const prompt = handoffPrompt({ provider: provider === 'claude' ? 'codex' : 'claude', worktree: null, plan: [], items: said } as unknown as SessionSnapshot, 'continue');
    const { id } = await start(provider, 'plan', prompt);
    await finish(id);
    await manager.send(id, 'Sem usar ferramentas, responda em uma linha: qual é o nome do projeto e qual biblioteca não devemos usar?');
    await finish(id);
    const last = snapshot(id).items.at(-1);
    expect(last).toMatchObject({ kind: 'assistant', text: expect.stringMatching(/jacarandá/i) });
    expect(last).toMatchObject({ text: expect.stringMatching(/zeta/i) });
  });

  it('não altera nada quando o usuário recusa', async (context) => {
    if (!ready[provider]) context.skip('CLI sem login');
    const { id, cwd } = await start(provider, 'ask', CREATE);
    const requests = await finish(id);
    expect(requests.length, transcript(id)).toBeGreaterThan(0);
    expect(existsSync(join(cwd, 'ola.txt'))).toBe(false);
  });

  it('edita sem perguntar no modo de edição', async (context) => {
    if (!ready[provider]) context.skip('CLI sem login');
    const { id, cwd } = await start(provider, 'edits', CREATE);
    const requests = await finish(id);
    expect(requests, transcript(id)).toEqual([]);
    expect(existsSync(join(cwd, 'ola.txt')), transcript(id)).toBe(true);
  });

  it('recebe a resposta de uma pergunta', async (context) => {
    if (!ready[provider]) context.skip('CLI sem login');
    const { id } = await start(
      provider,
      'plan',
      'Use sua ferramenta de perguntas ao usuário para me perguntar qual cor prefiro, com as opções Azul e Verde. Depois diga a cor escolhida em uma frase, sem fazer plano nenhum.',
    );
    const requests = await finish(id, (request) =>
      request.kind === 'question'
        ? { kind: 'answers', answers: { [request.questions[0]!.id]: ['Verde'] } }
        : { kind: 'decision', decision: 'deny' },
    );
    expect(requests[0], transcript(id)).toMatchObject({ kind: 'question' });
    expect(transcript(id)).toMatch(/verde/i);
  });

  it('aparece no histórico e continua depois de fechada', async (context) => {
    if (!ready[provider]) context.skip('CLI sem login');
    const { id, cwd } = await start(provider, 'plan', 'Guarde a palavra abacaxi. Responda só: guardei. Não use ferramentas.');
    await finish(id);
    const { nativeId, settings, usage: before } = snapshot(id);
    await manager.close(id);
    const entry = (await providers[provider].listHistory(cwd)).find((item) => item.nativeId === nativeId);
    expect(entry, 'conversa ausente do histórico').toBeDefined();
    const reopened = await manager.openHistory({ provider, cwd, project: cwd, worktree: null, settings, title: entry!.title, nativeId: nativeId! });
    expect(reopened.items.map(({ kind }) => kind)).toEqual(expect.arrayContaining(['user', 'assistant']));
    await manager.send(reopened.id, 'Qual palavra eu pedi para guardar? Responda só a palavra.');
    await finish(reopened.id);
    expect(snapshot(reopened.id).items.at(-1)).toMatchObject({ kind: 'assistant', text: expect.stringMatching(/abacaxi/i) });
    // Totals keep growing, so storing the latest report never loses the earlier part.
    expect(snapshot(reopened.id).usage!.input).toBeGreaterThan(before!.input);
  });

  it('duas conversas editam o mesmo arquivo, cada uma em sua cópia', async (context) => {
    if (!ready[provider]) context.skip('CLI sem login');
    const cwd = project();
    dirs.push(cwd, `${cwd}-copias`);
    writeFileSync(join(cwd, 'cor.txt'), 'vazio\n');
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd });
    git('add', '-A');
    git('commit', '-qm', 'x');
    const run = async (color: string) => {
      const worktree = await createWorktree(cwd, color, `${cwd}-copias`);
      const settings = { ...CHEAP[provider], permission: 'edits' as const };
      const prompt = `Troque o conteúdo de cor.txt pela palavra ${color}. Responda só: pronto.`;
      const { id } = await manager.create({ provider, cwd: worktree.cwd, project: cwd, worktree, origin: null, attachments: [], settings, prompt });
      await finish(id);
      return readFileSync(join(worktree.cwd, 'cor.txt'), 'utf8').trim();
    };
    expect(await Promise.all([run('azul'), run('verde')])).toEqual(['azul', 'verde']);
    expect(readFileSync(join(cwd, 'cor.txt'), 'utf8')).toBe('vazio\n');
  });

  it('resolve um conflito do Git sem concluir a operação', async (context) => {
    if (!ready[provider]) context.skip('CLI sem login');
    const cwd = project();
    dirs.push(cwd);
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'pipe' }).toString().trim();
    const save = (message: string, list: string) => {
      writeFileSync(join(cwd, 'cores.js'), `export const cores = [${list}];\n`);
      git('add', '-A');
      git('commit', '-qm', message);
    };
    save('início', "'azul'");
    git('switch', '-qc', 'tema');
    save('Adiciona verde', "'azul', 'verde'");
    git('switch', '-q', '-');
    save('Adiciona roxo', "'azul', 'roxo'");
    const head = git('rev-parse', 'HEAD');
    expect(() => git('merge', 'tema')).toThrow();
    const prompt = conflictPrompt({ operation: 'merge', conflicts: [{ path: 'cores.js', ours: true, theirs: true }] });
    const settings = { ...CHEAP[provider], permission: 'edits' as const };
    const { id } = await manager.create({ provider, cwd, project: cwd, worktree: null, origin: null, attachments: [], settings, prompt });
    await finish(id);
    const text = readFileSync(join(cwd, 'cores.js'), 'utf8');
    expect(text, transcript(id)).not.toMatch(/<<<<<<<|=======|>>>>>>>/);
    expect(text).toMatch(/verde/);
    expect(text).toMatch(/roxo/);
    // Concluding is up to the user.
    expect(git('rev-parse', 'HEAD')).toBe(head);
    expect(git('ls-files', '--unmerged')).not.toBe('');
  });

  it('interrompe e aceita uma nova mensagem', async (context) => {
    if (!ready[provider]) context.skip('CLI sem login');
    const { id } = await start(provider, 'plan', 'Escreva os números de 1 a 2000 por extenso, um por linha, sem usar ferramentas.');
    await context.expect.poll(() => snapshot(id).items.some((item) => item.kind === 'assistant' && item.text.length > 40), { timeout: 60_000 }).toBe(true);
    await manager.interrupt(id);
    await finish(id);
    await manager.send(id, 'Responda só: certo');
    await finish(id);
    expect(snapshot(id).closed).toBe(false);
    expect(snapshot(id).items.at(-1)).toMatchObject({ kind: 'assistant', text: expect.stringMatching(/certo/i) });
  });
});
