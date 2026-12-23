import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import { durationOf, mediaOf } from '@tool/shared/edit';
import type { OpenProject, Project, ProjectSummary } from '@tool/shared/project';
import { probe } from './ffmpeg/probe';
import type { Ffmpeg } from './ffmpeg/run';
import type { Known, Library } from './media/library';
import * as valid from './validation';

const file = z.object({ v: z.literal(1), project: valid.project, media: z.array(z.object({ id: valid.id, path: z.string().max(4096), info: valid.mediaInfo })).max(1000) });
type ProjectFile = z.infer<typeof file>;

/** One file for each project, with the cuts and where the videos are. The videos stay where they are. */
export class Projects {
  /** Saves of the same project never cross each other. */
  private writing: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly folder: string,
    private readonly library: Library,
    private readonly ffmpeg: Ffmpeg,
  ) {}

  async list(): Promise<ProjectSummary[]> {
    const names = await readdir(this.folder).catch(() => []);
    const projects = await Promise.all(
      names
        .filter((name) => name.endsWith('.json'))
        .map(async (name) => {
          try {
            const path = join(this.folder, name);
            const { project } = await this.read(path);
            return { id: project.id, name: project.name, updated: (await stat(path)).mtimeMs, clips: project.clips.length, duration: durationOf(project) };
          } catch {
            // A file that is not of this version, or that something else damaged. It stays where it is.
            return null;
          }
        }),
    );
    return projects.filter((project) => project !== null).sort((a, b) => b.updated - a.updated);
  }

  /** The files keep the ids they have in the project. One that is not there comes in `missing`. */
  async open(id: string): Promise<OpenProject> {
    const { project, media } = await this.read(this.pathOf(id));
    const missing: string[] = [];
    for (const known of media) {
      const found = await stat(known.path).catch(() => null);
      if (!found?.isFile()) missing.push(known.id);
      // Another program changed it, and it may be shorter now.
      else if (found.size !== known.info.size) known.info = await probe(this.ffmpeg, known.path).catch(() => (missing.push(known.id), known.info));
      this.library.set(known);
    }
    return { project, media: media.map(({ id: known }) => this.library.media(known)), missing };
  }

  save(project: Project): Promise<void> {
    const media = mediaOf(project).map((id): Known => this.library.get(id));
    return this.write({ v: 1, project, media });
  }

  /** `path` is where the user says that a file is now. Others that are missing are looked for next to it. */
  async relocate(id: string, media: string, path: string): Promise<OpenProject> {
    const saved = await this.read(this.pathOf(id));
    const { missing } = await this.open(id);
    const place = dirname(path);
    for (const known of saved.media) {
      const next = known.id === media ? path : missing.includes(known.id) ? join(place, basename(known.path)) : null;
      if (!next || (known.id !== media && !existsSync(next))) continue;
      const info = await probe(this.ffmpeg, next).catch((error: unknown) => {
        if (known.id === media) throw error;
        // Only has the same name. That one is still missing, and it does not get in the way of this one.
        return null;
      });
      if (!info) continue;
      const needed = Math.max(0, ...saved.project.clips.filter((clip) => clip.media === known.id).map(({ end }) => end));
      // A little less is what a copy made by another program may have.
      const fits = info.duration >= needed - 0.2 && (known.info.video === null || info.video !== null);
      if (fits) Object.assign(known, { path: next, info });
      else if (known.id === media) throw new Error('Este arquivo é mais curto que o original, ou não tem imagem. Escolha o mesmo vídeo que estava no projeto.');
    }
    await this.write(saved);
    return this.open(id);
  }

  pathOf(id: string): string {
    return join(this.folder, `${valid.id.parse(id)}.json`);
  }

  private async read(path: string): Promise<ProjectFile> {
    return file.parse(JSON.parse(await readFile(path, 'utf8')));
  }

  private write(content: ProjectFile): Promise<void> {
    const path = this.pathOf(content.project.id);
    const work = this.writing.then(async () => {
      await mkdir(this.folder, { recursive: true });
      await writeFile(`${path}.tmp`, JSON.stringify(content));
      await rename(`${path}.tmp`, path);
    });
    this.writing = work.catch(() => {});
    return work;
  }
}
