import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import type { AgentContent } from '@platform/shared/agent';

/** Made from the folder `driver` when the tool is built. */
export const DRIVER = join(__dirname, '../driver/app-driver.exe');
/** Longer than anything it does by itself. */
const LIMIT = 90_000;

const content: z.ZodType<AgentContent[]> = z.array(z.union([z.object({ type: z.literal('text'), text: z.string() }), z.object({ type: z.literal('image'), data: z.string(), mimeType: z.literal('image/png') })]));
const answer = z.object({ id: z.number(), disturbed: z.boolean(), content: content.optional(), error: z.string().optional() });

export interface DriverSetup {
  /** The command that opens the application. */
  run: string;
  folder: string;
  pictures: string;
  logs: string;
  /** Of the names of the pictures. */
  prefix: string;
}

/** Our side of `app-driver.exe`, which opens the application of the pull request and uses it. All of it ends together. */
export class Driver {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly waiting = new Map<number, { resolve: (value: AgentContent[]) => void; reject: (error: Error) => void }>();
  private last = 0;
  private ended: Error | null = null;
  /** Another window came to the front at some moment, so what was done may have been lost. */
  disturbed = false;

  constructor(setup: DriverSetup, env: Record<string, string>, program = DRIVER) {
    if (!existsSync(program)) throw new Error('Falta o motorista, que vem com a Dev Workstation. O antivírus pode tê-lo removido. Baixe o programa de novo.');
    this.child = spawn(program, { env, windowsHide: true });
    this.child.on('error', (error) => this.fail(new Error(`O motorista não abriu. O antivírus pode ter bloqueado. (${error.message})`)));
    this.child.on('exit', () => this.fail(new Error('O motorista foi encerrado.')));
    this.child.stdin.on('error', () => {});
    createInterface({ input: this.child.stdout }).on('line', (line) => this.onLine(line));
    this.child.stdin.write(`${JSON.stringify(setup)}\n`);
  }

  private fail(error: Error): void {
    this.ended ??= error;
    for (const { reject } of this.waiting.values()) reject(this.ended);
    this.waiting.clear();
  }

  private onLine(line: string): void {
    let told: z.infer<typeof answer>;
    try {
      told = answer.parse(JSON.parse(line));
    } catch {
      return;
    }
    this.disturbed ||= told.disturbed;
    const request = this.waiting.get(told.id);
    this.waiting.delete(told.id);
    if (told.content) request?.resolve(told.content);
    else request?.reject(new Error(told.error ?? 'O motorista falhou.'));
  }

  async ask(what: string, input: object): Promise<AgentContent[]> {
    if (this.ended) throw this.ended;
    const id = ++this.last;
    const { promise, resolve, reject } = Promise.withResolvers<AgentContent[]>();
    this.waiting.set(id, { resolve, reject });
    // What does not answer once will not answer again, and it still has the application open.
    const timer = setTimeout(() => {
      this.fail(new Error('O motorista parou de responder.'));
      this.child.kill();
    }, LIMIT);
    this.child.stdin.write(`${JSON.stringify({ id, do: what, input })}\n`);
    try {
      return await promise;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Resolves when nothing of the application is left. */
  async close(): Promise<void> {
    if (this.child.exitCode !== null || this.child.signalCode !== null || this.child.pid === undefined) return;
    const over = new Promise<void>((done) => this.child.once('exit', () => done()));
    this.fail(new Error('O teste terminou.'));
    // Windows ends the application with it.
    this.child.kill();
    await over;
  }
}
