import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentContent } from '@platform/shared/agent';
import { fence } from '@platform/main/reply';
import { DATA_MARK, type Outcome } from '@tool/shared/review';
import type { AppAction, AppInput } from '../agent/actions';
import { safeEnv, wholePath } from './commands';
import { Driver, type DriverSetup } from './driver';
import { inside, listFiles, readText, tail, writeText } from './files';

export interface StepMark {
  step: number;
  status: Outcome;
  note: string;
}

export interface SceneSetup {
  /** The command that opens the application. */
  run: string;
  folder: string;
  pictures: string;
  logs: string;
  prefix: string;
  /** Where the folder of data of each scene is made. */
  work: string;
  onStep(mark: StepMark): void;
  onAction(name: string): void;
  /** For the tests, that drive nothing. */
  open?: (setup: DriverSetup, env: Record<string, string>) => Pick<Driver, 'ask' | 'close' | 'disturbed'>;
}

/** The names of the pictures of a scenario, in the order that they were taken. */
export const picturesOf = (folder: string, prefix: string) => readdirSync(folder).filter((name) => name.startsWith(prefix) && name.endsWith('.png')).sort();

/** One time that the application is used, by one conversation, from the beginning and with data of its own. */
export class Scene {
  readonly data: string;
  private driver: Pick<Driver, 'ask' | 'close' | 'disturbed'> | null = null;
  private over = false;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly setup: SceneSetup) {
    // What was left by an attempt that is being done again proves nothing.
    for (const name of picturesOf(setup.pictures, setup.prefix)) rmSync(join(setup.pictures, name));
    this.data = join(setup.work, `${setup.prefix}${randomUUID().slice(0, 4)}`);
    mkdirSync(this.data, { recursive: true });
  }

  get disturbed(): boolean {
    return this.driver?.disturbed ?? false;
  }

  /** The CLIs of the AIs too: the application cannot change how they are set up, nor use the plan of the user. */
  private env(): Record<string, string> {
    const places = { APPDATA: 'Roaming', LOCALAPPDATA: 'Local', USERPROFILE: 'Usuario', HOME: 'Usuario', CLAUDE_CONFIG_DIR: 'Usuario/.claude', CODEX_HOME: 'Usuario/.codex' };
    const own = Object.fromEntries(
      Object.entries(places).map(([name, folder]) => {
        const path = join(this.data, folder);
        mkdirSync(path, { recursive: true });
        return [name, path];
      }),
    );
    // Windows does not tell capital letters apart in these names, and an object does.
    const rest = Object.entries(safeEnv()).filter(([name]) => !Object.hasOwn(own, name.toUpperCase()));
    return { ...Object.fromEntries(rest), ...own };
  }

  private use(): Pick<Driver, 'ask' | 'close' | 'disturbed'> {
    if (this.driver) return this.driver;
    const { run, folder, pictures, logs, prefix, open = (setup, env) => new Driver(setup, env) } = this.setup;
    return (this.driver = open({ run: wholePath(run, folder).replaceAll(DATA_MARK, this.data), folder, pictures, logs, prefix }, this.env()));
  }

  /** One at a time, as with one pair of hands. */
  act(name: AppAction, input: unknown): Promise<AgentContent[]> {
    const next = this.queue.then(() => {
      if (this.over) throw new Error('Este teste já terminou.');
      this.setup.onAction(name);
      return this.answer(name, input);
    });
    this.queue = next.catch(() => {});
    return next;
  }

  private async answer(name: AppAction, input: unknown): Promise<AgentContent[]> {
    // Written by the application, and by who wrote the pull request.
    const told = (text: string): AgentContent[] => {
      const { rule, wrap } = fence();
      return [{ type: 'text', text: `${rule}\n\n${wrap(text)}` }];
    };
    if (name === 'scenario_step') {
      const { passo, status, observado } = input as AppInput<'scenario_step'>;
      this.setup.onStep({ step: passo, status, note: observado });
      return [{ type: 'text', text: `Passo ${passo} registrado.` }];
    }
    if (name === 'data_list') return told(await listFiles(this.data));
    if (name === 'data_read') return told(tail(await readText(await inside(this.data, (input as AppInput<'data_read'>).caminho))));
    if (name === 'data_write') {
      const { caminho, conteudo } = input as AppInput<'data_write'>;
      await writeText(this.data, caminho, conteudo);
      return [{ type: 'text', text: 'Gravado.' }];
    }
    if (name === 'read_log') {
      const { nome, filtro } = input as AppInput<'read_log'>;
      if (nome === undefined) return told(readdirSync(this.setup.logs).join('\n') || 'Nenhum registro.');
      const text = await readText(await inside(this.setup.logs, nome));
      return told(tail(filtro === undefined ? text : text.split('\n').filter((line) => line.toLowerCase().includes(filtro.toLowerCase())).join('\n')));
    }
    const answer = await this.use().ask(name, input as object);
    return answer.flatMap((part) => (part.type === 'text' ? told(part.text) : [part]));
  }

  /** What was asked and has not begun does not begin any more. */
  async close(): Promise<void> {
    this.over = true;
    await this.driver?.close();
    await this.queue;
  }
}
