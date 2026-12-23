import type { Box, Font, Look } from '../src/shared/look';

const FONT: Font = { color: '#1C2029', fontSize: 16, fontWeight: 400, fontFamily: 'Segoe UI', fontFingerprint: 700, italic: false, decoration: '', letterSpacing: 0, lineHeight: null };
const BOX: Box = { background: '#FFFFFF', picture: '', borders: ['0', '0', '0', '0'], radius: [0, 0, 0, 0], shadow: '', outline: '' };

type Place = [x: number, y: number, width: number, height: number];
type Change = Partial<Omit<Look, 'font' | 'box'>> & { font?: Partial<Font>; box?: Partial<Box> };

const look = (kind: Look['kind'], [x, y, width, height]: Place, { font, box, ...change }: Change): Look => ({
  kind, role: 'generic', name: '', text: '', rect: { x, y, width, height }, parent: 0, lines: kind === 'text' ? 1 : 0, link: '', state: '', opacity: 1,
  font: kind === 'text' || kind === 'field' ? { ...FONT, ...font } : null,
  box: kind === 'image' || kind === 'text' ? null : { ...BOX, ...box },
  ...change,
});
export const page = (width = 1280, height = 800, change: Change = {}) => look('page', [0, 0, width, height], { parent: -1, role: 'document', ...change });
export const box = (place: Place, change: Change = {}) => look('box', place, change);
export const text = (words: string, place: Place, change: Change = {}) => look('text', place, { text: words, ...change });
export const image = (place: Place, change: Change = {}) => look('image', place, { role: 'image', ...change });
export const field = (place: Place, change: Change = {}) => look('field', place, { role: 'textbox', ...change });
