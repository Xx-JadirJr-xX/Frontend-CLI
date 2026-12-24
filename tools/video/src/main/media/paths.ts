import { normalize } from 'node:path';
import { pathKey } from '@platform/main/path-key';

export const samePath = (a: string, b: string): boolean => pathKey(normalize(a)) === pathKey(normalize(b));
