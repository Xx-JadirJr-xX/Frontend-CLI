import { randomUUID } from 'node:crypto';
import { basename, dirname } from 'node:path';
import { samePath } from './paths';
import type { AddedMedia, Media, MediaInfo } from '@tool/shared/media';
import { probe } from '../ffmpeg/probe';
import type { Ffmpeg } from '../ffmpeg/run';

export interface Known {
  id: string;
  path: string;
  info: MediaInfo;
}

const asMedia = ({ id, path, info }: Known): Media => ({ ...info, id, name: basename(path), folder: dirname(path) });

/** The files the user has chosen. Only these can be played, converted or used in a project. */
export class Library {
  private readonly files = new Map<string, Known>();

  constructor(private readonly ffmpeg: Ffmpeg) {}

  get(id: string): Known {
    const file = this.files.get(id);
    if (!file) throw new Error('Este arquivo não está mais aberto. Adicione-o de novo.');
    return file;
  }

  has(id: string): boolean {
    return this.files.has(id);
  }

  media(id: string): Media {
    return asMedia(this.get(id));
  }

  async add(paths: string[]): Promise<AddedMedia> {
    const result: AddedMedia = { added: [], refused: [] };
    for (const path of paths) {
      try {
        // Looked at again every time: it may have changed since.
        const info = await probe(this.ffmpeg, path);
        const known = [...this.files.values()].find((file) => samePath(file.path, path));
        result.added.push(asMedia(this.set({ id: known?.id ?? randomUUID(), path, info })));
      } catch (error) {
        result.refused.push({ name: basename(path), reason: error instanceof Error ? error.message : String(error) });
      }
    }
    return result;
  }

  /** For the files of a project, which keep their ids. */
  set(file: Known): Known {
    this.files.set(file.id, file);
    return file;
  }
}
