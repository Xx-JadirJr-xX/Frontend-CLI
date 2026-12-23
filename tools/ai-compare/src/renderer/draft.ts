import type { Comparison, Draft } from '@tool/shared/comparison';

/** What stays in the form once a request is on its way: whatever was changed after it was sent. */
export function afterSending(now: Draft, sent: Draft): Partial<Draft> {
  return {
    prompt: now.prompt === sent.prompt ? '' : now.prompt,
    attachments: now.attachments.filter(({ id }) => !sent.attachments.some((other) => other.id === id)),
  };
}

/** Whether putting an old request in the form throws away something that was never sent. */
export function losesDraft({ prompt, attachments }: Draft, old: Pick<Comparison, 'prompt' | 'attachments'>): boolean {
  return (prompt.trim() !== '' && prompt !== old.prompt) || attachments.some(({ id }) => !old.attachments.some((other) => other.id === id));
}
