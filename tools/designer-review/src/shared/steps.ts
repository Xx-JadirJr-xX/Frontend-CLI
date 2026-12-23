import type { Locator, Step } from './model';

export const labelOf = ({ name, text, role }: Locator) => name || text || role;

/** A step in words, for the list and the report. */
export function describeStep(step: Step): string {
  switch (step.do) {
    case 'open':
      return `Abrir ${step.url}`;
    case 'click':
      return `Clicar em “${labelOf(step.on)}”`;
    case 'hover':
      return `Passar o mouse em “${labelOf(step.on)}”`;
    case 'focus':
      return `Pôr o foco em “${labelOf(step.on)}”`;
    case 'type':
      return step.secret ? `Você digita em “${labelOf(step.on)}”` : `Digitar “${step.text}” em “${labelOf(step.on)}”`;
    case 'select':
      return `Escolher “${step.value}” em “${labelOf(step.on)}”`;
    case 'press':
      return `Apertar ${KEY_NAMES[step.key] ?? step.key}`;
    case 'scroll':
      return `Rolar até ${step.y} px`;
    case 'wait':
      return step.text ? `Esperar aparecer “${step.text}”, até ${step.seconds} s` : `Esperar ${step.seconds} s`;
  }
}

/** The same, to go on after other words. */
export const inSentence = (step: Step) => describeStep(step).replace(/^./, (letter) => letter.toLowerCase());

export const KEY_NAMES: Record<string, string> = { Enter: 'Enter', Escape: 'Esc', ArrowDown: 'seta para baixo', ArrowUp: 'seta para cima' };

const sameElement = (a: Locator, b: Locator) => a.path === b.path && a.role === b.role;

/** Adds what the user just did. Typing tells about every letter, and only the last one matters. */
export function addStep(steps: Step[], step: Step): Step[] {
  const last = steps.at(-1);
  const goesOn = last && ((last.do === 'type' && step.do === 'type') || (last.do === 'select' && step.do === 'select')) && sameElement(last.on, step.on);
  return goesOn ? [...steps.slice(0, -1), { ...step, id: last.id }] : [...steps, step];
}
