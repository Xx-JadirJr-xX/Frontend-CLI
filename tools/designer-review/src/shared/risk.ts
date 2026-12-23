import type { Step, StepAction } from './model';

export const words = (list: string) => new RegExp(`(^|[^\\p{L}])(${list})(?![\\p{L}])`, 'iu');

/** What is hard or impossible to take back. */
const SERIOUS = words('comprar|compre|pagar|pague|pagamento|finalizar (compra|pedido)|fechar pedido|assinar|contratar|transferir|excluir|exclua|apagar|apague|deletar|remover|remova|descartar|encerrar( sess[ãa]o| conta)?|sair|desconectar|cancelar (assinatura|conta|pedido|compra)|buy|pay|purchase|checkout|place order|subscribe|unsubscribe|transfer|delete|remove|discard|sign out|log ?out|logoff');
export const nameOf = (step: StepAction) => ('on' in step ? `${step.on.name} ${step.on.text}` : '');

/** Whether to ask before the steps the user recorded run again. */
export const isSerious = (step: StepAction): boolean => step.do === 'click' && SERIOUS.test(nameOf(step));

export const withRisk = (step: StepAction, id: string): Step => ({ ...step, id, risky: isSerious(step) });
