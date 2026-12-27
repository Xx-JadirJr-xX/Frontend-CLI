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

/** `app` is only given in development, where the executable is an Electron that has to be told what to run. */
const { values } = parseArgs({ options: { root: { type: 'string' }, tools: { type: 'string' }, app: { type: 'string' }, ticket: { type: 'string' }, only: { type: 'string' } } });
if (!values.root || !values.tools) throw new Error('Missing --root or --tools.');
const { app, tools } = values;
const root = resolve(values.root);

const link = new Link({
  tools,
  ...(values.ticket && { ticket: values.ticket }),
  ...(values.only && { only: values.only }),
  doorOf: (id) => readDoor(root, id),
  openTool(id) {
    // The tool runs in the same executable, working as Electron again.
    const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
    spawn(process.execPath, [...(app ? [app, `--tools=${tools}`] : []), `--tool=${id}`, `--workstation-root=${root}`], { env, detached: true, stdio: 'ignore' }).unref();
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
