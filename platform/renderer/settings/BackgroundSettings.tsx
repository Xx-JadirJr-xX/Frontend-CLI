import { attempt } from '../notices';
import { Row } from './SettingsScreen';
import { ShortcutField } from './ShortcutField';
import { updateSettings, useSettings } from './useSettings';

/** For an app that runs with `background`: how it is when its window is closed or behind others. */
export function BackgroundSettings({ name }: { name: string }) {
  const { globalShortcut, keepInTray } = useSettings();
  return (
    <section>
      <h2>{name} fora da janela</h2>
      <Row label="Atalho para abrir o app" hint="Funciona em qualquer programa. Com o app aberto na frente, o esconde.">
        <ShortcutField value={globalShortcut} onChange={(value) => attempt(updateSettings({ globalShortcut: value }))} />
      </Row>
      <Row label="Continuar na bandeja ao fechar" hint="As conversas seguem trabalhando. Para sair de vez, use o ícone perto do relógio.">
        <input type="checkbox" className="switch" aria-label="Continuar na bandeja ao fechar" checked={keepInTray} onChange={(event) => attempt(updateSettings({ keepInTray: event.target.checked }))} />
      </Row>
    </section>
  );
}
