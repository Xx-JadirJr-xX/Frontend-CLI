import { Check, Circle, LoaderCircle, PanelRight } from 'lucide-react';
import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Panel } from '../panel/Panel';
import { PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@shared/provider';
import { sessionStatus, type PlanStep, type SessionSnapshot, type TokenUsage } from '@shared/session';
import { useLayout } from '../shell/layout';
import { Splitter } from '../shell/Splitter';
import { useStored } from '../shell/useStored';
import { STATUS_LABEL } from '../Sidebar';
import { useApp } from '../store';
import { folderName, formatCost, formatTime, formatTokens } from '../ui/format';
import { Composer } from './Composer';
import { HandoffMenu, ReviewReturn } from './HandoffMenu';
import { RequestCard } from './RequestCard';
import { Timeline } from './Timeline';

const PANEL_WIDTH = 480;

interface Props {
  session: SessionSnapshot;
  statuses: Partial<Record<ProviderId, EnvStatus>>;
}

export function SessionScreen({ session, statuses }: Props) {
  const { items, requests, provider, cwd, plan, usage } = session;
  const status = sessionStatus(session);
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const panel = useLayout((state) => state.panel);
  const toggle = useLayout((state) => state.toggle);
  const [width, setWidth] = useStored('panel', PANEL_WIDTH);

  // Follows the conversation unless the user scrolled up to read.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element && following.current) element.scrollTop = element.scrollHeight;
  }, [items, requests, plan]);

  return (
    <main className="workspace" data-panel={panel || undefined} style={{ '--panel': `${width}px` } as CSSProperties}>
      <div className="session">
        <header className="session-head">
          <h1 title={session.title}>{session.title}</h1>
          <button className="icon-button" aria-label="Painel do projeto" aria-pressed={panel} onClick={() => toggle('panel')}>
            <PanelRight size={16} />
          </button>
          <p>
            <b data-provider={provider}>{PROVIDERS[provider].name}</b>
            <span title={cwd}>{folderName(session.project)}</span>
            {session.worktree && <code title={cwd}>{session.worktree.branch}</code>}
            <span className="session-status" data-status={status} role="status">
              {STATUS_LABEL[status]}
            </span>
          </p>
        </header>
        <div
          className="session-scroll"
          ref={scroller}
          tabIndex={-1}
          onScroll={({ currentTarget: element }) => {
            following.current = element.scrollHeight - element.scrollTop - element.clientHeight < 60;
          }}
        >
          <div className="session-column">
            <Timeline items={items} cwd={cwd} />
            {status === 'running' && (
              <p className="working">
                <LoaderCircle size={15} className="spin" aria-hidden /> Trabalhando
              </p>
            )}
            {requests.map((request) => (
              <RequestCard key={request.id} request={request} sessionId={session.id} provider={provider} cwd={cwd} />
            ))}
          </div>
        </div>
        <div className="session-foot">
          {plan.length > 0 && <Plan steps={plan} />}
          <ReviewReturn session={session} />
          <HandoffMenu session={session} ready={isReady(statuses[provider === 'claude' ? 'codex' : 'claude'])} />
          <Composer session={session} />
          <UsageLine session={session} usage={usage} />
        </div>
      </div>
      {panel && (
        <>
          <Splitter label="Largura do painel" side="right" keep={360} min={300} max={1100} value={width} onChange={setWidth} onReset={() => setWidth(PANEL_WIDTH)} />
          <Panel session={session} />
        </>
      )}
    </main>
  );
}

function Plan({ steps }: { steps: PlanStep[] }) {
  const done = steps.filter(({ status }) => status === 'done').length;
  const current = steps.find(({ status }) => status === 'running') ?? steps.find(({ status }) => status === 'pending');
  return (
    <details className="plan">
      <summary>
        <span className="muted">
          {done} de {steps.length}
        </span>
        {current?.text ?? 'Etapas concluídas'}
      </summary>
      <ol>
        {steps.map((step, index) => (
          <li key={index} data-status={step.status}>
            {step.status === 'done' ? (
              <Check size={14} aria-label="Concluída" />
            ) : step.status === 'running' ? (
              <LoaderCircle size={14} className="spin" aria-label="Em andamento" />
            ) : (
              <Circle size={14} aria-label="Pendente" />
            )}
            {step.text}
          </li>
        ))}
      </ol>
    </details>
  );
}

function UsageLine({ session, usage }: { session: SessionSnapshot; usage: TokenUsage | null }) {
  const limits = useApp((state) => state.limits[session.provider]);
  return (
    <p className="usage" data-testid="usage">
      {usage?.contextUsed && usage.contextWindow ? (
        <span title={`${formatTokens(usage.contextUsed)} de ${formatTokens(usage.contextWindow)} tokens`}>
          Contexto {Math.round((usage.contextUsed / usage.contextWindow) * 100)}%
        </span>
      ) : null}
      {usage && (
        <span title={`${formatTokens(usage.cached)} vieram do cache`}>
          {formatTokens(usage.input)} de entrada, {formatTokens(usage.output)} de saída
        </span>
      )}
      {usage?.costUsd != null && <span title="Estimativa do CLI, não é uma cobrança">≈ {formatCost(usage.costUsd)}</span>}
      {limits?.map(({ label, usedPercent, resetsAt }) => (
        <span key={label} title={resetsAt ? `Renova ${formatTime(resetsAt)}` : undefined}>
          Limite de {label}: {usedPercent}%
        </span>
      ))}
    </p>
  );
}
