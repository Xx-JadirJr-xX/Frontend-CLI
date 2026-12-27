import { connect, type Socket } from 'node:net';
import { z } from 'zod';
import type { AgentContent } from '@platform/shared/agent';
import { TOOLS, type ToolId } from '@platform/shared/tools';
import { onLines, type DoorAddress } from '@platform/main/app/agent-door';
import type { McpHandler, McpTool } from './mcp';
import { readOffers } from './offers';

/** The CLIs give up on what takes longer than about a minute. */
const PATIENCE = 45_000;
const OPEN_LIMIT = 40_000;
const WAIT = 'wait';

const content: z.ZodType<AgentContent[]> = z.array(z.union([z.object({ type: z.literal('text'), text: z.string() }), z.object({ type: z.literal('image'), data: z.string(), mimeType: z.literal('image/png') })]));
const answer = z.union([z.object({ id: z.number(), content }), z.object({ id: z.number(), error: z.string() })]);

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const say = (text: string): AgentContent[] => [{ type: 'text', text }];
const PROGRAMS: Record<string, string> = { 'claude-code': 'Claude Code', 'codex-mcp-client': 'Codex' };

/** A tool that is open, seen from here. */
class Line {
  private readonly waiting = new Map<number, { resolve: (content: AgentContent[]) => void; reject: (error: Error) => void }>();
  private last = 0;

  private constructor(private readonly socket: Socket) {
    onLines(socket, (line) => {
      const told = answer.parse(JSON.parse(line));
      const asked = this.waiting.get(told.id);
      this.waiting.delete(told.id);
      if ('error' in told) asked?.reject(new Error(told.error));
      else asked?.resolve(told.content);
    });
    socket.on('error', () => {});
    socket.on('close', () => {
      for (const { reject } of this.waiting.values()) reject(new Error('A ferramenta foi fechada.'));
      this.waiting.clear();
    });
  }

  static open({ pipe, key }: DoorAddress, agent: string, ticket: string | undefined): Promise<Line> {
    return new Promise((resolve, reject) => {
      const socket = connect(pipe);
      socket.once('error', reject);
      socket.once('connect', () => {
        socket.write(`${JSON.stringify({ key, agent, ticket })}\n`);
        resolve(new Line(socket));
      });
    });
  }

  get isOpen(): boolean {
    return !this.socket.destroyed && this.socket.writable;
  }

  ask(action: string, input: unknown, signal: AbortSignal): Promise<AgentContent[]> {
    const id = (this.last += 1);
    const { promise, resolve, reject } = Promise.withResolvers<AgentContent[]>();
    this.waiting.set(id, { resolve, reject });
    this.socket.write(`${JSON.stringify({ id, action, input })}\n`);
    signal.addEventListener('abort', () => this.socket.writable && this.socket.write(`${JSON.stringify({ cancel: id })}\n`), { once: true });
    return promise;
  }
}

interface Job {
  done: Promise<{ content: AgentContent[]; isError?: boolean }>;
  controller: AbortController;
}

export interface Workstation {
  /** The folder with all of them. */
  tools: string;
  /** Opens a tool, or brings it to the front. */
  openTool(id: ToolId): void;
  /** Where a tool that is open can be reached. */
  doorOf(id: ToolId): DoorAddress | null;
  /** Given by the tool that started the agent, which knows it by this. */
  ticket?: string;
  /** The only tool that the agent may use, for one that works inside of it. */
  only?: string;
  /** How long to wait before telling the agent to come back later. */
  patience?: number;
}

/** Takes what an agent asks to the tool that does it, opening the tool when it is closed. */
export class Link implements McpHandler {
  private agent = '';
  private readonly lines = new Map<ToolId, Line>();
  private readonly jobs = new Map<string, Job>();
  private tickets = 0;

  constructor(private readonly workstation: Workstation) {}

  welcome(client: string): void {
    this.agent = PROGRAMS[client] ?? client;
  }

  private offers = () => [...readOffers(this.workstation.tools)].filter(([id]) => !this.workstation.only || id === this.workstation.only);

  instructions(): string {
    const offers = [...this.offers()];
    if (!offers.length) return 'As ferramentas da Dev Workstation não foram encontradas. Peça ao usuário para abrir a Dev Workstation, que refaz esta ligação.';
    return [
      'Ferramentas da Dev Workstation, no computador do usuário. Cada uma abre sozinha quando é usada, e o usuário vê o que acontece. Use estas ações, e nunca o mouse e o teclado do computador, para mexer nelas.',
      `O que demora devolve um número de espera: chame \`${WAIT}\` com ele até vir o resultado.`,
      ...offers.map(([id, { instructions }]) => `## ${TOOLS[id].name}\n${instructions}`),
    ].join('\n\n');
  }

  tools(): McpTool[] {
    const offers = [...this.offers()];
    if (!offers.length) return [];
    return [
      ...offers.flatMap(([id, { actions }]) =>
        actions.map(({ name, title, description, input, readOnly }) => ({ name: nameOf(id, name), title: `${TOOLS[id].name}: ${title}`, description, inputSchema: input, annotations: { readOnlyHint: readOnly, openWorldHint: !readOnly } })),
      ),
      {
        name: WAIT,
        title: 'Esperar o resultado',
        description: 'Espera o resultado de uma ação que ainda não terminou. Chame de novo enquanto a resposta disser que continua em andamento.',
        inputSchema: { type: 'object', properties: { ticket: { type: 'string', description: 'O número de espera recebido.' } }, required: ['ticket'], additionalProperties: false },
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
    ];
  }

  async call(name: string, input: unknown, signal: AbortSignal): Promise<{ content: AgentContent[]; isError?: boolean }> {
    if (name === WAIT) {
      const { ticket } = z.object({ ticket: z.string() }).parse(input);
      const job = this.jobs.get(ticket);
      if (!job) return { content: say('Não há nada esperando com esse número.'), isError: true };
      return this.within(ticket, job, signal);
    }
    const [id, action] = [...this.offers()].flatMap(([tool, { actions }]) => actions.filter((candidate) => nameOf(tool, candidate.name) === name).map((candidate) => [tool, candidate.name] as const))[0] ?? [];
    if (!id || !action) return { content: say(`Não existe a ação ${name}.`), isError: true };
    const controller = new AbortController();
    const done = this.ask(id, action, input, controller.signal).then(
      (result) => ({ content: result }),
      (error: unknown) => ({ content: say(error instanceof Error ? error.message : String(error)), isError: true }),
    );
    return this.within(String((this.tickets += 1)), { done, controller }, signal);
  }

  /** The result, or a ticket for it when it takes too long. */
  private async within(ticket: string, job: Job, signal: AbortSignal) {
    // Whoever interrupts the agent means what it had asked for too.
    const onAbort = () => job.controller.abort();
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) onAbort();
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), this.workstation.patience ?? PATIENCE)));
    try {
      const result = await Promise.race([job.done, late]);
      if (result) this.jobs.delete(ticket);
      else this.jobs.set(ticket, job);
      return result ?? { content: say(`Ainda em andamento. Pode estar esperando o usuário responder na janela da ferramenta. Chame \`${WAIT}\` com ticket "${ticket}".`) };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    }
  }

  private async ask(id: ToolId, action: string, input: unknown, signal: AbortSignal): Promise<AgentContent[]> {
    return (await this.reach(id, signal)).ask(action, input, signal);
  }

  private async reach(id: ToolId, signal: AbortSignal): Promise<Line> {
    const known = this.lines.get(id);
    if (known?.isOpen) return known;
    const { doorOf, openTool } = this.workstation;
    const enter = async () => {
      const door = doorOf(id);
      const line = door && (await Line.open(door, this.agent, this.workstation.ticket).catch(() => null));
      if (line) this.lines.set(id, line);
      return line;
    };
    const line = await enter();
    if (line) return line;
    openTool(id);
    for (const end = Date.now() + OPEN_LIMIT; Date.now() < end; await pause(250)) {
      signal.throwIfAborted();
      const opened = await enter();
      if (opened) return opened;
    }
    throw new Error(`A ferramenta ${TOOLS[id].name} não abriu. Peça ao usuário para abri-la na Dev Workstation.`);
  }
}

const nameOf = (id: ToolId, action: string) => `${id.replaceAll('-', '_')}_${action}`;
