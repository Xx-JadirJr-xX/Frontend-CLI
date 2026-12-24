import { attempt, tell } from '@platform/renderer/notices';
import { Markdown } from '@platform/renderer/ui/Markdown';
import { Check, FileDown, LoaderCircle, Send, Sparkles, Square, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { coverageOf, countOf, VERDICTS, type Latest, type Verdict } from '@tool/shared/coverage';
import type { AgentChat, ReportFormat } from '@tool/shared/ipc';
import type { Project } from '@tool/shared/model';
import { openScreen, setDraft, startAgent, useReview } from '../store';
import { AiPicker, useAi, useAiReady } from './AiPicker';

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Whether the application follows the whole prototype, and the agent that finds it out. */
export function CoveragePanel({ project, onOpenScreen }: { project: Project; onOpenScreen: () => void }) {
  const { results, runs, chat, work, recording, drafts } = useReview();
  const { choice } = useAi();
  const ready = useAiReady();
  const note = drafts[project.id]?.note ?? '';
  const setNote = (next: string) => setDraft(project.id, { note: next });
  const [starting, setStarting] = useState(false);
  const [filter, setFilter] = useState<Verdict | null>(null);
  const times = new Map(runs.map(({ id, at }) => [id, at]));
  const latest: Record<string, Latest> = Object.fromEntries(Object.entries(results).map(([id, { runId, result }]) => [id, { at: times.get(runId) ?? 0, result }]));
  const coverage = coverageOf(project, latest);
  const { audit } = project;
  const mine = chat?.projectId === project.id ? chat : null;
  const isBusy = work !== null || recording !== null;
  const start = () => {
    setStarting(true);
    attempt(startAgent(project.id, choice, note).then(() => setNote('')).finally(() => setStarting(false)));
  };
  const save = (format: ReportFormat) => attempt(window.app.saveReport(project.id, null, format).then((path) => path && tell(`Relatório salvo em ${path}`)));

  return (
    <main className="coverage">
      <header>
        <h1>Cobertura</h1>
        <p className="muted">Cada tela do protótipo e o que as medidas dizem dela. Só fica conforme a tela que foi comparada e em que não sobrou nenhuma diferença, fora as que você ignorou.</p>
      </header>

      {mine ? (
        <Conversation chat={mine} />
      ) : (
        <form
          className="coverage-start"
          onSubmit={(event) => {
            event.preventDefault();
            start();
          }}
        >
          <h2>Revisar com a IA</h2>
          <p className="muted">Ela navega pela aplicação, compara todas as telas e escreve o resumo. As imagens e os textos dos dois lados vão para a IA escolhida. Ela não digita senhas, e pede a sua permissão antes de enviar, comprar ou apagar.</p>
          <label>
            <span>
              O que ela precisa saber <span className="muted">(opcional)</span>
            </span>
            <textarea className="field" rows={3} maxLength={5000} value={note} placeholder="Por exemplo: a tela de relatórios fica em Menu, Vendas. Não crie pedidos." onChange={(event) => setNote(event.target.value)} />
          </label>
          <div className="form-actions">
            <button className="button" data-kind="primary" disabled={isBusy || starting || !ready}>
              <Sparkles size={14} aria-hidden /> Revisar tudo
            </button>
            <AiPicker />
          </div>
        </form>
      )}

      {audit && (
        <section className="coverage-audit">
          <p className="muted">
            Revisão de {audit.by} começada em {date.format(audit.startedAt)}
            {audit.endedAt ? ` e terminada em ${date.format(audit.endedAt)}.` : ', ainda não terminada.'}
          </p>
          {audit.summary && <Markdown text={audit.summary} />}
        </section>
      )}

      <div role="radiogroup" aria-label="Vereditos" className="segments">
        <button role="radio" aria-checked={filter === null} onClick={() => setFilter(null)}>
          Todas <span className="count">{coverage.length}</span>
        </button>
        {(Object.keys(VERDICTS) as Verdict[]).map((verdict) => (
          <button key={verdict} role="radio" aria-checked={filter === verdict} onClick={() => setFilter(verdict)}>
            {VERDICTS[verdict]} <span className="count">{countOf(coverage, verdict)}</span>
          </button>
        ))}
      </div>
      <ul className="coverage-list">
        {coverage
          .filter(({ verdict }) => !filter || verdict === filter)
          .map(({ board, verdict, why, screens }) => (
            <li key={board.id} data-verdict={verdict}>
              <div>
                {screens[0] ? (
                  <button className="link" onClick={() => (openScreen(screens[0]!, 'result'), onOpenScreen())}>
                    {board.title}
                  </button>
                ) : (
                  <strong>{board.title}</strong>
                )}
                <p className="muted">{why}</p>
              </div>
              <span className="verdict">{VERDICTS[verdict]}</span>
            </li>
          ))}
      </ul>
      <div className="form-actions">
        <FileDown size={14} aria-hidden /> Relatório completo:
        <button className="link" onClick={() => save('html')}>
          HTML
        </button>
        <button className="link" onClick={() => save('markdown')}>
          Markdown
        </button>
      </div>
    </main>
  );
}

function Conversation({ chat }: { chat: AgentChat }) {
  const text = useReview(({ drafts }) => drafts[chat.projectId]?.message ?? '');
  const setText = (message: string) => setDraft(chat.projectId, { message });
  const list = useRef<HTMLDivElement>(null);
  const { lines, running, closed } = chat;
  const last = lines.at(-1);
  // Follows the end, unless the user went up to read.
  const isAtEnd = useRef(true);
  useEffect(() => {
    if (isAtEnd.current) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last?.text, lines.length]);
  const send = () => {
    if (!text.trim()) return;
    attempt(window.app.tellAgent(text).then(() => setText('')));
  };
  return (
    <section className="coverage-chat" aria-label="Conversa com a IA">
      <header>
        <h2>Revisar com a IA</h2>
        {running && !closed && (
          <button className="button" onClick={() => attempt(window.app.stopAgent())}>
            <Square size={12} aria-hidden /> Interromper
          </button>
        )}
        <button className="icon-button" aria-label="Encerrar a conversa" title="Encerrar a conversa" onClick={() => attempt(window.app.closeAgent())}>
          <X size={15} />
        </button>
      </header>
      <div ref={list} className="chat-lines" onScroll={({ currentTarget: { scrollTop, scrollHeight, clientHeight } }) => (isAtEnd.current = scrollHeight - scrollTop - clientHeight < 40)}>
        {lines.map((line) =>
          line.kind === 'action' ? (
            <p key={line.id} className="chat-action muted">
              {line.state === 'running' ? <LoaderCircle size={13} className="spin" aria-label="Em andamento" /> : line.state === 'ok' ? <Check size={13} aria-label="Feito" /> : <TriangleAlert size={13} className="warn" aria-label="Não funcionou" />} {line.text}
            </p>
          ) : line.kind === 'assistant' ? (
            <Markdown key={line.id} text={line.text} />
          ) : (
            <p key={line.id} className={line.kind === 'error' ? 'error' : 'chat-user'}>
              {line.text}
            </p>
          ),
        )}
        {running && !closed && last?.kind !== 'action' && (
          <p className="chat-action muted">
            <LoaderCircle size={13} className="spin" aria-hidden /> Pensando…
          </p>
        )}
      </div>
      {!closed && (
        <form
          className="chat-send"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <input className="field" aria-label="Mensagem para a IA" value={text} placeholder={running ? 'Diga algo enquanto ela trabalha' : 'Continue a conversa'} onChange={(event) => setText(event.target.value)} />
          <button className="button" disabled={!text.trim()}>
            <Send size={14} aria-hidden /> Enviar
          </button>
        </form>
      )}
    </section>
  );
}
