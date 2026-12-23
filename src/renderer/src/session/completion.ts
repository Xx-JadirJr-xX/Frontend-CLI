/** What is being completed: where it starts in the text and what was typed of it so far. */
export interface Trigger {
  kind: 'file' | 'command';
  start: number;
  query: string;
}

/** Looks back from the caret for something to complete. */
export function findTrigger(text: string, caret: number): Trigger | null {
  const before = text.slice(0, caret);
  // Only at the very start: that is where the CLIs look for a command.
  const command = /^\/(\S*)$/.exec(before);
  if (command) return { kind: 'command', start: 0, query: command[1]! };
  const mention = /(?:^|[\s([{])@("?)([^\s"@]*(?:(?<=")[^"\n]*)?)$/.exec(before);
  if (mention) return { kind: 'file', start: before.length - mention[1]!.length - mention[2]!.length - 1, query: mention[2]! };
  return null;
}

/** A path with spaces needs quotes to be read as one. */
export const mention = (path: string): string => (/\s/.test(path) ? `@"${path}"` : `@${path}`);

/** Puts the choice in place of what was typed, with a space to go on. */
export function complete(text: string, caret: number, { start }: Trigger, choice: string): { text: string; caret: number } {
  // The caret may be in the middle of what is being replaced.
  const quoted = text.slice(start, caret).includes('"');
  const rest = text.slice(caret).replace(quoted ? /^[^"\n]*"?/ : /^[^\s"]*/, '');
  const inserted = `${choice}${/^\s/.test(rest) ? '' : ' '}`;
  return { text: text.slice(0, start) + inserted + rest, caret: start + inserted.length + (inserted.endsWith(' ') ? 0 : 1) };
}
