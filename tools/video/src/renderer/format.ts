import type { Media } from '@tool/shared/media';

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
export const formatNumber = (value: number): string => decimal.format(value);
const fine = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
/** `0,25×` */
export const formatSpeed = (value: number): string => `${fine.format(value)}×`;

export function formatSize(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${decimal.format(bytes / 1_000_000_000)} GB`;
  if (bytes >= 1_000_000) return `${decimal.format(bytes / 1_000_000)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

const two = (value: number) => String(value).padStart(2, '0');

/** `1:02:03`, or `2:03` when it is under an hour. */
export function formatLength(seconds: number): string {
  const all = Math.round(seconds);
  const [hours, minutes] = [Math.floor(all / 3600), Math.floor((all % 3600) / 60)];
  return hours ? `${hours}:${two(minutes)}:${two(all % 60)}` : `${minutes}:${two(all % 60)}`;
}

/** `2:03,45`, for where precision matters. */
export function formatMoment(seconds: number): string {
  const all = Math.round(Math.max(0, seconds) * 100);
  const [minutes, rest] = [Math.floor(all / 6000), all % 6000];
  return `${minutes}:${two(Math.floor(rest / 100))},${two(rest % 100)}`;
}

/** Seconds from what the user typed: `75`, `1:15` or `1:15,5`. null when it is not a time. */
export function readMoment(text: string): number | null {
  const parts = text.trim().replace(',', '.').split(':');
  if (parts.length > 3 || parts.some((part) => !/^\d+(?:\.\d*)?$/.test(part))) return null;
  return parts.reduce((sum, part) => sum * 60 + Number(part), 0);
}

export function formatRemaining(seconds: number): string {
  if (seconds < 5) return 'terminando';
  if (seconds < 60) return `faltam ${Math.ceil(seconds / 5) * 5} s`;
  if (seconds < 3600) return `faltam ${Math.round(seconds / 60)} min`;
  return `faltam ${Math.floor(seconds / 3600)} h ${Math.round((seconds % 3600) / 60)} min`;
}

export function describeMedia({ video, audio, duration, size }: Media): string {
  const parts = video ? [`${video.width} × ${video.height}`, `${decimal.format(video.fps)} fps`] : ['Só som'];
  if (video && !audio) parts.push('sem som');
  return [...parts, formatLength(duration), formatSize(size)].join(' · ');
}
