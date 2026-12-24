// What the CLIs of the AIs run to use the tools: a server of the Model Context Protocol. It runs in
// the executable of the workstation working as plain Node, so nothing here can use Electron.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { readDoor } from '@platform/main/app/running';
import { Link } from './link';
import { McpServer } from './mcp';

declare const __VERSION__: string;

/** `app`, `tools` and `catalog` are only given in development, where there is no program that has it all. */
const { values } = parseArgs({ options: { root: { type: 'string' }, app: { type: 'string' }, tools: { type: 'string' }, catalog: { type: 'string' }, ticket: { type: 'string' } } });
if (!values.root) throw new Error('Missing --root.');
const root = resolve(values.root);

const link = new Link({
  root,
  local: values.tools ?? null,
  ...(values.ticket && { ticket: values.ticket }),
  doorOf: (id) => readDoor(root, id),
  openTool(id) {
    // The tool runs in the same executable, working as Electron again.
    const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
    spawn(process.execPath, [...(values.app ? [values.app] : []), `--tool=${id}`, `--workstation-root=${root}`, ...(values.catalog ? [`--catalog=${values.catalog}`] : [])], { env, detached: true, stdio: 'ignore' }).unref();
  },
});
const server = new McpServer(__VERSION__, link, (message) => process.stdout.write(`${JSON.stringify(message)}\n`));

createInterface({ input: process.stdin })
  .on('line', (line) => line.trim() && void server.receive(line).catch(() => {}))
  .on('close', () => {
    server.stop();
    // Time for the tools to know.
    setTimeout(() => process.exit(0), 200);
  });
