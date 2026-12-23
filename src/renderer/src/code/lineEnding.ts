/** The ending most lines have. */
export const lineEnding = (text: string) => ((text.match(/\r\n/g)?.length ?? 0) > (text.match(/(?<!\r)\n/g)?.length ?? 0) ? '\r\n' : '\n');
