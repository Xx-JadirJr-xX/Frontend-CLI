import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ProviderId } from '@platform/shared/provider';
import type { PendingRequest, RequestAnswer, SessionSettings, SessionSnapshot } from '@platform/shared/session';
import { ClaudeProvider } from '@platform/main/providers/claude';
import { CodexProvider } from '@platform/main/providers/codex';
import { SessionManager } from '@tools/ia-desktop/main/sessions/manager';
import type { UsageRecord } from '@tools/ia-desktop/main/store';

// These tests may themselves run inside a Claude Code session.
for (const key of Object.keys(process.env)) if (/^(CLAUDE|ANTHROPIC_BASE_URL|CODEX_COMPANION)/.test(key)) delete process.env[key];

/** The cheapest option each CLI offers. */
export const CHEAP: Record<ProviderId, Pick<SessionSettings, 'model' | 'effort'>> = {
  claude: { model: 'haiku', effort: null },
  codex: { model: 'gpt-6-luna', effort: 'low' },
};

export const usage: UsageRecord[] = [];

export const providers = { claude: new ClaudeProvider(() => {}), codex: new CodexProvider('0.0.0', () => {}) };

export const manager = new SessionManager({ providers, broadcast: () => {}, recordUsage: (record) => usage.push(record) });

export function project(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ia-desktop-live-'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  return dir;
}

export function cleanup(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}

export const snapshot = (id: string): SessionSnapshot => manager.list().find((session) => session.id === id)!;

/** Runs until the turn ends, answering every request, and returns the requests it saw. */
export async function finish(
  id: string,
  respond: (request: PendingRequest) => RequestAnswer = () => ({ kind: 'decision', decision: 'deny' }),
): Promise<PendingRequest[]> {
  const seen: PendingRequest[] = [];
  const deadline = Date.now() + 180_000;
  for (;;) {
    const session = snapshot(id);
    for (const request of session.requests) {
      if (seen.some((other) => other.id === request.id)) continue;
      seen.push(request);
      manager.answer(id, request.id, respond(request));
    }
    if (!session.running) return seen;
    if (Date.now() > deadline) throw new Error(`Sem resposta: ${JSON.stringify(session.items.slice(-3))}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
