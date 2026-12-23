/** Characters Windows refuses in a name, and the ones that cannot be seen. */
const REFUSED = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;

/** Names Windows keeps for devices, with any extension. */
const RESERVED = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\..*)?$/i;

const MAX_LENGTH = 180;

/** What can be written inside `{}` in the name of the files. */
export interface NameParts {
  nome: string;
  largura: number;
  altura: number;
  n: number;
}

/** Turns `{nome}-{largura}` into a name Windows accepts, without the extension. What is not known stays as it was typed. */
export function fileName(template: string, parts: NameParts): string {
  const filled = (template.trim() || '{nome}').replace(/\{(nome|largura|altura|n)\}/g, (_, key: keyof NameParts) => String(parts[key]));
  // Windows drops dots and spaces at the end, and the file would have another name than the one shown.
  const clean = filled.replace(REFUSED, '_').slice(0, MAX_LENGTH).replace(/[. ]+$/, '').trimStart();
  if (!clean) return 'imagem';
  return RESERVED.test(clean) ? `_${clean}` : clean;
}

export const withoutExtension = (name: string): string => name.replace(/(?<=.)\.[^.]*$/, '');
