import { PERMISSIONS, type ModelOption, type PermissionLevel, type SessionSettings } from '@platform/shared/session';

const EFFORTS: Record<string, string> = { low: 'Esforço leve', medium: 'Esforço médio', high: 'Esforço alto', xhigh: 'Esforço muito alto', max: 'Esforço máximo', ultra: 'Esforço ultra' };

interface Props {
  settings: SessionSettings;
  models: ModelOption[];
  onChange: (changes: Partial<SessionSettings>) => void;
  disabled?: boolean;
}

export function SettingsFields({ settings, models, onChange, disabled }: Props) {
  // The CLI's own "default" entry and an unset model mean the same thing.
  const choices = models.filter(({ id }) => id !== 'default');
  const model = models.find(({ id }) => id === settings.model) ?? models.find(({ isDefault }) => isDefault);
  const efforts = model?.efforts ?? [];

  const changeModel = (id: string | null) => {
    const next = models.find((option) => option.id === id);
    const keepsEffort = !settings.effort || next?.efforts.includes(settings.effort);
    onChange({ model: id, ...(!keepsEffort && { effort: null }) });
  };

  return (
    <div className="settings">
      <label>
        <span className="visually-hidden">Modelo</span>
        <select value={settings.model ?? ''} disabled={disabled} onChange={(event) => changeModel(event.target.value || null)}>
          <option value="">Modelo padrão</option>
          {settings.model && !choices.some(({ id }) => id === settings.model) && <option value={settings.model}>{settings.model}</option>}
          {choices.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {efforts.length > 0 && (
        <label>
          <span className="visually-hidden">Esforço</span>
          <select value={settings.effort ?? ''} disabled={disabled} onChange={(event) => onChange({ effort: event.target.value || null })}>
            <option value="">Esforço padrão</option>
            {efforts.map((effort) => (
              <option key={effort} value={effort}>
                {EFFORTS[effort] ?? effort}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <span className="visually-hidden">Permissão</span>
        <select
          value={settings.permission}
          disabled={disabled}
          title={PERMISSIONS[settings.permission].description}
          onChange={(event) => onChange({ permission: event.target.value as PermissionLevel })}
        >
          {Object.entries(PERMISSIONS).map(([level, { label }]) => (
            <option key={level} value={level}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
