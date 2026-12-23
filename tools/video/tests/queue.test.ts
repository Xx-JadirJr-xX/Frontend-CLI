import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import type { Queue } from '@tool/shared/jobs';
import { conversion } from '@tool/main/convert/run';
import { Ffmpeg } from '@tool/main/ffmpeg/run';
import { setSuspended } from '@tool/main/ffmpeg/suspend';
import { fileName, Partials, publish } from '@tool/main/jobs/partial';
import { JobQueue, type JobSpec } from '@tool/main/jobs/queue';
import { infoOf, make, partialsIn, programs, settings, workFolder, workshop } from './samples';

const folder = workFolder();
const until = async (what: string, check: () => boolean) => {
  for (const limit = Date.now() + 20_000; !check(); await sleep(20)) if (Date.now() > limit) throw new Error(`Esperando: ${what}`);
};
const quick = (name: string, run: JobSpec['run'] = async () => ({ file: join(folder, name), size: 1 })): JobSpec => ({ kind: 'convert', name, detail: '', run });

/** Takes long to convert and little to make. */
const long = (() => {
  const file = join(folder, 'longo.mp4');
  make(['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=60', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', file]);
  return file;
})();
const slowJob = async (tools = workshop(folder)) => conversion(tools, { path: long, info: await infoOf(long), folder: null }, settings({ format: 'webm', quality: 'high' }));

describe('fila', () => {
  it('faz um de cada vez e continua depois de uma falha', async () => {
    const seen: string[] = [];
    let running = 0;
    const step = (name: string, fails = false) =>
      quick(name, async () => {
        expect((running += 1)).toBe(1);
        seen.push(name);
        await sleep(10);
        running -= 1;
        if (fails) throw new Error('não deu');
        return { file: join(folder, name), size: 5 };
      });
    const queue = new JobQueue(() => {});
    queue.add([step('a'), step('b', true), step('c')]);
    await until('todos', () => queue.pending === 0);
    expect(seen).toEqual(['a', 'b', 'c']);
    expect(queue.get().jobs.map(({ state, error }) => [state, error])).toEqual([['done', null], ['failed', 'não deu'], ['done', null]]);
    queue.retry(queue.get().jobs[1]!.id);
    await until('a nova tentativa', () => queue.pending === 0);
    expect(seen.at(-1)).toBe('b');
    queue.clear();
    expect(queue.get().jobs).toEqual([]);
  });

  it('pausada, não começa nada. Um que espera pode ser cancelado', async () => {
    const queue = new JobQueue(() => {});
    queue.pause();
    queue.add([quick('a'), quick('b')]);
    await sleep(50);
    expect(queue.get().jobs.map(({ state }) => state)).toEqual(['waiting', 'waiting']);
    queue.cancel(queue.get().jobs[0]!.id);
    queue.resume();
    await until('o segundo', () => queue.pending === 0);
    expect(queue.get().jobs.map(({ state }) => state)).toEqual(['cancelled', 'done']);
  });

  it('a pausa para o FFmpeg onde ele está, e ele continua dali', async () => {
    let last: Queue = { paused: false, jobs: [] };
    const queue = new JobQueue((state) => (last = state));
    queue.add([await slowJob()]);
    const progress = () => queue.get().jobs[0]!.progress;
    await until('o progresso', () => progress() > 0);
    await until('o tempo restante', () => last.jobs[0]!.remaining !== null);
    queue.pause();
    // What was already on its way arrives.
    await sleep(400);
    const held = progress();
    await sleep(1200);
    expect(progress()).toBe(held);
    expect(queue.get()).toMatchObject({ paused: true, jobs: [{ state: 'running' }] });
    queue.resume();
    await until('continuar', () => progress() > held);
    // Cancelled while paused, it does not stay there.
    queue.pause();
    queue.cancel(queue.get().jobs[0]!.id);
    await until('o cancelamento', () => queue.pending === 0);
    expect(queue.get().jobs[0]).toMatchObject({ state: 'cancelled', output: null });
    await until('a limpeza', () => partialsIn(folder).length === 0);
    expect(existsSync(join(folder, 'longo - convertido.webm'))).toBe(false);
  });

  it('ao sair, cancela tudo, não deixa processos nem arquivos', async () => {
    const ffmpeg = new Ffmpeg(programs);
    const queue = new JobQueue(() => {});
    queue.add([await slowJob({ ...workshop(folder), ffmpeg }), quick('depois')]);
    await until('o progresso', () => queue.get().jobs[0]!.progress > 0);
    const started = Date.now();
    await Promise.all([queue.stop(), ffmpeg.stop()]);
    // The program gives it three seconds.
    expect(Date.now() - started).toBeLessThan(2500);
    expect(queue.get().jobs.map(({ state }) => state)).toEqual(['cancelled', 'cancelled']);
    expect(partialsIn(folder)).toEqual([]);
    await expect(ffmpeg.run(['-version'])).rejects.toThrow('fechando');
  });
});

describe('processos', () => {
  it('suspende e retoma um processo pelo número dele', async () => {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => process.stdout.write("."), 20)'], { stdio: ['ignore', 'pipe', 'ignore'] });
    let ticks = 0;
    child.stdout.on('data', (chunk: Buffer) => (ticks += chunk.length));
    try {
      await until('começar', () => ticks > 5);
      expect(setSuspended(child.pid!, true)).toBe(true);
      await sleep(200);
      const held = ticks;
      await sleep(400);
      expect(ticks).toBe(held);
      expect(setSuspended(child.pid!, false)).toBe(true);
      await until('voltar', () => ticks > held);
    } finally {
      child.kill();
    }
    expect(setSuspended(0x7ffffff0, true)).toBe(false);
  });
});

describe('arquivos parciais', () => {
  it('uma queda deixa pastas que a próxima abertura apaga, e só elas', async () => {
    const list = join(folder, 'queda.json');
    const mine = join(folder, 'férias');
    mkdirSync(mine);
    const left = await new Partials(list).create(folder, 'férias');
    writeFileSync(join(left, 'saida.mp4'), 'metade');
    // Not a name this tool gives, whatever the list says.
    writeFileSync(list, JSON.stringify([...(JSON.parse(readFileSync(list, 'utf8')) as string[]), mine]));
    await new Partials(list).removeLeftovers();
    expect(existsSync(left)).toBe(false);
    expect(existsSync(mine)).toBe(true);
    expect(JSON.parse(readFileSync(list, 'utf8'))).toEqual([]);
  });

  it.each([
    ['', undefined],
    [' em um disco que não tem dois nomes para um arquivo', async () => Promise.reject(Object.assign(new Error('EPERM'), { code: 'EPERM' }))],
  ])('dá o próximo nome livre e não toca no que existe%s', async (where, giveName) => {
    const place = join(folder, `destino${where}`);
    mkdirSync(place);
    writeFileSync(join(place, 'a.mp4'), 'do usuário');
    for (const text of ['1', '2']) {
      const from = join(folder, `pronto-${text}`);
      writeFileSync(from, text);
      await publish(from, place, 'a', 'mp4', giveName);
      expect(existsSync(from)).toBe(false);
    }
    expect(readdirSync(place).sort()).toEqual(['a (2).mp4', 'a (3).mp4', 'a.mp4']);
    expect(readFileSync(join(place, 'a.mp4'), 'utf8')).toBe('do usuário');
    expect(readFileSync(join(place, 'a (3).mp4'), 'utf8')).toBe('2');
  });

  it('tira de um nome o que o Windows não aceita', () => {
    expect(fileName('Festa: 10/12 "final"?')).toBe('Festa 10 12 final');
    expect(fileName('con')).toBe('vídeo con');
    expect(fileName(' ... ')).toBe('vídeo');
  });
});

