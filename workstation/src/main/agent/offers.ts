import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { AgentOffer } from '@platform/shared/agent';
import { compareVersions, RUNTIME } from '@platform/shared/package';
import { TOOL_IDS, type ToolId } from '@platform/shared/tools';
import { version } from '../catalog';

const offer: z.ZodType<AgentOffer> = z.object({
  v: z.literal(1),
  instructions: z.string().max(5000),
  actions: z.array(z.object({ name: z.string().regex(/^[a-z][a-z_]{0,30}$/), title: z.string().max(100), description: z.string().max(3000), input: z.record(z.string(), z.unknown()), readOnly: z.boolean() })).max(50),
});
const manifest = z.object({ runtime: z.literal(RUNTIME) });

const parsed = <T>(schema: z.ZodType<T>, path: string): T | null => {
  try {
    return schema.parse(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return null;
  }
};
const namesIn = (folder: string) => {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
};

/** What each installed tool lets an agent do. `local` is the folder with the ones built from the source code, in development. */
export function readOffers(root: string, local: string | null): Map<ToolId, AgentOffer> {
  const found = new Map<ToolId, AgentOffer>();
  for (const id of TOOL_IDS) {
    const built = local && parsed(offer, join(local, id, 'out', 'agent.json'));
    // The same version that would open.
    const newest = namesIn(join(root, 'tools', id))
      .filter((name) => version.safeParse(name).success && parsed(manifest, join(root, 'tools', id, name, 'manifest.json')))
      .sort((a, b) => compareVersions(b, a))[0];
    const offered = built || (newest && parsed(offer, join(root, 'tools', id, newest, 'agent.json')));
    if (offered) found.set(id, offered);
  }
  return found;
}
