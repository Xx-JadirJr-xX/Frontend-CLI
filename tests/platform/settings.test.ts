import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@platform/shared/settings';
import { readSettings, SettingsFile, settingsChange } from '@platform/main/settings';

describe('configurações', () => {
  let dir: string;
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'ia-desktop-set-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('aproveita o que é válido e ignora o resto', () => {
    expect(readSettings({ theme: 'dark', textSize: 900, antigo: 1 })).toEqual({ ...DEFAULT_SETTINGS, theme: 'dark' });
    expect(readSettings('lixo')).toEqual(DEFAULT_SETTINGS);
  });

  it('guarda, avisa e sobrevive a um arquivo danificado', () => {
    const file = join(dir, 'settings.json');
    const onChange = vi.fn();
    new SettingsFile(file, onChange).update({ codeSize: 15 });
    expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, codeSize: 15 });
    expect(new SettingsFile(file, onChange).get().codeSize).toBe(15);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ codeSize: 15 });
    writeFileSync(file, '{ quebrado');
    expect(new SettingsFile(file, onChange).get()).toEqual(DEFAULT_SETTINGS);
  });

  it('duas mudanças seguidas nos padrões não se anulam', () => {
    const file = new SettingsFile(join(dir, 'settings.json'), () => {});
    file.update({ defaults: { codex: { model: 'a' } } });
    file.update({ defaults: { codex: { permission: 'edits' }, claude: { model: 'b' } } });
    expect(file.get().defaults).toEqual({
      claude: { model: 'b', effort: null, permission: 'ask' },
      codex: { model: 'a', effort: null, permission: 'edits' },
    });
  });

  it('recusa mudanças fora do contrato', () => {
    expect(settingsChange.safeParse({ theme: 'rosa' }).success).toBe(false);
    expect(settingsChange.safeParse({ outra: 1 }).success).toBe(false);
  });
});
