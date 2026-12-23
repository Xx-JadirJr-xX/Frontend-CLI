import { Check, CircleAlert, Copy, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { PROVIDER_IDS, PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@shared/provider';
import type { EnvironmentState } from './useEnvironment';

export function EnvironmentScreen({ statuses, checking, refresh }: EnvironmentState) {
  const ready = PROVIDER_IDS.filter((id) => isReady(statuses[id])).length;
  const summary = checking
    ? 'Consultando os CLIs instalados…'
    : ready === PROVIDER_IDS.length
      ? 'Os dois CLIs estão prontos para uso.'
      : ready === 0
        ? 'Nenhum CLI está pronto. Siga os passos abaixo.'
        : 'Um dos CLIs está pronto. O outro precisa de um passo seu.';

  return (
    <main className="environment">
      <header className="environment-head">
        <div>
          <h1>Ambiente</h1>
          <p aria-live="polite">{summary}</p>
        </div>
        <button className="button" onClick={() => void refresh()} disabled={checking}>
          <RefreshCw size={15} className={checking ? 'spin' : undefined} />
          Verificar de novo
        </button>
      </header>
      <div className="provider-list">
        {PROVIDER_IDS.map((id) => (
          <ProviderRow key={id} id={id} status={statuses[id]} />
        ))}
      </div>
      <p className="environment-note">
        O IA Desktop usa a conta em que você já entrou pelo terminal. Ele não faz login e não lê suas credenciais.
      </p>
    </main>
  );
}

function ProviderRow({ id, status }: { id: ProviderId; status: EnvStatus | undefined }) {
  const provider = PROVIDERS[id];
  return (
    <section className="provider" data-provider={id} data-testid={`provider-${id}`}>
      <div className="provider-title">
        <h2>{provider.name}</h2>
        <StateLabel status={status} />
      </div>
      {status?.installed && (
        <dl className="facts">
          <dt>Versão</dt>
          <dd>{status.version ?? 'Não identificada'}</dd>
          {status.authMethod && (
            <>
              <dt>Conta</dt>
              <dd>{status.authMethod}</dd>
            </>
          )}
          <dt>Local</dt>
          <dd className="mono">{status.path}</dd>
        </dl>
      )}
      <NextStep id={id} status={status} />
      {status?.warnings.map((warning) => (
        <p key={warning} className="notice">
          <TriangleAlert size={15} aria-hidden /> {warning}
        </p>
      ))}
    </section>
  );
}

function StateLabel({ status }: { status: EnvStatus | undefined }) {
  if (!status) {
    return (
      <span className="state">
        <LoaderCircle size={15} className="spin" aria-hidden /> Verificando
      </span>
    );
  }
  if (isReady(status)) {
    return (
      <span className="state" data-tone="ok">
        <Check size={15} aria-hidden /> Pronto
      </span>
    );
  }
  const label = status.error
    ? 'Falha na verificação'
    : !status.installed
      ? 'Não instalado'
      : status.auth === 'signed-out'
        ? 'Sem login'
        : 'Login não confirmado';
  return (
    <span className="state" data-tone="warn">
      <CircleAlert size={15} aria-hidden /> {label}
    </span>
  );
}

function NextStep({ id, status }: { id: ProviderId; status: EnvStatus | undefined }) {
  const provider = PROVIDERS[id];
  if (!status || isReady(status)) return null;
  if (status.error) return <p className="step">{status.error} Rode <code>{id} --version</code> no terminal para ver o problema.</p>;
  if (!status.installed) {
    return (
      <p className="step">
        Instale o CLI e verifique de novo.{' '}
        <button className="link" onClick={() => void window.app.openExternal(provider.installUrl)}>
          Abrir instruções de instalação
        </button>
      </p>
    );
  }
  return (
    <div className="step">
      <p>Entre na sua conta pelo terminal e verifique de novo:</p>
      <CopyableCommand command={provider.loginCommand} />
    </div>
  );
}

function CopyableCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="command">
      <code>{command}</code>
      <button className="icon-button" onClick={() => void copy()} aria-label={copied ? 'Copiado' : 'Copiar comando'}>
        {copied ? <Check size={15} /> : <Copy size={15} />}
      </button>
    </div>
  );
}
