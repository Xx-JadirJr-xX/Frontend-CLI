import { PROVIDERS } from '@platform/shared/provider';
import type { SessionSnapshot } from '@platform/shared/session';
import { GitError, repositoryRoot } from '../workspace/git';

interface Agents {
  /** Conversations with work going on, or about to. */
  active(): SessionSnapshot[];
}

/**
 * Keeps the agents and the Git tool from changing the same files at the same time.
 * Each side announces itself before looking for the other, so whichever comes
 * second always notices: no moment in between lets both through.
 */
export class RepositoryGuard {
  private readonly busy = new Set<string>();

  /** Runs a Git operation that changes files, unless an agent works in the repository. */
  async exclusively<T>(cwd: string, agents: Agents, run: () => Promise<T>): Promise<T> {
    const root = await repositoryRoot(cwd);
    if (!root) return run();
    if (this.busy.has(root)) throw new GitError('Outra operação do Git está em andamento nesta pasta. Espere ela terminar.');
    this.busy.add(root);
    try {
      for (const { cwd: folder, provider, title } of agents.active()) {
        if ((await repositoryRoot(folder)) === root) {
          throw new GitError(`O ${PROVIDERS[provider].name} está trabalhando nesta pasta, em "${title}". Espere terminar ou interrompa a conversa.`);
        }
      }
      return await run();
    } finally {
      this.busy.delete(root);
    }
  }

  /** Called when an agent is about to start working. */
  async assertFree(cwd: string): Promise<void> {
    if (!this.busy.size) return;
    const root = await repositoryRoot(cwd);
    if (root && this.busy.has(root)) throw new GitError('O Git está alterando esta pasta agora. Envie a mensagem de novo quando ele terminar.');
  }
}
