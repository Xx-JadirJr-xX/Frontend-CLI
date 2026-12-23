const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 3 });
const time = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

export const formatTokens = (value: number): string => compact.format(value);
export const formatCost = (value: number): string => usd.format(value);
export const formatTime = (seconds: number): string => time.format(new Date(seconds * 1000));

export function folderName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}

export function shortPath(path: string, cwd: string): string {
  const inside = path.toLowerCase().startsWith(cwd.toLowerCase());
  return inside ? path.slice(cwd.length).replace(/^[\\/]+/, '') || path : path;
}

/** Electron wraps errors from the main process in a technical prefix. */
export function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '');
}

export function countLines(diff: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) added += 1;
    if (line.startsWith('-') && !line.startsWith('---')) removed += 1;
  }
  return { added, removed };
}
