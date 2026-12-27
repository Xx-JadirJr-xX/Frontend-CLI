import { attempt, tell } from '@platform/renderer/notices';
import { CODE_SEVERITIES, FINDING_STATUS, nameOfSource, PULL_VERDICTS, relevant, type CodeFinding } from '@platform/shared/pull';
import { Check, CircleDashed, CircleMinus, CircleX, FileDown, GitPullRequest, LoaderCircle, Minus, MousePointer2, Play, Square, SquareCheck, TriangleAlert } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { ReportFormat } from '@tool/shared/ipc';
import { AREAS, CATEGORIES, COMMANDS, decide, DESIGN_STATUS, OUTCOMES, STAGES, type Outcome, type Review, type Scenario, type StageId } from '@tool/shared/review';
import { CommandsForm } from './CommandsForm';
import { useCanStart } from './options';
import { Pictures } from './Pictures';
import { isRunning, openTab, startReview, useReviews, type Tab } from './store';

export function ReviewScreen({ review }: { review: Review }) {
  const tab = useReviews((state) => state.tab);
  const canStart = useCanStart();
  const [starting, setStarting] = useState(false);
  const { info, scenarios, design, stages, asking } = review;
  const running = isRunning(review);
  const driving = running && (stages.execute.status === 'running' || stages.design.status === 'running');
  const passed = scenarios.filter(({ status }) => status === 'passed').length;
  const tabs: { id: Tab; label: string; count?: string }[] = [
    { id: 'verdict', label: running ? 'Andamento' : 'Veredito' },
    { id: 'scenarios', label: 'Cenários', ...(scenarios.length && { count: `${passed}/${scenarios.length}` }) },
    { id: 'findings', label: 'Código', ...(review.findings.length && { count: String(relevant(review.findings).length) }) },
    { id: 'design', label: 'Visual e uso', ...(design.length && { count: String(design.filter(({ status }) => status === 'problem').length) }) },
    { id: 'log', label: 'Registro' },
  ];
  const again = () => {
    setStarting(true);
    attempt(startReview({ again: review.id }).finally(() => setStarting(false)));
  };
  return (
    <main className="review">
      <header>
        <div>
          <h1>{info?.title || nameOfSource(review.source)}</h1>
          <p className="muted">
            <GitPullRequest size={14} aria-hidden /> {nameOfSource(review.source)}
            {info && `, de ${info.headRef} para ${info.baseRef}. +${info.additions} −${info.deletions} em ${info.files.length} ${info.files.length === 1 ? 'arquivo' : 'arquivos'}.`}
          </p>
        </div>
        {running ? (
          <button className="button" onClick={() => attempt(window.app.stopReview())}>
            <Square size={12} aria-hidden /> Interromper
          </button>
        ) : (
          <button className="button" disabled={starting || !canStart} onClick={again}>
            <Play size={14} aria-hidden /> Revisar de novo
          </button>
        )}
      </header>
      {driving && (
        <p className="notice" role="status">
          <MousePointer2 size={16} aria-hidden /> A IA está usando o aplicativo com o mouse e o teclado. Não mexa neles até terminar, ou o teste recomeça.
        </p>
      )}
      {asking && <CommandsForm key={review.id} review={review} asking={asking} />}
      <div className="tabs" role="tablist" aria-label="Partes da revisão">
        {tabs.map(({ id, label, count }) => (
          <button key={id} role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="review-part" onClick={() => openTab(id)}>
            {label} {count && <span className="muted">{count}</span>}
          </button>
        ))}
      </div>
      <div id="review-part" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'verdict' && <Verdict review={review} />}
        {tab === 'scenarios' && <Scenarios review={review} />}
        {tab === 'findings' && <Findings review={review} />}
        {tab === 'design' && <Design review={review} />}
        {tab === 'log' && <Log review={review} />}
      </div>
    </main>
  );
}

const STAGE_ICONS = {
  waiting: <CircleDashed size={14} className="muted" aria-label="Esperando" />,
  running: <LoaderCircle size={14} className="spin" aria-label="Em andamento" />,
  done: <Check size={14} className="good" aria-label="Feita" />,
  failed: <TriangleAlert size={14} className="fair" aria-label="Falhou" />,
  skipped: <Minus size={14} className="muted" aria-label="Não foi feita" />,
};

function Verdict({ review }: { review: Review }) {
  const { stages, understanding, runs, gaps, notes, source } = review;
  const result = decide(review);
  const save = (format: ReportFormat) => attempt(window.app.saveReport(review.id, format).then((path) => path && tell(`Relatório salvo em ${path}`)));
  return (
    <>
      {result && (
        <section className="panel pull-verdict" data-pull={result.verdict}>
          <h2>{PULL_VERDICTS[result.verdict]}</h2>
          <ul>
            {result.reasons.map((reason, index) => (
              <li key={index}>{reason}</li>
            ))}
          </ul>
        </section>
      )}
      {result && (
        <div className="form-actions">
          <FileDown size={14} aria-hidden /> Relatório:
          <button className="link" onClick={() => save('html')}>
            HTML
          </button>
          <button className="link" onClick={() => save('markdown')}>
            Markdown
          </button>
          <button className="link" onClick={() => save('json')}>
            JSON
          </button>
          {source.kind === 'github' && (
            <button className="link" onClick={() => attempt(window.app.commentReview(review.id).then((done) => done && tell('Relatório publicado na PR.')))}>
              Comentar na PR
            </button>
          )}
        </div>
      )}
      <section>
        <h2>Etapas</h2>
        <ul className="stages">
          {(Object.keys(STAGES) as StageId[]).map((id) => (
            <li key={id}>
              {STAGE_ICONS[stages[id].status]} {STAGES[id]} <span className="muted">{stages[id].detail}</span>
            </li>
          ))}
        </ul>
      </section>
      {understanding?.summary && (
        <section>
          <h2>O que muda</h2>
          <p>{understanding.summary}</p>
        </section>
      )}
      {!!runs.length && (
        <section>
          <h2>Comandos</h2>
          <ul className="stages">
            {runs.map(({ name, command, ok, code, seconds }) => (
              <li key={name}>
                {STAGE_ICONS[ok ? 'done' : 'failed']} {COMMANDS[name]} <code>{command}</code>{' '}
                <span className="muted">
                  {ok ? 'certo' : code === null ? 'passou do tempo' : `código ${code}`}, {seconds} s
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {gaps.length + notes.length > 0 && (
        <section>
          <h2>O que ficou de fora</h2>
          <ul>
            {[...gaps, ...notes].map((text, index) => (
              <li key={index}>{text}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const OUTCOME_ICONS: Record<Outcome, ReactNode> = {
  waiting: <CircleDashed size={16} className="muted" aria-hidden />,
  running: <LoaderCircle size={16} className="spin" aria-hidden />,
  passed: <SquareCheck size={16} className="good" aria-hidden />,
  failed: <CircleX size={16} className="bad" aria-hidden />,
  blocked: <CircleMinus size={16} className="fair" aria-hidden />,
  untested: <Square size={16} className="muted" aria-hidden />,
};

/** Names and texts, without the ones that have nothing to say. */
function Details({ of }: { of: Record<string, string> }) {
  return (
    <dl>
      {Object.entries(of).map(
        ([name, text]) =>
          text && (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

function Scenarios({ review }: { review: Review }) {
  const { scenarios, stages } = review;
  if (!scenarios.length) return <p className="muted">{stages.scenarios.status === 'failed' ? 'Os cenários não puderam ser criados.' : isRunning(review) ? 'A IA cria os cenários depois de ler o código.' : 'Nenhum cenário foi criado.'}</p>;
  return (
    <ul className="rows">
      {scenarios.map((scenario) => (
        <ScenarioRow key={scenario.id} reviewId={review.id} scenario={scenario} />
      ))}
    </ul>
  );
}

function ScenarioRow({ reviewId, scenario }: { reviewId: string; scenario: Scenario }) {
  const { id, title, status, category, priority, kind, before, steps, expected, observed, problems, pictures, by } = scenario;
  // The pictures are only read when someone looks.
  const [open, setOpen] = useState(false);
  return (
    <li data-outcome={status}>
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>
          {OUTCOME_ICONS[status]}
          <span>
            <strong>
              {id}. {title}
            </strong>
            <span className="muted">
              {CATEGORIES[category]}, prioridade {CODE_SEVERITIES[priority].toLowerCase()}
              {kind === 'tests' && ', pelos testes do projeto'}
              {by && `. Executado pelo ${by}`}
            </span>
          </span>
          <span className="verdict">{OUTCOMES[status]}</span>
        </summary>
        {open && (
          <>
            <Details of={{ Antes: before }} />
            <ol>
              {steps.map((step, index) => (
                <li key={index}>
                  {step.text} <span className="muted">{OUTCOMES[step.status]}</span>
                  {step.note && <p className="muted">{step.note}</p>}
                </li>
              ))}
            </ol>
            <Details of={{ Esperado: expected, Observado: observed }} />
            {problems.map((problem, index) => (
              <p key={index} className="problem">
                <span className="verdict" data-severity={problem.severity}>
                  {CODE_SEVERITIES[problem.severity]}
                </span>{' '}
                <strong>{problem.title}</strong> {problem.text}
              </p>
            ))}
            <Pictures id={reviewId} names={pictures} />
          </>
        )}
      </details>
    </li>
  );
}

function Findings({ review }: { review: Review }) {
  const found = relevant(review.findings);
  const refuted = review.findings.length - found.length;
  return (
    <>
      {found.length ? (
        <ul className="rows">
          {found.map((finding) => (
            <FindingRow key={finding.id} finding={finding} />
          ))}
        </ul>
      ) : (
        <p className="muted">{review.stages.code.status === 'done' ? 'Nenhum achado.' : isRunning(review) ? 'Ainda nada.' : 'O código não foi revisado.'}</p>
      )}
      {refuted > 0 && <p className="muted">{refuted === 1 ? '1 achado foi refutado na conferência e não conta.' : `${refuted} achados foram refutados na conferência e não contam.`}</p>}
    </>
  );
}

function FindingRow({ finding }: { finding: CodeFinding }) {
  const { id, title, file, line, lens, severity, status, scenario, evidence, fix, note, by, checkedBy } = finding;
  return (
    <li>
      <details>
        <summary>
          <span>
            <strong>
              {id}. {title}
            </strong>
            <span className="muted">
              {file && <code>{`${file}${line ? `:${line}` : ''}`}</code>} {lens}. {FINDING_STATUS[status]}
              {by && `. Achado pelo ${by}`}
              {checkedBy && (checkedBy === by ? ', conferido em outra conversa' : `, conferido pelo ${checkedBy}`)}
            </span>
          </span>
          <span className="verdict" data-severity={severity}>
            {CODE_SEVERITIES[severity]}
          </span>
        </summary>
        <Details of={{ 'Como acontece': scenario, Prova: evidence, Correção: fix, Conferência: note }} />
      </details>
    </li>
  );
}

function Design({ review }: { review: Review }) {
  const { design, stages } = review;
  if (!design.length) return <p className="muted">{isRunning(review) ? 'O visual é avaliado por último, com o app aberto.' : `O visual não foi avaliado. ${stages.design.detail}`}</p>;
  return (
    <ul className="rows">
      {design.map(({ area, criterion, status, severity, note, fix, pictures }, index) => (
        <li key={index}>
          <div className="design-row">
            <span>
              <strong>{criterion}</strong>
              <span className="muted">{AREAS[area]}</span>
            </span>
            <span className="verdict" data-design={status} data-severity={status === 'problem' ? severity : undefined}>
              {DESIGN_STATUS[status]}
              {status === 'problem' && `, ${CODE_SEVERITIES[severity].toLowerCase()}`}
            </span>
          </div>
          <Details of={{ 'O que foi visto': note, Correção: fix }} />
          <Pictures id={review.id} names={pictures} />
        </li>
      ))}
    </ul>
  );
}

function Log({ review }: { review: Review }) {
  const [names, setNames] = useState<string[]>([]);
  const [name, setName] = useState('review.log');
  const [text, setText] = useState('');
  useEffect(() => {
    let current = true;
    const read = async () => {
      const [known, content] = await Promise.all([window.app.logs(review.id), window.app.readLog(review.id, name).catch(() => '')]);
      if (!current) return;
      setNames(known);
      setText(content);
    };
    attempt(read());
    return () => {
      current = false;
    };
  }, [review.id, review.updatedAt, name]);
  return (
    <>
      <label className="log-choice">
        Arquivo
        <select className="field" value={name} onChange={(event) => setName(event.target.value)}>
          {[...new Set(['review.log', ...names])].map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      </label>
      <pre className="log" tabIndex={0} aria-label="Registro">
        {text || 'Nada ainda.'}
      </pre>
    </>
  );
}
