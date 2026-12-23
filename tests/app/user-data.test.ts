import { expect, it, vi } from 'vitest';
import { dataFolder } from '@app/main/user-data';

vi.mock('electron', () => ({ app: {} }));

it('quem já usava com o nome antigo continua com os mesmos dados', () => {
  const [appData, current] = ['C:\\dados', 'C:\\dados\\Dev Workstation'];
  expect(dataFolder(appData, current, (path) => path === 'C:\\dados\\IA Desktop\\ia-desktop.db')).toBe('C:\\dados\\IA Desktop');
  // Nobody there yet, or only an empty folder.
  expect(dataFolder(appData, current, (path) => path === 'C:\\dados\\IA Desktop')).toBe(current);
});
