import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import { FfmpegError } from './errors';
import { setSuspended } from './suspend';

const isWindows = process.platform === 'win32';
/** The file of one of the programs. */
export const programFile = (name: 'ffmpeg' | 'ffprobe') => (isWindows ? `${name}.exe` : name);

/**
 * Where the programs are. On Windows they come along: next to the code in a package, and one folder up
 * when built here. On Linux they are the ones of the system, which it keeps up to date.
 */
export function findPrograms(folder: string, path = process.env.PATH ?? ''): string {
  const places = isWindows ? [join(folder, '../ffmpeg'), join(folder, '../../ffmpeg')] : path.split(delimiter).filter((place) => isAbsolute(place));
  const place = places.find((candidate) => existsSync(join(candidate, programFile('ffmpeg'))) && existsSync(join(candidate, programFile('ffprobe'))));
  if (place) return place;
  throw new Error(isWindows ? 'O FFmpeg não veio junto com a ferramenta. Instale-a de novo pela Dev Workstation.' : 'A Vídeo usa o FFmpeg, que não está instalado. No terminal, rode: sudo apt install ffmpeg');
}

/** Holds back a group of processes and lets them go on. */
export class Gate {
  private readonly children = new Set<ChildProcess>();
  private waiting: (() => void)[] = [];
  private held = false;

  get closed(): boolean {
    return this.held;
  }

  close(): void {
    if (this.held) return;
    this.held = true;
    for (const { pid } of this.children) if (pid) setSuspended(pid, true);
  }

  open(): void {
    if (!this.held) return;
    this.held = false;
    for (const { pid } of this.children) if (pid) setSuspended(pid, false);
    this.waiting.splice(0).forEach((go) => go());
  }

  /** Until it is open. A cancelled job does not stay here. */
  passage(signal?: AbortSignal): Promise<void> {
    if (!this.held || signal?.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      this.waiting.push(resolve);
      signal?.addEventListener('abort', () => resolve(), { once: true });
    });
  }

  watch(child: ChildProcess): void {
    this.children.add(child);
    child.once('close', () => this.children.delete(child));
    if (this.held && child.pid) setSuspended(child.pid, true);
  }
}

export interface RunOptions {
  cwd?: string;
  signal?: AbortSignal;
  gate?: Gate;
  /** Seconds of the result that are ready. */
  onTime?: (seconds: number) => void;
}

/** At once: on Linux one that is suspended would never see a request to leave. */
const end = (child: ChildProcess) => child.kill('SIGKILL');

/** Enough to understand what went wrong, without keeping everything a damaged file makes FFmpeg say. */
const KEPT = 8_000;

export class Ffmpeg {
  private readonly children = new Set<ChildProcess>();
  private stopped = false;

  constructor(readonly folder: string) {}

  /** Runs FFmpeg to the end. Rejects with the reason of the signal if it is cancelled. */
  async run(args: string[], { onTime, ...options }: RunOptions = {}): Promise<void> {
    let line = '';
    await this.start('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', '-nostats', '-progress', 'pipe:1', '-y', ...args], options, (chunk) => {
      const lines = (line + chunk).split(/\r?\n/);
      line = lines.pop()!;
      for (const text of lines) {
        const time = /^out_time_us=(\d+)$/.exec(text);
        if (time) onTime?.(Number(time[1]) / 1_000_000);
      }
    });
  }

  /** The answer of FFprobe, as JSON. */
  async probe(args: string[], signal?: AbortSignal): Promise<unknown> {
    let text = '';
    await this.start('ffprobe', ['-hide_banner', '-v', 'error', '-of', 'json', ...args], { signal }, (chunk) => (text += chunk));
    return JSON.parse(text);
  }

  /** Ends everything that is running, and nothing starts after it. */
  async stop(): Promise<void> {
    this.stopped = true;
    await Promise.all(
      [...this.children].map(
        (child) =>
          new Promise<void>((resolve) => {
            child.once('close', () => resolve());
            end(child);
          }),
      ),
    );
  }

  private async start(program: 'ffmpeg' | 'ffprobe', args: string[], { cwd, signal, gate }: RunOptions, onText: (chunk: string) => void): Promise<void> {
    await gate?.passage(signal);
    signal?.throwIfAborted();
    if (this.stopped) throw new Error('A ferramenta está fechando.');
    // FFmpeg starts no process of its own, so ending it is enough. If this app dies Windows ends it too,
    // even one that is suspended. On Linux that has to be asked for, by a program that turns into it.
    const file = join(this.folder, programFile(program));
    const [command, ...all] = isWindows ? [file, ...args] : ['setpriv', '--pdeathsig', 'KILL', file, ...args];
    const child = spawn(command!, all, { ...(cwd && { cwd }), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    this.children.add(child);
    gate?.watch(child);
    const cancel = () => end(child);
    signal?.addEventListener('abort', cancel, { once: true });
    let said = '';
    child.stdout.setEncoding('utf8').on('data', onText);
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (said = (said + chunk).slice(-KEPT)));
    try {
      const code = await new Promise<number | null>((resolve, reject) => child.once('error', reject).once('close', resolve));
      signal?.throwIfAborted();
      if (code !== 0) throw new FfmpegError(said, code);
    } finally {
      signal?.removeEventListener('abort', cancel);
      this.children.delete(child);
    }
  }
}
