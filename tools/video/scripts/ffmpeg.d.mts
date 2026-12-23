export const SOURCE: { version: string; url: string; sha256: string; size: number };
export function hasFfmpeg(folder?: string): boolean;
export function ensureFfmpeg(folder?: string): Promise<void>;
