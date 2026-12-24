import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rename } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { addClips, emptyProject } from '@tool/shared/edit';
import { patiently, writeWhole } from '@tool/main/files';
import { Partials } from '@tool/main/jobs/partial';
import { Library } from '@tool/main/media/library';
import { Projects } from '@tool/main/projects';
import { ffmpeg, sample, workFolder } from './samples';

const folder = workFolder();
const problem = (code: string) => Object.assign(new Error(`${code}: operation not permitted, rename`), { code });
/** Another program has the file for the first `times`. */
const held = (times: number, code = 'EPERM') => {
  const calls = { count: 0 };
  const move: typeof rename = async (from, to) => {
    if ((calls.count += 1) <= times) throw problem(code);
    await rename(from, to);
  };
  return { calls, move };
};

describe('gravar um arquivo que outro programa segura', () => {
  it.each(['EPERM', 'EACCES', 'EBUSY'])('tenta de novo até o Windows soltar (%s)', async (code) => {
    const file = join(folder, `${code}.json`);
    writeFileSync(file, 'antes');
    const { calls, move } = held(3, code);
    await writeWhole(file, 'depois', move);
    expect(calls.count).toBe(4);
    expect(readFileSync(file, 'utf8')).toBe('depois');
  });

  it('desiste quando não solta, sem estragar o que havia nem deixar sobras', async () => {
    const file = join(folder, 'preso.json');
    writeFileSync(file, 'antes');
    const { calls, move } = held(Infinity);
    await expect(writeWhole(file, 'depois', move)).rejects.toThrow('O sistema não deixou gravar');
    expect(calls.count).toBeGreaterThan(5);
    expect(readFileSync(file, 'utf8')).toBe('antes');
    expect(existsSync(`${file}.tmp`)).toBe(false);
    // The next one is not held back by it.
    await writeWhole(file, 'agora sim');
    expect(readFileSync(file, 'utf8')).toBe('agora sim');
  });

  it('não insiste em outros erros', async () => {
    const action = vi.fn(async () => Promise.reject(problem('ENOSPC')));
    await expect(patiently(action)).rejects.toThrow('ENOSPC');
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('muitas gravações do mesmo arquivo ao mesmo tempo deixam a última, inteira', async () => {
    const file = join(folder, 'muitas.json');
    await Promise.all(Array.from({ length: 30 }, (_, index) => writeWhole(file, String(index).repeat(1000))));
    expect(readFileSync(file, 'utf8')).toBe('29'.repeat(1000));
  });
});

describe('quem grava', () => {
  it('um projeto é salvo depois da espera, e o anterior fica se não der', async () => {
    const library = new Library(ffmpeg);
    const { added } = await library.add([sample(join(folder, 'v.mp4'), { seconds: 0.5 })]);
    const project = addClips(emptyProject('primeiro'), added);
    const place = join(folder, 'projetos');
    await new Projects(place, library, ffmpeg, held(3).move).save(project);
    expect((await new Projects(place, library, ffmpeg).open(project.id)).project.name).toBe('primeiro');
    await expect(new Projects(place, library, ffmpeg, held(Infinity).move).save({ ...project, name: 'segundo' })).rejects.toThrow('O sistema não deixou gravar');
    expect(await new Projects(place, library, ffmpeg).list()).toMatchObject([{ name: 'primeiro' }]);
    expect(readdirSync(place)).toHaveLength(1);
  });

  it('um vídeo não deixa de ser feito porque a lista de pastas parciais não foi gravada', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const partials = new Partials(join(folder, 'lista.json'), held(Infinity).move);
    const work = await partials.create(folder, 'v');
    expect(existsSync(work)).toBe(true);
    await partials.remove(work);
    expect(existsSync(work)).toBe(false);
  });
});
