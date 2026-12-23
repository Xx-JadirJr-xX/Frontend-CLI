export interface DiffLine {
  kind: 'add' | 'del' | 'same' | 'hunk';
  text: string;
  /** Line in the new file or, for a removed line, in the old one. */
  number: number | null;
}

/** Splits a unified diff into numbered lines, without the headers that name the files. */
export function parseDiff(diff: string): DiffLine[] {
  const lines: DiffLine[] = [];
  let before = 0;
  let after = 0;
  let inside = false;
  for (const line of diff.replace(/\n$/, '').split('\n')) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
    if (hunk) {
      before = Number(hunk[1]);
      after = Number(hunk[2]);
      inside = true;
      lines.push({ kind: 'hunk', text: hunk[3]!.trim(), number: null });
    } else if (line.startsWith('diff --git ')) inside = false;
    else if (!inside || line.startsWith('\\')) continue;
    else if (line.startsWith('+')) lines.push({ kind: 'add', text: line.slice(1), number: after++ });
    else if (line.startsWith('-')) lines.push({ kind: 'del', text: line.slice(1), number: before++ });
    else {
      lines.push({ kind: 'same', text: line.slice(1), number: after++ });
      before += 1;
    }
  }
  return lines;
}

/** The comment as an instruction the agent can locate in the project. */
export function lineComment(path: string, line: DiffLine, comment: string): string {
  const place = line.kind === 'del' ? `linha ${line.number} da versão anterior` : `linha ${line.number}`;
  return `Em ${path}, ${place} (\`${line.text.trim().slice(0, 120)}\`): ${comment.trim()}`;
}
