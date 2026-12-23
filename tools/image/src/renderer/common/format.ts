import type { InputFormat } from '@tool/shared/convert';

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`;
  if (bytes < 1_000_000) return `${whole.format(bytes / 1000)} KB`;
  return `${number.format(bytes / 1_000_000)} MB`;
}

/** `85% menor`, `12% maior`. */
export function formatChange(before: number, after: number): string {
  const change = Math.round((1 - after / before) * 100);
  if (change === 0) return 'mesmo tamanho';
  return change > 0 ? `${change}% menor` : `${-change}% maior`;
}

export const INPUT_LABELS: Record<InputFormat, string> = { png: 'PNG', jpeg: 'JPEG', webp: 'WebP', gif: 'GIF', avif: 'AVIF', bmp: 'BMP', tiff: 'TIFF', svg: 'SVG', ico: 'ICO' };

export const plural = (count: number, one: string, many: string): string => `${whole.format(count)} ${count === 1 ? one : many}`;
