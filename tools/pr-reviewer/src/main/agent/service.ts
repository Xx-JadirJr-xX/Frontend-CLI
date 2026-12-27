import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AgentCall, AgentHandler } from '@platform/main/app/agent-door';
import { CODE_ACTIONS } from '@platform/main/pull/actions';
import { readCode, type READING } from '@platform/main/pull/reading';
import type { Repository } from '@platform/main/pull/repository';
import type { AgentContent } from '@platform/shared/agent';
import type { Scene } from '../run/scene';
import { ACTIONS, type AppAction } from './actions';

interface Guest {
  id: string;
  code: Repository;
  /** Only who tests the application gets one. */
  scene?: Pick<Scene, 'act'>;
}

/** What the conversations of a review can do. Each one is known by its ticket, and nobody else can do anything. */
export class AgentService implements AgentHandler {
  private readonly guests = new Map<string, Guest>();

  invite(guest: Guest): string {
    const ticket = randomUUID();
    this.guests.set(ticket, guest);
    return ticket;
  }
  dismiss = (ticket: string): void => void this.guests.delete(ticket);

  call = async ({ action, input: raw, ticket }: AgentCall): Promise<AgentContent[]> => {
    const guest = ticket === undefined ? undefined : this.guests.get(ticket);
    if (!guest) throw new Error('Esta ação só existe em uma revisão, que o usuário começa no Revisor de PR.');
    if (!Object.hasOwn(ACTIONS, action)) throw new Error(`Não existe a ação ${action}.`);
    const name = action as keyof typeof ACTIONS;
    const checked = ACTIONS[name].input.safeParse(raw ?? {});
    if (!checked.success) throw new Error(`Entrada errada em ${name}. ${z.prettifyError(checked.error)}`);
    if (Object.hasOwn(CODE_ACTIONS, name)) {
      if ((checked.data as { pull: string }).pull !== guest.id) throw new Error('Esta não é a PR que você está revisando.');
      return readCode(name as keyof typeof READING, checked.data, guest.code);
    }
    if (!guest.scene) throw new Error('Nesta tarefa, use só as ações que começam com `code_`.');
    return guest.scene.act(name as AppAction, checked.data);
  };
}
