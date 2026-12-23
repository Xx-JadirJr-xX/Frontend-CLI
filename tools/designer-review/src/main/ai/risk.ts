import type { Step, StepAction } from '@tool/shared/model';
import type { Control } from '../browser/schema';

const words = (list: string) => new RegExp(`(^|[^\\p{L}])(${list})(?![\\p{L}])`, 'iu');

/** What is hard or impossible to take back. */
const SERIOUS = words('comprar|compre|pagar|pague|pagamento|finalizar (compra|pedido)|fechar pedido|assinar|contratar|transferir|excluir|exclua|apagar|apague|deletar|remover|remova|descartar|encerrar( sess[ãa]o| conta)?|sair|desconectar|cancelar (assinatura|conta|pedido|compra)|buy|pay|purchase|checkout|place order|subscribe|unsubscribe|transfer|delete|remove|discard|sign out|log ?out|logoff');
/** What reaches other people or a server, and an AI should not do by itself. */
const SENDS = words('enviar|envie|mandar|publicar|publique|postar|confirmar|confirme|convidar|salvar|gravar|cadastrar|criar conta|send|submit|publish|post|confirm|invite|save|register|sign up');

const nameOf = (step: StepAction) => ('on' in step ? `${step.on.name} ${step.on.text}` : '');

/** Whether to ask before the steps the user recorded run again. */
export const isSerious = (step: StepAction): boolean => step.do === 'click' && SERIOUS.test(nameOf(step));

/**
 * Why something the AI wants to do needs the user's consent, or null. Decided here and not by the AI,
 * which reads pages that may try to talk it into something.
 */
export function needsConsent(step: StepAction, control: Control | null, here: string): string | null {
  if (step.do === 'press') return step.key === 'Enter' ? 'Apertar Enter pode enviar um formulário.' : null;
  if (step.do !== 'click' || !control) return null;
  if (isSerious(step)) return 'Pode comprar, apagar ou sair da conta.';
  if (control.submits) return 'Envia um formulário.';
  if (SENDS.test(nameOf(step))) return 'Pode enviar ou gravar algo.';
  if (/^https?:/.test(control.link) && new URL(control.link).origin !== new URL(here).origin) return `Leva a outro site: ${new URL(control.link).host}.`;
  return null;
}

export const withRisk = (step: StepAction, id: string): Step => ({ ...step, id, risky: isSerious(step) });
