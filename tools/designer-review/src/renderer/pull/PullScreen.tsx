import { attempt, tell } from '@platform/renderer/notices';
import { isReady, PROVIDER_IDS, PROVIDERS } from '@platform/shared/provider';
import { Check, CircleDashed, FileDown, GitPullRequest, LoaderCircle, Minus, Play, Square, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { VERDICTS } from '@tool/shared/coverage';
import type { ReportFormat } from '@tool/shared/ipc';
import { CODE_SEVERITIES, FINDING_STATUS, nameOfSource, relevant, type CodeFinding, type Stage, PULL_VERDICTS } from '@platform/shared/pull';
import { decide, STAGES, type Pull, type StageId } from '@tool/shared/pull';
import { AiPicker, useAi, useAiReady } from '../project/AiPicker';
import { openProject, showPull, useReview } from '../store';
import { ProjectPicker } from './ProjectPicker';

/** A pull request: what to do with it, and why, by its code and by how the application looks. */
export function PullScreen({ pull }: { pull: Pull }) {
  const { choice, statuses } = useAi();
  const ready = useAiReady();
  const isBusy = useReview(({ work, recording }) => work !== null || recording !== null);
  const [starting, setStarting] = useState(false);
  const [crossed, setCrossed] = useState(true);
  const running = pull.startedAt !== null && pull.endedAt === null;
  const other = PROVIDER_IDS.find((id) => id !== choice.provider && isReady(statuses[id]));
  const result = decide(pull);
  const found = relevant(pull.findings);
  const refuted = pull.findings.length - found.length;

  const start = () => {
    setStarting(true);
    // Another AI is the best one to doubt what this one found.
    const verifier = other && crossed ? { provider: other, model: null, effort: null } : choice;
    attempt(window.app.startPull(pull.id, choice, verifier).then(showPull).finally(() => setStarting(false)));
  };
  const save = (format: ReportFormat) => attempt(window.app.savePullReport(pull.id, format).then((path) => path && tell(`Relatório salvo em ${path}`)));

  return (
    <main className="coverage pull">
      <header>
        <h1>{pull.info?.title || nameOfSource(pull.source)}</h1>
        <p className="muted">
          <GitPullRequest size={14} aria-hidden /> {nameOfSource(pull.source)}
          {pull.info && `, de ${pull.info.headRef} para ${pull.info.baseRef}. +${pull.info.additions} −${pull.info.deletions} em ${pull.info.files.length} ${pull.info.files.length === 1 ? 'arquivo' : 'arquivos'}.`}
        </p>
      </header>

      {result && (
        <section className="pull-verdict" data-pull={result.verdict}>
          <h2>{PULL_VERDICTS[result.verdict]}</h2>
          <ul>
            {result.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </section>
      )}

      {running ? (
        <section className="coverage-start">
          <Stages stages={pull.stages} />
          <div className="form-actions">
            <button className="button" onClick={() => attempt(window.app.stopPull())}>
              <Square size={12} aria-hidden /> Interromper
            </button>
          </div>
        </section>
      ) : (
        <form
          className="coverage-start"
          onSubmit={(event) => {
            event.preventDefault();
            start();
          }}
        >
          <ProjectPicker value={pull.projectId} disabled={starting} onChange={(projectId) => attempt(window.app.linkPull(pull.id, projectId).then(showPull))} />
          <p className="muted">O código da PR vai para a IA escolhida{pull.projectId ? ', com as imagens das telas' : ''}. Ela só lê: nada da PR é executado neste computador.</p>
          {other && (
            <label className="check">
              <input type="checkbox" checked={crossed} onChange={(event) => setCrossed(event.target.checked)} /> Conferir os achados com o {PROVIDERS[other].name}, no modelo padrão dele
            </label>
          )}
          <div className="form-actions">
            <button className="button" data-kind="primary" disabled={starting || !ready || (isBusy && pull.projectId !== null)}>
              <Play size={14} aria-hidden /> {pull.startedAt ? 'Revisar de novo' : 'Revisar'}
            </button>
            <AiPicker />
          </div>
        </form>
      )}

      {pull.understanding?.summary && (
        <section>
          <h2>O que muda</h2>
          <p>{pull.understanding.summary}</p>
        </section>
      )}

      {pull.startedAt && (
        <>
          <section>
            <h2>Código</h2>
            {found.length > 0 ? (
              <ul className="coverage-list">
                {found.map((finding) => (
                  <CodeRow key={finding.id} finding={finding} />
                ))}
              </ul>
            ) : (
              <p className="muted">{pull.stages.code.status === 'done' ? 'Nenhum achado.' : running ? 'Ainda nada.' : 'O código não foi revisado.'}</p>
            )}
            {refuted > 0 && <p className="muted">{refuted === 1 ? '1 achado foi refutado na conferência e não conta.' : `${refuted} achados foram refutados na conferência e não contam.`}</p>}
          </section>
          <section>
            <h2>Visual</h2>
            {pull.visual ? (
              <>
                <ul className="coverage-list">
                  {pull.visual.screens.map(({ title, verdict, why }, index) => (
                    <li key={index} data-verdict={verdict}>
                      <div>
                        <strong>{title}</strong>
                        <p className="muted">{why}</p>
                      </div>
                      <span className="verdict">{VERDICTS[verdict]}</span>
                    </li>
                  ))}
                </ul>
                <button className="link" onClick={() => attempt(openProject(pull.projectId!))}>
                  Ver as diferenças em “{pull.visual.name}”
                </button>
              </>
            ) : (
              <p className="muted">{running && pull.projectId ? 'Ainda nada.' : 'O visual não foi revisado.'}</p>
            )}
          </section>
        </>
      )}

      {result && (
        <>
          <section>
            <h2>Etapas</h2>
            <Stages stages={pull.stages} />
          </section>
          <div className="form-actions">
            <FileDown size={14} aria-hidden /> Relatório:
            <button className="link" onClick={() => save('html')}>
              HTML
            </button>
            <button className="link" onClick={() => save('markdown')}>
              Markdown
            </button>
            {pull.source.kind === 'github' && (
              <button className="link" onClick={() => attempt(window.app.commentPull(pull.id).then((done) => done && tell('Relatório publicado na PR.')))}>
                Comentar na PR
              </button>
            )}
          </div>
        </>
      )}
    </main>
  );
}

const ICONS = {
  waiting: <CircleDashed size={14} className="muted" aria-label="Esperando" />,
  running: <LoaderCircle size={14} className="spin" aria-label="Em andamento" />,
  done: <Check size={14} className="ok" aria-label="Feita" />,
  failed: <TriangleAlert size={14} className="warn" aria-label="Falhou" />,
  skipped: <Minus size={14} className="muted" aria-label="Não foi feita" />,
};

function Stages({ stages }: { stages: Record<StageId, Stage> }) {
  return (
    <ul className="pull-stages">
      {(Object.keys(STAGES) as StageId[]).map((id) => (
        <li key={id}>
          {ICONS[stages[id].status]} {STAGES[id]} <span className="muted">{stages[id].detail}</span>
        </li>
      ))}
    </ul>
  );
}

function CodeRow({ finding }: { finding: CodeFinding }) {
  const { id, title, file, line, lens, severity, status, scenario, evidence, fix, note } = finding;
  const more = { 'Como acontece': scenario, Prova: evidence, Correção: fix, [FINDING_STATUS[status]]: note };
  return (
    <li>
      <details>
        <summary>
          <strong>
            {id}. {title}
          </strong>
          <span className="muted">
            {file && <code>{`${file}${line ? `:${line}` : ''}`}</code>} {lens}. {FINDING_STATUS[status]}
          </span>
        </summary>
        <dl>
          {Object.entries(more).map(
            ([name, text]) =>
              text && (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{text}</dd>
                </div>
              ),
          )}
        </dl>
      </details>
      <span className="verdict" data-severity={severity}>
        {CODE_SEVERITIES[severity]}
      </span>
    </li>
  );
}
