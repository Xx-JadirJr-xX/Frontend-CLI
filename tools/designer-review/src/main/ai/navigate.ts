import { z } from 'zod';
import type { Step, StepAction } from '@tool/shared/model';
import { withRisk } from '@tool/shared/risk';
import { describeStep } from '@tool/shared/steps';
import type { Control } from '../browser/schema';
import type { Target } from '../target';
import { fence, parseReply } from '@platform/main/reply';
import { needsConsent } from './risk';

const MAX_STEPS = 20;

/** What an AI answers when it chooses the next step. */
export const action = z.object({
  action: z.enum(['click', 'type', 'select', 'hover', 'press', 'scroll', 'wait', 'done', 'give_up']),
  element: z.number().int().nullish(),
  text: z.string().max(1000).nullish(),
  key: z.enum(['Enter', 'Escape', 'ArrowDown', 'ArrowUp']).nullish(),
  why: z.string().max(1000).nullish(),
});

export interface Navigation {
  target: Target;
  goal: string;
  /** Asks the AI, with a picture of the page. */
  ask: (prompt: string, picture: Buffer) => Promise<string>;
  /** Asks the user. Only with a yes does it happen. */
  consent: (step: Step, why: string) => Promise<boolean>;
  newId: () => string;
  onStep: (step: Step) => void;
}

export function listControls(controls: Control[]): string {
  return controls
    .map(({ role, name, text, kind, value, options, link, near }, index) => {
      const parts = [`[${index}] ${role} "${name || text}"`];
      if (kind === 'secret') parts.push('(senha ou código: só o usuário preenche)');
      else if (value) parts.push(`valor: "${value}"`);
      if (options.length) parts.push(`opções: ${options.map((option) => `"${option}"`).join(', ')}`);
      if (link) parts.push(`leva a ${link.slice(0, 150)}`);
      if (!near) parts.push('(fora da parte visível)');
      return parts.join(' ');
    })
    .join('\n');
}

/** The action the AI chose, as a step, or what is wrong with it. */
export function toStep({ action: chosen, element, text, key }: z.infer<typeof action>, controls: Control[]): { step: StepAction; control: Control | null } | string {
  if (chosen === 'press') return key ? { step: { do: 'press', key }, control: null } : 'Faltou dizer a tecla.';
  if (chosen === 'scroll') return { step: { do: 'scroll', y: Math.max(0, Math.min(100_000, Math.round(Number(text) || 0))) }, control: null };
  if (chosen === 'wait') return { step: { do: 'wait', text: text ?? '', seconds: text ? 10 : 2 }, control: null };
  const control = controls[element ?? -1];
  if (!control) return 'Esse elemento não está na lista.';
  const { role, name, text: written, path, x, y } = control;
  const on = { role, name, text: written, path, x, y };
  if (chosen === 'click' || chosen === 'hover') return { step: { do: chosen, on }, control };
  if (control.kind === 'secret') return 'Senhas e códigos são digitados só pelo usuário.';
  if (chosen === 'type') return control.kind === 'field' ? { step: { do: 'type', on, text: text ?? '', secret: false }, control } : 'Esse elemento não aceita texto.';
  return control.kind === 'select' && control.options.includes(text ?? '') ? { step: { do: 'select', on, value: text! }, control } : 'Essa opção não existe.';
}

/** Lets the AI find the way to a screen, one step at a time, choosing among what is on the page. */
export async function navigate({ target, goal, ask, consent, newId, onStep }: Navigation): Promise<Step[]> {
  const steps: Step[] = [];
  const history: string[] = [];
  for (let turn = 0; turn < MAX_STEPS; turn += 1) {
    const controls = await target.controls();
    const { rule, wrap } = fence();
    const prompt = [
      'Você navega em uma aplicação até chegar à tela que o usuário descreveu. A imagem mostra o que está na janela agora.',
      rule,
      `Tela a alcançar, nas palavras do usuário: ${goal}`,
      history.length ? `O que já foi feito:\n${history.join('\n')}` : 'Nada foi feito ainda.',
      `Onde está e elementos que podem ser usados:\n${wrap(`${target.place()}\n${listControls(controls) || '(nenhum)'}`)}`,
      [
        'Escolha uma ação só. Responda apenas com um JSON, sem usar ferramentas:',
        '{"action": "click" | "type" | "select" | "hover" | "press" | "scroll" | "wait" | "done" | "give_up", "element": número da lista, "text": "...", "key": "Enter" | "Escape" | "ArrowDown" | "ArrowUp", "why": "motivo curto, em português"}',
        '"text" é o que digitar, a opção a escolher, o texto a esperar ou a posição em pixels para rolar.',
        'Use "done" quando a tela descrita já estiver aberta, e "give_up" quando não houver como chegar, por exemplo se for preciso entrar na conta.',
      ].join('\n'),
    ].join('\n\n');
    const reply = parseReply(await ask(prompt, await target.glance()), action);
    if (reply.action === 'done') return steps;
    if (reply.action === 'give_up') throw new Error(`A IA não achou o caminho: ${reply.why || 'sem explicação'}`);
    const chosen = toStep(reply, controls);
    if (typeof chosen === 'string') {
      history.push(`- Recusado: ${chosen}`);
      continue;
    }
    const step = withRisk(chosen.step, newId());
    const why = needsConsent(chosen.step, chosen.control, target.place());
    if (why && !(await consent(step, why))) {
      history.push(`- ${describeStep(step)}: o usuário não permitiu. Procure outro caminho ou desista.`);
      continue;
    }
    try {
      await target.act(chosen.step);
    } catch (error) {
      history.push(`- ${describeStep(step)}: não funcionou. ${error instanceof Error ? error.message : ''}`);
      continue;
    }
    steps.push(step);
    onStep(step);
    history.push(`- ${describeStep(step)}`);
  }
  throw new Error(`A IA não chegou lá em ${MAX_STEPS} passos. Descreva o caminho com mais detalhes, ou grave os passos.`);
}
