import type { FileChange } from '@platform/shared/session';

const prefixed = (sign: string, text: string): string[] =>
  text === '' ? [] : text.replace(/\r?\n$/, '').split(/\r?\n/).map((line) => sign + line);

/** Shows a text replacement as a diff. Positions are unknown, so hunks carry no line numbers. */
export function replacementDiff(edits: { before: string; after: string }[]): string {
  return edits.map(({ before, after }) => ['@@', ...prefixed('-', before), ...prefixed('+', after)].join('\n')).join('\n');
}

/** What a Claude file tool is about to do, or null when the tool does not change files. */
export function claudeFileChange(tool: string, input: Record<string, unknown>): FileChange | null {
  const text = (key: string) => (typeof input[key] === 'string' ? (input[key] as string) : '');
  switch (tool) {
    case 'Write':
      return { path: text('file_path'), kind: 'add', diff: replacementDiff([{ before: '', after: text('content') }]) };
    case 'Edit':
      return {
        path: text('file_path'),
        kind: 'update',
        diff: replacementDiff([{ before: text('old_string'), after: text('new_string') }]),
      };
    case 'NotebookEdit':
      return {
        path: text('notebook_path'),
        kind: 'update',
        diff: replacementDiff([{ before: '', after: text('new_source') }]),
      };
    default:
      return null;
  }
}
