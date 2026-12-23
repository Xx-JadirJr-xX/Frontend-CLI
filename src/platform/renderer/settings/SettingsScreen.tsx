import { useState, type ReactNode } from 'react';
import { PROVIDER_IDS, PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import { PERMISSIONS } from '@platform/shared/session';
import { SIZE_RANGE, type AppSettings, type SettingsChange, type Theme } from '@platform/shared/settings';
import { SettingsFields } from '../agents/SettingsFields';
import { useModels } from '../agents/useModels';
import { updateSettings, useSettings } from './useSettings';
import { errorText } from '../ui/format';
import { ShortcutField } from './ShortcutField';

const THEMES: Record<Theme, string> = { system: 'Igual ao Windows', light: 'Claro', dark: 'Escuro' };

export function SettingsScreen({ statuses }: { statuses: Partial<Record<ProviderId, EnvStatus>> }) {
  const settings = useSettings();
  const [error, setError] = useState<string | null>(null);
  const change = (changes: SettingsChange) => {
    setError(null);
    updateSettings(changes).catch((reason: unknown) => setError(errorText(reason)));
  };
  return (
    <main className="settings-screen">
      <h1>Configurações</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <section>
        <h2>Aparência</h2>
        <Row label="Tema">
          <select aria-label="Tema" value={settings.theme} onChange={(event) => change({ theme: event.target.value as Theme })}>
            {Object.entries(THEMES).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </Row>
        <SizeRow label="Tamanho do texto" value={settings.textSize} onChange={(textSize) => change({ textSize })} />
        <SizeRow label="Tamanho do código" value={settings.codeSize} onChange={(codeSize) => change({ codeSize })} />
      </section>
      <section>
        <h2>Novas conversas</h2>
        <p className="hint">Valem para as próximas. Em cada conversa você ainda pode escolher outra coisa.</p>
        {PROVIDER_IDS.map((id) => (
          <Defaults
            key={id}
            provider={id}
            ready={isReady(statuses[id])}
            settings={settings}
            onChange={(changes) => change({ defaults: { [id]: changes } })}
          />
        ))}
      </section>
      <section>
        <h2>Fora da janela</h2>
        <Row label="Atalho para abrir o app" hint="Funciona em qualquer programa. Com o app aberto na frente, o esconde.">
          <ShortcutField value={settings.globalShortcut} onChange={(globalShortcut) => change({ globalShortcut })} />
        </Row>
        <Row label="Continuar na bandeja ao fechar" hint="As conversas seguem trabalhando. Para sair de vez, use o ícone perto do relógio.">
          <input type="checkbox" aria-label="Continuar na bandeja ao fechar" checked={settings.keepInTray} onChange={(event) => change({ keepInTray: event.target.checked })} />
        </Row>
        <Row label="Avisar quando uma conversa terminar ou precisar de você" hint="Só quando o app não está em primeiro plano.">
          <input
            type="checkbox"
            aria-label="Avisar quando uma conversa terminar ou precisar de você"
            checked={settings.notifications}
            onChange={(event) => change({ notifications: event.target.checked })}
          />
        </Row>
      </section>
    </main>
  );
}

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="settings-row">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      {children}
    </div>
  );
}

function SizeRow({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <Row label={label}>
      <span className="stepper">
        <button className="button" aria-label={`Diminuir ${label.toLowerCase()}`} disabled={value <= SIZE_RANGE.min} onClick={() => onChange(value - 1)}>
          −
        </button>
        <output aria-label={label}>{value}</output>
        <button className="button" aria-label={`Aumentar ${label.toLowerCase()}`} disabled={value >= SIZE_RANGE.max} onClick={() => onChange(value + 1)}>
          +
        </button>
      </span>
    </Row>
  );
}

function Defaults({ provider, ready, settings, onChange }: {
  provider: ProviderId;
  ready: boolean;
  settings: AppSettings;
  onChange: (changes: Partial<AppSettings['defaults'][ProviderId]>) => void;
}) {
  const models = useModels(provider, ready);
  const current = settings.defaults[provider];
  return (
    <Row label={PROVIDERS[provider].name} hint={`${PERMISSIONS[current.permission].description}.`}>
      <SettingsFields settings={current} models={models} onChange={onChange} />
    </Row>
  );
}
