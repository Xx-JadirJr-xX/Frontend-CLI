import { z } from 'zod';
import type { AgentContent } from '@platform/shared/agent';

/** The ones this server was made for. Whoever asks for another is offered the newest. */
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export interface McpTool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; openWorldHint: boolean };
}
export interface McpHandler {
  /** The program on the other side says its name. */
  welcome(client: string): void;
  instructions(): string;
  tools(): McpTool[];
  call(name: string, input: unknown, signal: AbortSignal): Promise<{ content: AgentContent[]; isError?: boolean }>;
}

const message = z.object({ jsonrpc: z.literal('2.0'), id: z.union([z.string(), z.number()]).optional(), method: z.string().optional(), params: z.looseObject({}).optional() });
const greeting = z.object({ protocolVersion: z.string(), clientInfo: z.object({ name: z.string() }).optional() });
const call = z.object({ name: z.string(), arguments: z.unknown() });
const cancelled = z.object({ requestId: z.union([z.string(), z.number()]) });

/** The part of the Model Context Protocol that gives tools to an agent. Takes the lines that arrive and sends others back. */
export class McpServer {
  private readonly running = new Map<string | number, AbortController>();

  constructor(
    private readonly version: string,
    private readonly handler: McpHandler,
    private readonly send: (message: object) => void,
  ) {}

  async receive(line: string): Promise<void> {
    let asked: z.infer<typeof message>;
    try {
      asked = message.parse(JSON.parse(line));
    } catch {
      this.send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Not a message of JSON-RPC.' } });
      return;
    }
    const { id, method, params = {} } = asked;
    if (method === 'notifications/cancelled') return this.running.get(cancelled.parse(params).requestId)?.abort();
    // Other notifications, and answers to what was never asked.
    if (id === undefined || method === undefined) return;
    try {
      this.send({ jsonrpc: '2.0', id, result: await this.answer(id, method, params) });
    } catch (error) {
      // A request that was cancelled gets no answer.
      if (error instanceof Error && error.name === 'AbortError') return;
      const code = error instanceof UnknownMethod ? -32601 : error instanceof z.ZodError ? -32602 : -32603;
      this.send({ jsonrpc: '2.0', id, error: { code, message: error instanceof Error ? error.message : String(error) } });
    }
  }

  /** The other side is gone. */
  stop(): void {
    for (const controller of this.running.values()) controller.abort();
  }

  private async answer(id: string | number, method: string, params: object): Promise<object> {
    switch (method) {
      case 'initialize': {
        const { protocolVersion, clientInfo } = greeting.parse(params);
        this.handler.welcome(clientInfo?.name ?? '');
        return { protocolVersion: VERSIONS.includes(protocolVersion) ? protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'dev-workstation', title: 'Dev Workstation', version: this.version }, instructions: this.handler.instructions() };
      }
      case 'ping':
        return {};
      case 'tools/list':
        return { tools: this.handler.tools() };
      case 'tools/call': {
        const { name, arguments: input } = call.parse(params);
        const controller = new AbortController();
        this.running.set(id, controller);
        try {
          const result = await this.handler.call(name, input ?? {}, controller.signal);
          controller.signal.throwIfAborted();
          return result;
        } finally {
          this.running.delete(id);
        }
      }
      default:
        throw new UnknownMethod(`Unknown method: ${method}`);
    }
  }
}

class UnknownMethod extends Error {}
