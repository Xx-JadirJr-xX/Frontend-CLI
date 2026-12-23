import { updateSettings } from '@platform/renderer/settings/useSettings';
import { FolderOpen } from 'lucide-react';
import { useState } from 'react';
import { PROVIDER_IDS, isReady } from '@platform/shared/provider';
import { loadChoices, saveChoices } from '../choices';
import { ProviderRow } from '@platform/renderer/agents/EnvironmentScreen';
import { Logo } from '../Logo';
import { errorText } from '@platform/renderer/ui/format';
import type { EnvironmentState } from '@platform/renderer/agents/useEnvironment';

/** Shown once, on the first start. Everything here can be done later somewhere else. */
export function WelcomeScreen({ statuses, checking, refresh }: EnvironmentState) {
  const [cwd, setCwd] = useState(() => loadChoices().cwd);
  const [error, setError] = useState<string | null>(null);
  const ready = PROVIDER_IDS.filter((id) => isReady(statuses[id]));

  const pickFolder = async () => {
    const folder = await window.app.pickFolder();
    if (!folder) return;
    setCwd(folder);
    saveChoices({ ...loadChoices(), cwd: folder });
  };
  const finish = () => {
    const choices = loadChoices();
    // Someone coming from an earlier version already has a preference.
    const provider = ready.includes(choices.provider) ? choices.provider : ready[0];
    if (provider) saveChoices({ ...choices, cwd, provider });
    updateSettings({ welcomed: true }).catch((reason: unknown) => setError(errorText(reason)));
  };

  return (
    <main className="welcome">
      <header>
        <Logo size={56} />
        <h1>Boas-vindas ao IA Desktop</h1>
        <p>O Claude e o Codex em um só lugar, usando os CLIs e as contas que você já tem.</p>
      </header>
      <section>
        <h2>1. Suas IAs</h2>
        <div className="provider-list">
          {PROVIDER_IDS.map((id) => (
            <ProviderRow key={id} id={id} status={statuses[id]} />
          ))}
        </div>
        <button className="link" disabled={checking} onClick={() => void refresh()}>
          {checking ? 'Verificando…' : 'Verificar de novo'}
        </button>
      </section>
      <section>
        <h2>2. Seu projeto</h2>
        <p>A IA trabalha em uma pasta por vez. O padrão é pedir a sua aprovação antes de alterar arquivos ou executar comandos, e você pode mudar isso em cada conversa.</p>
        <button className="button" onClick={() => void pickFolder()}>
          <FolderOpen size={15} aria-hidden /> {cwd ?? 'Escolher pasta'}
        </button>
      </section>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <footer>
        <button className="button" data-kind={ready.length ? 'primary' : undefined} onClick={finish}>
          {ready.length ? 'Começar' : 'Continuar sem uma IA pronta'}
        </button>
      </footer>
    </main>
  );
}
