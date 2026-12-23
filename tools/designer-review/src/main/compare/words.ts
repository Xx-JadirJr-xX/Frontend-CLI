import type { Look } from '@tool/shared/look';

/** How each role is called, and whether it is a feminine word. */
const ROLES: Record<string, [name: string, feminine?: true]> = {
  button: ['Botão'],
  link: ['Link'],
  heading: ['Título'],
  textbox: ['Campo'],
  searchbox: ['Campo de busca'],
  combobox: ['Lista', true],
  listbox: ['Lista', true],
  checkbox: ['Caixa de seleção', true],
  radio: ['Opção', true],
  switch: ['Chave', true],
  tab: ['Aba', true],
  menuitem: ['Item do menu'],
  dialog: ['Janela', true],
  navigation: ['Menu'],
  banner: ['Cabeçalho'],
  contentinfo: ['Rodapé'],
  slider: ['Controle'],
  spinbutton: ['Campo'],
};
export const roleName = (role: string) => ROLES[role]?.[0].toLowerCase() ?? null;

const short = (text: string) => (text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text);

/** What to call something, so the user finds it on the screen. */
export function subjectOf(looks: Look[], at: number): string {
  const look = looks[at]!;
  const role = ROLES[look.role]?.[0];
  if (look.kind === 'page') return 'Página';
  if (look.kind === 'text') return `${role && look.role !== 'textbox' ? role : 'Texto'} “${short(look.text)}”`;
  if (look.kind === 'field') return `${role ?? 'Campo'} “${short(look.name || look.text || 'sem nome')}”`;
  if (look.kind === 'image') return look.name ? `Imagem “${short(look.name)}”` : `Imagem de ${size(look)}${near(looks, at)}`;
  if (look.name && role) return `${role} “${short(look.name)}”`;
  const inside = looks.find((other, index) => index > at && other.kind === 'text' && isInside(looks, index, at));
  return inside ? `${role ?? 'Caixa'} com “${short(inside.text)}”` : `Caixa de ${size(look)}${near(looks, at)}`;
}

const size = ({ rect }: Look) => `${Math.round(rect.width)} × ${Math.round(rect.height)}`;

export function isInside(looks: Look[], at: number, box: number): boolean {
  for (let parent = looks[at]!.parent; parent >= 0; parent = looks[parent]!.parent) if (parent === box) return true;
  return false;
}

/** Something with no name is told by what is written close to it. */
function near(looks: Look[], at: number): string {
  const { rect } = looks[at]!;
  let best: { far: number; text: string } | null = null;
  for (const { kind, text, rect: other } of looks) {
    if (kind !== 'text') continue;
    const x = Math.max(0, other.x - (rect.x + rect.width), rect.x - (other.x + other.width));
    const y = Math.max(0, other.y - (rect.y + rect.height), rect.y - (other.y + other.height));
    const far = Math.hypot(x, y);
    if (far < 80 && (!best || far < best.far)) best = { far, text };
  }
  return best ? ` perto de “${short(best.text)}”` : '';
}

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
export const px = (value: number) => `${number.format(value)} px`;
export const WEIGHTS: Record<number, string> = { 100: 'finíssimo', 200: 'extrafino', 300: 'fino', 400: 'normal', 500: 'médio', 600: 'seminegrito', 700: 'negrito', 800: 'extranegrito', 900: 'preto' };
export const weight = (value: number) => (WEIGHTS[value] ? `${value} (${WEIGHTS[value]})` : String(value));
