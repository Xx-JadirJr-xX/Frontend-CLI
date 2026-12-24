import { Check, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { AGENT_SERVER } from '@platform/shared/agent';
import { isReady, PROVIDER_IDS, PROVIDERS, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import type { AgentLinkState } from '@tool/shared/ipc';

/** Lets the agents use the tools, wherever they run. */
export function AgentLinks({ statuses }: { statuses: Partial<Record<ProviderId, EnvStatus>> }) {
  return (
    <section className="agent-links" aria-labelledby="agent-links">
      <h2 id="agent-links">Ferramentas para os agentes</h2>
      <p>
        Conectado, o CLI usa sozinho as ferramentas daqui que atendem a agentes, como a Designer Review: no terminal, no IA Desktop e onde mais ele rodar. O que ele fizer aparece na janela da ferramenta, que pede a sua permissão antes de começar.
      </p>
      <ul>
        {PROVIDER_IDS.filter((id) => statuses[id]?.installed).map((id) => (
          <AgentLink key={id} id={id} isReady={isReady(statuses[id])} />
        ))}
      </ul>
      <p>
        Isso acrescenta o servidor MCP <code>{AGENT_SERVER}</code> às configurações do CLI, para todos os projetos. Vale a partir da próxima conversa.
      </p>
    </section>
  );
}

function AgentLink({ id, isReady: ready }: { id: ProviderId; isReady: boolean }) {
  const [state, setState] = useState<AgentLinkState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let isHere = true;
    window.app.agentLink(id).then((found) => isHere && setState(found), () => isHere && setState('off'));
    return () => void (isHere = false);
  }, [id]);
  const { name } = PROVIDERS[id];
  const change = (on: boolean) => {
    setBusy(true);
    attempt(window.app.setAgentLink(id, on).then(setState).finally(() => setBusy(false)));
  };
  return (
    <li data-testid={`agent-link-${id}`}>
      <strong>{name}</strong>
      {state === null || busy ? (
        <span className="state">
          <LoaderCircle size={15} className="spin" aria-hidden /> {busy ? 'Mudando' : 'Verificando'}
        </span>
      ) : state === 'on' ? (
        <span className="state" data-tone="ok">
          <Check size={15} aria-hidden /> Conectado
        </span>
      ) : state === 'other' ? (
        <span className="state" data-tone="warn">
          <TriangleAlert size={15} aria-hidden /> Já existe um servidor com esse nome, de outra instalação
        </span>
      ) : (
        <span className="state">Desconectado</span>
      )}
      {state === 'on' ? (
        <button className="button" disabled={busy} aria-label={`Desconectar o ${name}`} onClick={() => change(false)}>
          Desconectar
        </button>
      ) : (
        <button className="button" disabled={busy || !ready || state !== 'off'} aria-label={`Conectar o ${name}`} onClick={() => change(true)}>
          Conectar
        </button>
      )}
    </li>
  );
}
