import { Check, Circle, LoaderCircle, PanelRight, X } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Panel } from '../panel/Panel';
import { PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import { sessionStatus, type PlanStep, type SessionSnapshot } from '@platform/shared/session';
import { useLayout } from '../shell/layout';
import { Splitter } from '@platform/renderer/shell/Splitter';
import { useStored } from '@platform/renderer/shell/useStored';
import { STATUS_LABEL } from '../Sidebar';
import { useApp } from '../store';
import { folderName } from '@platform/renderer/ui/format';
import { Composer } from './Composer';
import { focusComposer } from './focus';
import { HandoffMenu, ReviewReturn } from './HandoffMenu';
import { RequestCard } from './RequestCard';
import { Timeline } from './Timeline';

const PANEL_WIDTH = 480;
const SIDE_WIDTH = 520;

interface Props {
  session: SessionSnapshot;
  /** The other conversation on the screen, and on which side it is. */
  beside: { session: SessionSnapshot; side: 'left' | 'right' } | null;
  statuses: Partial<Record<ProviderId, EnvStatus>>;
}

/** One conversation, or two side by side, and the panel about the one with the focus. */
export function SessionScreen({ session, beside, statuses }: Props) {
  const panel = useLayout((state) => state.panel);
  const [panelWidth, setPanelWidth] = useStored('panel', PANEL_WIDTH);
  const [sideWidth, setSideWidth] = useStored('split', SIDE_WIDTH);
  const shown = !beside ? [session] : beside.side === 'left' ? [beside.session, session] : [session, beside.session];
  return (
    <main
      className="workspace"
      data-split={beside ? true : undefined}
      data-panel={panel || undefined}
      style={{ '--panel': `${panelWidth}px`, '--side': `${sideWidth}px` } as CSSProperties}
    >
      {shown.map((item, index) => (
        <Fragment key={item.id}>
          {index > 0 && (
            <Splitter label="Divisão entre as conversas" side="right" keep={320} min={320} max={1400} value={sideWidth} onChange={setSideWidth} onReset={() => setSideWidth(SIDE_WIDTH)} />
          )}
          <Conversation session={item} focused={item === session} split={beside !== null} statuses={statuses} />
        </Fragment>
      ))}
      {panel && (
        <>
          <Splitter label="Largura do painel" side="right" keep={320} min={300} max={1100} value={panelWidth} onChange={setPanelWidth} onReset={() => setPanelWidth(PANEL_WIDTH)} />
          {/* Two conversations about the same folder share it, with what is half written there. */}
          <Panel key={session.cwd} session={session} />
        </>
      )}
    </main>
  );
}

function Conversation({ session, focused, split, statuses }: { session: SessionSnapshot; focused: boolean; split: boolean; statuses: Props['statuses'] }) {
  const { items, requests, provider, cwd, plan, id } = session;
  const { panel, toggle } = useLayout();
  const { show, closeSide } = useApp();
  const status = sessionStatus(session);
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const section = useRef<HTMLElement>(null);

  // Typing always goes to the conversation that looks active.
  useEffect(() => {
    if (focused && split && !section.current?.contains(document.activeElement)) focusComposer();
  }, [focused, split]);

  // Follows the conversation unless the user scrolled up to read.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element && following.current) element.scrollTop = element.scrollHeight;
  }, [items, requests, plan]);

  const takeFocus = () => {
    if (!focused) show({ screen: 'session', id });
  };
  return (
    <section ref={section} className="session" aria-label={session.title} data-focused={focused || undefined} onFocusCapture={takeFocus} onPointerDownCapture={takeFocus}>
      <header className="session-head">
        <h1 title={session.title}>{session.title}</h1>
        <p>
          <b data-provider={provider}>{PROVIDERS[provider].name}</b>
          <span title={cwd}>{folderName(session.project)}</span>
          {session.worktree && <code title={cwd}>{session.worktree.branch}</code>}
          <span className="session-status" data-status={status} role="status">
            {STATUS_LABEL[status]}
          </span>
        </p>
        <span className="session-tools">
          {focused && (
            <button className="icon-button" aria-label="Painel do projeto" aria-pressed={panel} onClick={() => toggle('panel')}>
              <PanelRight size={16} />
            </button>
          )}
          {split && (
            <button className="icon-button" aria-label={`Tirar ${session.title} da tela`} title="Tirar da tela. A conversa continua aberta." onClick={() => closeSide(id)}>
              <X size={16} />
            </button>
          )}
        </span>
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
            <RequestCard key={request.id} request={request} sessionId={id} provider={provider} cwd={cwd} />
          ))}
        </div>
      </div>
      <div className="session-foot">
        {plan.length > 0 && <Plan steps={plan} />}
        <ReviewReturn session={session} />
        <HandoffMenu session={session} ready={isReady(statuses[provider === 'claude' ? 'codex' : 'claude'])} />
        <Composer session={session} focused={focused} />
      </div>
    </section>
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
