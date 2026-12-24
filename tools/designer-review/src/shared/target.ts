import type { Target } from './model';

/** Where a screen of a program begins, since a window has no address. */
export const HERE = 'program:here';
export const AGAIN = 'program:again';
export const STARTS = { [HERE]: 'Como o programa estiver', [AGAIN]: 'Abrir o programa de novo' } as const;
export const isStart = (value: string): value is keyof typeof STARTS => value in STARTS;

/** Where a new screen begins. */
export const startOf = (target: Target) => (target.kind === 'site' ? target.url : HERE);

export const fileOf = (path: string) => path.split(/[\\/]/).at(-1) ?? path;
/** The application in words, for the page and the reports. */
export const nameOfTarget = (target: Target) => (target.kind === 'site' ? target.url : `${target.title || fileOf(target.program)} (${fileOf(target.program)})`);
