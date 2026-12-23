import { normalize } from 'node:path';

/** Windows does not tell capital letters apart in names. */
export const samePath = (a: string, b: string): boolean => normalize(a).toLowerCase() === normalize(b).toLowerCase();
