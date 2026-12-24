import { useState, type ReactNode } from 'react';
import { PROVIDER_IDS, PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import { PERMISSIONS } from '@platform/shared/session';
import { SIZE_RANGE, type AppSettings, type SettingsChange, type Theme } from '@platform/shared/settings';
import { SettingsFields } from '../agents/SettingsFields';
import { useModels } from '../agents/useModels';
import { updateSettings, useSettings } from './useSettings';
import { errorText } from '../ui/format';

const THEMES: Record<Theme, string> = { system: 'Igual ao sistema', light: 'Claro', dark: 'Escuro' };

/** What is common to every app. `children` are the sections that only one of them has. */
export function SettingsScreen({ statuses, children }: { statuses: Partial<Record<ProviderId, EnvStatus>>; children?: ReactNode }) {
  const settings = useSettings();
  const [error, setError] = useState<string | null>(null);
  const change = (changes: SettingsChange) => {
    setError(null);
    updateSettings(changes).catch((reason: unknown) => setError(errorText(reason)));
  };
  return (
    <main className="page settings-screen">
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
        <h2>Avisos</h2>
        <Row label="Avisar quando uma conversa terminar ou precisar de você" hint="Só quando a ferramenta não está em primeiro plano.">
          <input
            type="checkbox"
            className="switch"
            aria-label="Avisar quando uma conversa terminar ou precisar de você"
            checked={settings.notifications}
            onChange={(event) => change({ notifications: event.target.checked })}
          />
        </Row>
      </section>
      {children}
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
