import { spawn, type ChildProcess } from 'node:child_process';
import { childEnv } from '../../cli/env';
import { endWithApp, GROUP, killTree } from '../../cli/kill';
import type { CliLaunch } from '../../cli/locate';

export type RpcId = string | number;
export type Params = Record<string, unknown>;

export interface RpcHandlers {
  notification: (method: string, params: Params) => void;
  request: (id: RpcId, method: string, params: Params) => void;
  exit: (error: string) => void;
}

interface Waiting {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
}

/** Newline-delimited JSON-RPC over the stdio of `codex app-server`. */
export class CodexRpc {
  private readonly child: ChildProcess;
  private readonly waiting = new Map<RpcId, Waiting>();
  private nextId = 1;
  private buffer = '';
  private stderr = '';
  private ended = false;

  constructor(
    launch: CliLaunch,
    private readonly handlers: RpcHandlers,
  ) {
    this.child = spawn(launch.command, [...launch.prefixArgs, 'app-server'], {
      env: childEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      ...GROUP,
    });
    endWithApp(this.child);
    this.child.stdout!.setEncoding('utf8').on('data', (chunk: string) => this.read(chunk));
    this.child.stderr!.setEncoding('utf8').on('data', (chunk: string) => (this.stderr = (this.stderr + chunk).slice(-2000)));
    // Writing to a process that just died raises here; `close` reports the failure.
    this.child.stdin!.on('error', () => {});
    this.child.on('error', (error) => this.end(error.message));
    this.child.on('close', () => this.end(this.stderr.trim() || 'O processo do Codex foi encerrado.'));
  }

  request<T>(method: string, params: Params = {}): Promise<T> {
    if (this.ended) return Promise.reject(new Error('O processo do Codex foi encerrado.'));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve: resolve as (result: unknown) => void, reject });
      this.write({ id, method, params });
    });
  }

  notify(method: string): void {
    this.write({ method });
  }

  respond(id: RpcId, result: unknown): void {
    this.write({ id, result });
  }

  reject(id: RpcId, message: string): void {
    this.write({ id, error: { code: -32601, message } });
  }

  stop(): void {
    killTree(this.child);
  }

  private write(message: unknown): void {
    if (!this.ended) this.child.stdin!.write(`${JSON.stringify(message)}\n`);
  }

  private read(chunk: string): void {
    this.buffer += chunk;
    const lines = this.buffer.split('\n');
    this.buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      let message: { id?: RpcId; method?: string; params?: Params; result?: unknown; error?: { message: string } };
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      if (message.method !== undefined) {
        const params = message.params ?? {};
        if (message.id === undefined) this.handlers.notification(message.method, params);
        else this.handlers.request(message.id, message.method, params);
      } else if (message.id !== undefined) {
        const entry = this.waiting.get(message.id);
        this.waiting.delete(message.id);
        if (message.error) entry?.reject(new Error(message.error.message));
        else entry?.resolve(message.result);
      }
    }
  }

  private end(error: string): void {
    if (this.ended) return;
    this.ended = true;
    for (const { reject } of this.waiting.values()) reject(new Error(error));
    this.waiting.clear();
    this.handlers.exit(error);
  }
}
