/** A conflicted file is made of parts both sides agree on and parts where they differ. */
export type ConflictPart = { kind: 'same'; text: string } | { kind: 'conflict'; ours: string; theirs: string };

export type ConflictChoice = 'ours' | 'theirs' | 'ours-theirs' | 'theirs-ours';

export const DEFAULT_MARKER = 7;

/** Splits a file at the marks Git leaves in it. Returns null when the marks do not match up. */
export function parseConflicts(text: string, size = DEFAULT_MARKER): ConflictPart[] | null {
  const marks = new RegExp(`^(<{${size}}|\\|{${size}}|={${size}}|>{${size}})(?: .*)?\\r?\\n?$`);
  const parts: ConflictPart[] = [];
  let same = '';
  let ours = '';
  let theirs = '';
  let side: 'same' | 'ours' | 'base' | 'theirs' = 'same';
  // Keeps each line's own ending, so nothing but the choice changes in the file.
  for (const line of text.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const mark = marks.exec(line)?.[1]?.[0];
    if (mark === '<') {
      if (side !== 'same') return null;
      if (same) parts.push({ kind: 'same', text: same });
      same = '';
      side = 'ours';
    } else if (mark === '|' && side === 'ours') side = 'base';
    else if (mark === '=' && (side === 'ours' || side === 'base')) side = 'theirs';
    else if (mark === '>') {
      if (side !== 'theirs') return null;
      parts.push({ kind: 'conflict', ours, theirs });
      ours = '';
      theirs = '';
      side = 'same';
    } else if (side === 'same') same += line;
    else if (side === 'ours') ours += line;
    else if (side === 'theirs') theirs += line;
  }
  if (side !== 'same') return null;
  if (same) parts.push({ kind: 'same', text: same });
  return parts;
}

/** The file with a choice made for every conflict, in order. */
export function resolveParts(parts: ConflictPart[], choices: ConflictChoice[]): string {
  let index = 0;
  return parts
    .map((part) => {
      if (part.kind === 'same') return part.text;
      const choice = choices[index++];
      if (!choice) throw new Error('Falta escolher uma versão.');
      return { ours: part.ours, theirs: part.theirs, 'ours-theirs': joinSides(part.ours, part.theirs), 'theirs-ours': joinSides(part.theirs, part.ours) }[choice];
    })
    .join('');
}

/** The side at the end of a file may lack a line break. */
const joinSides = (first: string, second: string) => first + (first && !first.endsWith('\n') ? '\n' : '') + second;
