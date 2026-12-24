import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentOffer } from '../platform/shared/agent';

/** Puts what a tool offers to agents in its package, where it is read without opening the tool. */
export function writeOffer(folder: string, offer: AgentOffer): void {
  mkdirSync(join(folder, 'out'), { recursive: true });
  writeFileSync(join(folder, 'out', 'agent.json'), JSON.stringify(offer, null, 2));
}
