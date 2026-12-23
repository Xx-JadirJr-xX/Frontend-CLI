const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 3 });
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export const formatNumber = (value: number): string => number.format(value);
export const formatCost = (value: number): string => usd.format(value);
export const formatDate = (timestamp: number): string => date.format(timestamp);

/** `0,8 s`, `42 s` or `3 min 5 s`. */
export function formatDuration(milliseconds: number): string {
  const seconds = milliseconds / 1000;
  if (seconds < 9.95) return `${number.format(seconds)} s`;
  const whole = Math.round(seconds);
  return whole < 60 ? `${whole} s` : `${Math.floor(whole / 60)} min ${whole % 60} s`;
}

export const average = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
