import { LoaderCircle, RotateCcw, Square, Trophy } from 'lucide-react';
import { useDeferredValue, useEffect, useState, type UIEvent } from 'react';
import { attempt } from '@platform/renderer/notices';
import { CopyButton } from '@platform/renderer/ui/CopyButton';
import { formatTokens } from '@platform/renderer/ui/format';
import { Markdown } from '@platform/renderer/ui/Markdown';
import { PROVIDERS } from '@platform/shared/provider';
import { describe, effortName, STATUS_NAMES, type Answer } from '@tool/shared/comparison';
import { formatCost, formatDuration, formatNumber } from '@tool/shared/format';

interface Props {
  comparison: string;
  answer: Answer;
  plain: boolean;
  best: boolean;
  /** null when there is nothing to choose from yet. */
  onChoose: (() => void) | null;
  /** Whether it can be asked again. */
  retriable: boolean;
  onScroll: (event: UIEvent<HTMLElement>) => void;
}

/** One answer and what it cost. */
export function AnswerColumn({ comparison, answer, plain, best, onChoose, retriable, onScroll }: Props) {
  const { id, provider, modelName, effort, status, error, text } = answer;
  // Several answers grow at the same time. Drawing them must not hold back what the user does.
  const shown = useDeferredValue(text);
  const name = describe(answer);
  return (
    <section className="answer" aria-label={name} data-status={status} data-best={best || undefined}>
      <header>
        <div className="answer-title">
          <h2>
            <b data-provider={provider}>{PROVIDERS[provider].name}</b> {modelName} <span className="muted">{effortName(effort)}</span>
          </h2>
          {status === 'running' ? (
            <button className="button" onClick={() => attempt(window.app.stop(id))}>
              <Square size={11} aria-hidden /> Parar
            </button>
          ) : (
            <span className="answer-tools">
              {retriable && status !== 'done' && (
                <button className="icon-button" aria-label="Tentar de novo" title="Tentar de novo" onClick={() => attempt(window.app.retryAnswer(comparison, id))}>
                  <RotateCcw size={14} />
                </button>
              )}
              {text && <CopyButton text={text} label="Copiar resposta" />}
              {status === 'done' && onChoose && (
                <button className="button" aria-pressed={best} onClick={onChoose}>
                  <Trophy size={13} aria-hidden /> {best ? 'A melhor' : 'Escolher'}
                </button>
              )}
            </span>
          )}
        </div>
        <Facts answer={answer} />
      </header>
      <div className="answer-body" data-column tabIndex={0} aria-label={`Resposta de ${name}`} onScroll={onScroll}>
        {error && (
          <p className="answer-error" role="alert">
            {error}
          </p>
        )}
        {shown ? plain ? <pre className="plain">{shown}</pre> : <Markdown text={shown} /> : status === 'running' && <p className="muted">Pensando…</p>}
      </div>
    </section>
  );
}

function Facts({ answer: { provider, status, took, firstWord, spent, startedAt } }: { answer: Answer }) {
  return (
    <p className="answer-facts">
      <span data-status={status}>
        {status === 'running' && <LoaderCircle size={12} className="spin" aria-hidden />} {STATUS_NAMES[status]}
      </span>
      {status === 'running' ? <Clock since={startedAt ?? Date.now()} /> : took !== null && <span title={firstWord === null ? undefined : `Primeira palavra em ${formatDuration(firstWord)}`}>{formatDuration(took)}</span>}
      {spent && (
        <>
          <span title={`${formatNumber(spent.input)} de entrada, ${formatNumber(spent.cached)} deles já em cache, e ${formatNumber(spent.output)} de saída`}>
            {formatTokens(spent.input)} → {formatTokens(spent.output)} tokens
          </span>
          {spent.costUsd === null ? (
            <span title={`O ${PROVIDERS[provider].name} não informa o custo`}>custo não informado</span>
          ) : (
            <span title="Estimativa do Claude Code, e não uma cobrança">≈ {formatCost(spent.costUsd)}</span>
          )}
        </>
      )}
    </p>
  );
}

function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span>{formatDuration(Math.max(0, Math.floor((now - since) / 1000)) * 1000)}</span>;
}
