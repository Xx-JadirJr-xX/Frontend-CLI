/** A problem said in words for the user. Any other error is a technical one. */
export class ImageError extends Error {}

const KNOWN: [RegExp, string][] = [
  [/exceeds pixel limit|too large|dimensions/i, 'A imagem tem pixels demais para ser aberta com segurança.'],
  [/timeout/i, 'A imagem demorou demais para ser processada.'],
  [/out of memory|bad_alloc|allocat/i, 'Faltou memória para esta imagem.'],
];

/** Libraries explain failures in English and for programmers. */
export function friendlyError(error: unknown): string {
  if (error instanceof ImageError) return error.message;
  const technical = error instanceof Error ? error.message : String(error);
  return KNOWN.find(([pattern]) => pattern.test(technical))?.[1] ?? 'O arquivo está corrompido ou incompleto.';
}
