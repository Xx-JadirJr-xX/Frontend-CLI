import type { CheckedReference, Reference } from '@tool/shared/scenario';
import { readProjectFile } from './files';
import { isSecretFile } from './names';

const plain = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Finds the line again by its text, the nearest one when there are several. */
export function checkAgainst(lines: string[], reference: Reference): CheckedReference {
  const { line, quote } = reference;
  const exists = line !== null && line >= 1 && line <= lines.length;
  // Of a longer piece, the first line says where it begins.
  const wanted = plain(quote.split('\n').find((text) => text.trim()) ?? '');
  if (!wanted) return { ...reference, state: exists || line === null ? 'found' : 'no-line' };
  const places = lines.flatMap((text, index) => (plain(text).includes(wanted) ? [index + 1] : []));
  if (!places.length) return { ...reference, state: exists || line === null ? 'changed' : 'no-line' };
  if (line === null) return { ...reference, line: places[0]!, state: 'found' };
  const nearest = places.reduce((best, place) => (Math.abs(place - line) < Math.abs(best - line) ? place : best));
  return { ...reference, line: nearest, state: nearest === line ? 'found' : 'moved' };
}

/** Compares what the scenarios point to with how the project is now. `description` is where the requirements are. */
export async function checkReferences(cwd: string, description: string | null, references: Reference[]): Promise<CheckedReference[]> {
  const requirements = plain(description ?? '').toLowerCase();
  const files = new Map<string, Promise<string[] | null>>();
  const linesOf = (file: string) => {
    const known = files.get(file) ?? readProjectFile(cwd, file).then((text) => text.split(/\r?\n/), () => null);
    files.set(file, known);
    return known;
  };
  return Promise.all(
    references.map(async (reference): Promise<CheckedReference> => {
      if (reference.file === null) return { ...reference, state: requirements.includes(plain(reference.quote).toLowerCase()) ? 'found' : 'no-requirement' };
      if (isSecretFile(reference.file.replaceAll('\\', '/'))) return { ...reference, state: 'secret' };
      const lines = await linesOf(reference.file);
      return lines ? checkAgainst(lines, reference) : { ...reference, state: 'no-file' };
    }),
  );
}
