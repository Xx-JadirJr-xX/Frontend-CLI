import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { CodexProvider } from '@platform/main/providers/codex';
import { Creator } from '@tool/main/create';
import { encodePng } from '@tool/main/draw/png';
import { Library } from '@tool/main/library';
import type { Ai } from '@tool/shared/drawing';

// These tests may themselves run inside a Claude Code session.
for (const key of Object.keys(process.env)) if (/^(CLAUDE|ANTHROPIC_BASE_URL|CODEX_COMPANION)/.test(key)) delete process.env[key];

/** The cheapest there is. */
const ai: Ai = { provider: 'codex', model: 'gpt-6-luna', effort: 'low' };
const folder = mkdtempSync(join(tmpdir(), 'svg-icons-live-'));
const codex = new CodexProvider('0.0.0', () => {});
const library = new Library(join(folder, 'library.db'));
afterAll(() => {
  codex.dispose();
  library.close();
  console.log(folder);
});

const cwd = join(folder, 'empty');
mkdirSync(cwd);

it.concurrent('o Codex redesenha uma imagem', async () => {
  // A red ring on white.
  const size = 128;
  const data = Buffer.alloc(size * size * 4, 255);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (Math.abs(Math.hypot(x - 64, y - 64) - 40) < 8) data.set([220, 20, 20], (y * size + x) * 4);
  const path = join(folder, 'anel.png');
  writeFileSync(path, encodePng({ width: size, height: size, data }));
  const creator = new Creator({ providers: { claude: codex, codex }, library, cwd, onVariation: () => {} });
  const image = { id: 'i', name: 'anel.png' };
  const { drawings } = await creator.create('c', { description: 'o que está na imagem, com a mesma cor', style: 'free', grid: 64, colors: [], variations: 1, image, like: null }, ai, [{ ...image, kind: 'image', path }], null);
  writeFileSync(join(folder, 'anel.svg'), drawings[0]!.svg);
  expect(drawings[0]!.svg).toMatch(/<(?:circle|path|ellipse)[^>]*#[c-f]/i);
});

it.concurrent('o Codex cria duas variações de um ícone e ajusta uma', async () => {
  const seen: string[] = [];
  const creator = new Creator({ providers: { claude: codex, codex }, library, cwd, onVariation: (_, { name }) => seen.push(name) });
  const { drawings } = await creator.create('a', { description: 'um guarda-chuva aberto', style: 'line', grid: 24, colors: [], variations: 2, image: null, like: null }, ai, [], null);
  drawings.forEach(({ svg }, index) => writeFileSync(join(folder, `${index}.svg`), svg));
  expect(drawings).toHaveLength(2);
  expect(seen).toEqual(drawings.map(({ name }) => name));
  for (const { svg } of drawings) expect(svg).toMatch(/viewBox="0 0 24 24"[^>]*stroke="currentColor"|stroke="currentColor"[^>]*viewBox="0 0 24 24"/);
  const changed = await creator.adjust('b', drawings[0]!.svg, 'traço mais fino, com espessura 1', ai);
  writeFileSync(join(folder, 'ajuste.svg'), changed);
  expect(changed).not.toBe(drawings[0]!.svg);
  expect(changed).toContain('stroke-width="1"');
});
