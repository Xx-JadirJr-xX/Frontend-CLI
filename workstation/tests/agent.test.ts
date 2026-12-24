import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentDoor, type AgentCall } from '@platform/main/app/agent-door';
import { RUNTIME } from '@platform/shared/package';
import { Link } from '../src/main/agent/link';
import { launcherText } from '../src/main/agent/launcher';
import { McpServer } from '../src/main/agent/mcp';
import { readOffers } from '../src/main/agent/offers';

const offer = (name: string) => ({ v: 1, instructions: 'Com calma.', actions: [{ name, title: name, description: name, input: { type: 'object' }, readOnly: true }] });
function install(root: string, version: string, { runtime = RUNTIME, agent }: { runtime?: number; agent?: unknown }) {
  const folder = join(root, 'tools', 'image', version);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'manifest.json'), JSON.stringify({ id: 'image', runtime }));
  if (agent) writeFileSync(join(folder, 'agent.json'), JSON.stringify(agent));
}
const newRoot = () => mkdtempSync(join(tmpdir(), 'agente-'));

describe('o que as ferramentas oferecem', () => {
  it('vem da versão que abriria', () => {
    const root = newRoot();
    install(root, '1.9.0', { agent: offer('velha') });
    install(root, '1.10.0', { agent: offer('nova') });
    install(root, '2.0.0', { runtime: RUNTIME + 1, agent: offer('de_outro_motor') });
    expect([...readOffers(root, null)].map(([id, { actions }]) => [id, actions[0]!.name])).toEqual([['image', 'nova']]);
  });
  it('de uma versão que não atende a agentes, nada, nem de um arquivo estragado', () => {
    const root = newRoot();
    install(root, '1.0.0', { agent: offer('velha') });
    install(root, '1.1.0', {});
    expect(readOffers(root, null).size).toBe(0);
    install(root, '1.2.0', { agent: { ...offer('x'), actions: [{ name: '../x' }] } });
    expect(readOffers(root, null).size).toBe(0);
  });
});

describe('o comando que os CLIs guardam', () => {
  const env = { LOCALAPPDATA: 'C:\\Users\\João\\AppData\\Local', APPDATA: 'C:\\Users\\João\\AppData\\Roaming', USERPROFILE: 'C:\\Users\\João' };
  const textOf = (folder: string) => launcherText({ executable: `${folder}\\Dev Workstation.exe`, script: `${folder}\\agent.js`, args: [] }, env, 'win32');
  it('não escreve os acentos da pasta do usuário', () => {
    expect(textOf('C:\\Users\\João\\AppData\\Local\\Programs')).toContain('"%LOCALAPPDATA%\\Programs\\Dev Workstation.exe" "%LOCALAPPDATA%\\Programs\\agent.js" --root "%~dp0.."');
    expect(textOf('C:\\Users\\João\\AppData\\Local\\Programs')).not.toContain('chcp');
    expect(textOf('C:\\Users\\João2')).not.toContain('%USERPROFILE%');
  });
  it('lida com o que sobra', () => {
    expect(textOf('D:\\Ação')).toContain('chcp 65001');
    expect(textOf('D:\\100% meu')).toContain('"D:\\100%% meu\\agent.js"');
  });
  it('no Linux, nada do caminho vira comando', () => {
    const text = launcherText({ executable: "/opt/Dev Workstation/dev-workstation", script: "/home/joão/d'água $HOME/agent.js", args: ['--tools', '/a b'] }, {}, 'linux');
    expect(text).toBe(`#!/bin/sh\nexport ELECTRON_RUN_AS_NODE=1\nexec '/opt/Dev Workstation/dev-workstation' '/home/joão/d'\\''água $HOME/agent.js' --root "$(dirname "$0")/.." --tools '/a b' "$@"\n`);
  });
});

describe('o caminho de um pedido', () => {
  const doors: AgentDoor[] = [];
  afterEach(() => doors.splice(0).forEach((door) => door.close()));

  async function connected(call: (call: AgentCall) => Promise<string>, patience = 5000) {
    const root = newRoot();
    install(root, '1.0.0', { agent: offer('cortar') });
    const onLeave = vi.fn();
    const door = new AgentDoor({ call: async (asked) => [{ type: 'text', text: await call(asked) }], onLeave });
    doors.push(door);
    await door.open();
    let address: AgentDoor['address'] | null = null;
    const openTool = vi.fn(() => void setTimeout(() => (address = door.address), 100));
    const link = new Link({ root, local: null, openTool, doorOf: () => address, patience });
    const sent: { id?: unknown; result?: { content: { text: string }[]; isError?: boolean }; error?: { code: number } }[] = [];
    const server = new McpServer('1', link, (message) => void sent.push(message));
    const ask = (id: number, method: string, params: object = {}) => server.receive(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
    await ask(0, 'initialize', { protocolVersion: 'futura', clientInfo: { name: 'codex-mcp-client' } });
    const use = async (id: number, name: string, input: object = {}) => {
      await ask(id, 'tools/call', { name, arguments: input });
      return sent.find((message) => message.id === id)?.result;
    };
    return { ask, use, sent, server, openTool, door, onLeave };
  }

  it('abre a ferramenta uma vez, e diz quem pede', async () => {
    const { use, openTool, sent } = await connected(async ({ agent, action, input }) => `${agent} ${action} ${JSON.stringify(input)}`);
    expect(sent[0]!.result).toMatchObject({ protocolVersion: '2025-11-25' });
    expect((await use(1, 'image_cortar', { x: 1 }))!.content[0]!.text).toBe('Codex cortar {"x":1}');
    await use(2, 'image_cortar');
    expect(openTool).toHaveBeenCalledTimes(1);
  });

  it('o que demora vira um número de espera, e o resultado não se perde', async () => {
    const work = Promise.withResolvers<string>();
    const { use } = await connected(() => work.promise, 300);
    expect((await use(1, 'image_cortar'))!.content[0]!.text).toContain('ticket "1"');
    expect((await use(2, 'wait', { ticket: '1' }))!.content[0]!.text).toContain('Ainda em andamento');
    work.resolve('pronto');
    expect((await use(3, 'wait', { ticket: '1' }))!.content[0]!.text).toBe('pronto');
    expect((await use(4, 'wait', { ticket: '1' }))!.isError).toBe(true);
  });

  it('interromper o agente interrompe a ferramenta, sem resposta', async () => {
    const stopped = Promise.withResolvers<void>();
    const { ask, sent, server } = await connected(({ signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => (stopped.resolve(), reject(new Error('parou'))))));
    const asked = ask(1, 'tools/call', { name: 'image_cortar', arguments: {} });
    await new Promise((resolve) => setTimeout(resolve, 600));
    await server.receive(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 1 } }));
    await stopped.promise;
    await asked;
    expect(sent.some(({ id }) => id === 1)).toBe(false);
  });

  it('só entra quem tem a chave', async () => {
    const { door, onLeave } = await connected(async () => 'x');
    const { connect } = await import('node:net');
    for (const line of [JSON.stringify({ key: 'errada', agent: 'x' }), 'isto não é JSON', 'x'.repeat(1_100_000)]) {
      const socket = connect(door.address.pipe).on('error', () => {});
      const closed = new Promise((resolve) => socket.once('close', resolve));
      socket.write(`${line}\n`);
      await closed;
    }
    expect(onLeave).not.toHaveBeenCalled();
  });
});
