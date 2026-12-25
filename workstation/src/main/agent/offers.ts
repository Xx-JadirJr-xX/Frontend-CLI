import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { AgentOffer } from '@platform/shared/agent';
import { TOOL_IDS, type ToolId } from '@platform/shared/tools';

const offer: z.ZodType<AgentOffer> = z.object({
  v: z.literal(1),
  instructions: z.string().max(5000),
  actions: z.array(z.object({ name: z.string().regex(/^[a-z][a-z_]{0,30}$/), title: z.string().max(100), description: z.string().max(3000), input: z.record(z.string(), z.unknown()), readOnly: z.boolean() })).max(50),
});

/** What each tool lets an agent do. Most have nothing for them. */
export function readOffers(tools: string): Map<ToolId, AgentOffer> {
  const found = new Map<ToolId, AgentOffer>();
  for (const id of TOOL_IDS) {
    try {
      found.set(id, offer.parse(JSON.parse(readFileSync(join(tools, id, 'out', 'agent.json'), 'utf8'))));
    } catch {
      // Without the file, or with one that is broken, there is nothing to offer.
    }
  }
  return found;
}
