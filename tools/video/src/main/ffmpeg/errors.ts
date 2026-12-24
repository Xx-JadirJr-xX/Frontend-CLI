/** What FFmpeg says, and what it means to the user. The first that is found counts. */
const KNOWN: [RegExp, string][] = [
  [/No space left on device|ENOSPC/i, 'O disco ficou cheio.'],
  [/moov atom not found|Invalid data found when processing input|EBML header parsing failed/i, 'O arquivo está incompleto, danificado ou não é um vídeo.'],
  [/Permission denied|EACCES|EPERM/i, 'O sistema não deixou ler ou gravar nessa pasta.'],
  [/No such file or directory|ENOENT/i, 'O arquivo não está mais onde estava.'],
  [/Decoder .* not found|Unknown decoder|no decoder/i, 'O formato deste vídeo não é conhecido.'],
  [/Cannot allocate memory|out of memory/i, 'Faltou memória para este vídeo. Tente uma resolução menor.'],
];

export const explain = (text: string): string | null => KNOWN.find(([sign]) => sign.test(text))?.[1] ?? null;

/** FFmpeg ended with an error. The message is for the user, and `details` is what it said. */
export class FfmpegError extends Error {
  constructor(
    readonly details: string,
    readonly code: number | null,
  ) {
    const last = details.trim().split(/\r?\n/).at(-1)?.slice(0, 300);
    super(explain(details) ?? `O FFmpeg não conseguiu terminar${last ? `: ${last}` : '.'}`);
    this.name = 'FfmpegError';
  }
}
