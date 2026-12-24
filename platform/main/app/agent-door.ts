import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import type { AgentContent } from '@platform/shared/agent';

/** Where the door is and what opens it. Kept in the folder of the user, which others cannot read. */
export interface DoorAddress {
  pipe: string;
  key: string;
}

export interface AgentCall {
  action: string;
  /** Whatever the agent sent. The tool has to check it. */
  input: unknown;
  /** The name of the program the agent runs in. It says so itself, so it is only for showing. */
  agent: string;
  /** The same for everything that comes from one conversation, and never the same for two. */
  connection: object;
  /** What the tool gave to a conversation that it started itself, to know it by. */
  ticket: string | undefined;
  signal: AbortSignal;
}

export interface AgentHandler {
  call(call: AgentCall): Promise<AgentContent[]>;
  /** A conversation ended. */
  onLeave?(connection: object): void;
}

const hello = z.object({ key: z.string(), agent: z.string().max(200), ticket: z.string().max(100).optional() });
const request = z.union([z.object({ id: z.number().int(), action: z.string().max(100), input: z.unknown() }), z.object({ cancel: z.number().int() })]);
/** No request is anywhere near this. */
const LONGEST = 1_000_000;

const isWindows = process.platform === 'win32';
/** A name in the space of Windows. On Linux a file, in a folder that only the user can enter. */
function newPipe(): string {
  if (isWindows) return `\\\\.\\pipe\\dev-workstation-${randomUUID()}`;
  const folderIn = (place: string) => mkdtempSync(join(place, 'dev-workstation-'));
  try {
    return join(folderIn(process.env.XDG_RUNTIME_DIR || tmpdir()), 'porta');
  } catch {
    // The folder of the session may be gone, in a program that outlived it.
    return join(folderIn(tmpdir()), 'porta');
  }
}

/** Calls back with each line that arrives, and gives up on what is not made of lines. */
export function onLines(socket: Socket, onLine: (line: string) => void, longest = Infinity): void {
  let rest = '';
  socket.setEncoding('utf8').on('data', (chunk: string) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop()!;
    if (rest.length > longest) return void socket.destroy();
    for (const line of lines) if (line && !socket.destroyed) onLine(line);
  });
}

/**
 * How an agent reaches a tool that is open: a pipe of this computer, with a name and a key made anew
 * each time. The other end is the bridge of the workstation, which speaks MCP with the CLIs.
 */
export class AgentDoor {
  readonly address: DoorAddress = { pipe: newPipe(), key: randomBytes(32).toString('hex') };
  private readonly server: Server;
  private readonly inside = new Set<Socket>();

  constructor(private readonly handler: AgentHandler) {
    this.server = createServer((socket) => this.welcome(socket));
  }

  open(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.address.pipe, () => resolve());
    });
  }

  close(): void {
    this.server.close(() => {
      if (!isWindows) rmSync(dirname(this.address.pipe), { recursive: true, force: true });
    });
    for (const socket of this.inside) socket.destroy();
  }

  private welcome(socket: Socket): void {
    let agent: string | null = null;
    let ticket: string | undefined;
    const running = new Map<number, AbortController>();
    const send = (message: object) => socket.writable && socket.write(`${JSON.stringify(message)}\n`);
    socket.on('error', () => {});
    socket.on('close', () => {
      for (const controller of running.values()) controller.abort();
      if (this.inside.delete(socket)) this.handler.onLeave?.(socket);
    });
    const onLine = async (line: string) => {
      if (agent === null) {
        const told = hello.parse(JSON.parse(line));
        if (told.key !== this.address.key) throw new Error('Wrong key.');
        agent = told.agent.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60) || 'Um agente';
        ticket = told.ticket;
        this.inside.add(socket);
        return;
      }
      const asked = request.parse(JSON.parse(line));
      if ('cancel' in asked) return running.get(asked.cancel)?.abort();
      const { id, action, input } = asked;
      const controller = new AbortController();
      running.set(id, controller);
      try {
        send({ id, content: await this.handler.call({ action, input, agent, connection: socket, ticket, signal: controller.signal }) });
      } catch (error) {
        send({ id, error: error instanceof Error ? error.message : String(error) });
      } finally {
        running.delete(id);
      }
    };
    onLines(socket, (line) => void onLine(line).catch(() => socket.destroy()), LONGEST);
  }
}
