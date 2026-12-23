import type { StepAction } from '@tool/shared/model';
import { isSerious, nameOf, words } from '@tool/shared/risk';
import type { Control } from '../browser/schema';

/** What reaches other people or a server, and an AI should not do by itself. */
const SENDS = words('enviar|envie|mandar|publicar|publique|postar|confirmar|confirme|convidar|salvar|gravar|cadastrar|criar conta|send|submit|publish|post|confirm|invite|save|register|sign up');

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
