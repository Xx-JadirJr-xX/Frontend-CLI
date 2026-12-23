import { Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { formatAgo } from '@platform/renderer/ui/format';
import { codeOf, OUTCOMES } from '@tool/shared/scenario';
import { takesFiles, type Job, type Project, type Run, type Suite } from '@tool/shared/suite';
import { select, showTab, useTool } from './state';

export function Runs({ suite, project, job }: { suite: Suite; project: Project; job: Job | undefined }) {
  const detected = project.framework?.command ?? '';
  const [command, setCommand] = useState(project.command || detected);
  const automated = suite.scenarios.some(({ tests }) => tests.length);
  const canChoose = automated && takesFiles(command);
  const [onlySuite, setOnlySuite] = useState(true);
  const [chosen, setChosen] = useState<number | null>(null);
  const live = useTool((state) => state.output[suite.id]);
  const running = job?.kind === 'run';
  const shown = suite.runs.find(({ id }) => id === chosen) ?? suite.runs[0];
  // What was detected is not kept, so it follows the project.
  const keep = () => window.app.setCommand(project.path, command.trim() === detected ? '' : command);
  const run = async () => {
    await keep();
    if (await window.app.runTests(suite.id, command, onlySuite && canChoose)) setChosen(null);
  };
  return (
    <div className="runs">
      <form
        className="run-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!job && command.trim()) attempt(run());
        }}
      >
        <div className="field">
          <label htmlFor="command">Comando de teste do projeto</label>
          <input id="command" className="mono" value={command} maxLength={2000} spellCheck={false} placeholder="Ex.: npm test" onChange={(event) => setCommand(event.target.value)} onBlur={() => attempt(keep())} />
          <small className="muted">
            <code>{'{arquivos}'}</code> vira os testes escolhidos e <code>{'{relatorio}'}</code>, um arquivo temporário de onde sai o resultado de cada cenário.{' '}
            {detected && command.trim() !== detected && (
              <button type="button" className="link" onClick={() => setCommand(detected)}>
                Voltar ao comando do {project.framework!.name}
              </button>
            )}
          </small>
        </div>
        <div className="row">
          <label>
            <input type="radio" name="scope" checked={onlySuite && canChoose} disabled={!canChoose} onChange={() => setOnlySuite(true)} /> Só os testes deste conjunto
          </label>
          <label>
            <input type="radio" name="scope" checked={!onlySuite || !canChoose} onChange={() => setOnlySuite(false)} /> Todos os do projeto
          </label>
          {automated && !canChoose && <span className="muted">Sem {'{arquivos}'}, o comando roda todos.</span>}
          <button className="button" data-kind="primary" disabled={job !== undefined || !command.trim()}>
            <Play size={14} /> Rodar os testes
          </button>
        </div>
      </form>
      {running ? (
        <Output text={live ?? ''} label="Saída, ao vivo" />
      ) : (
        shown && (
          <>
            {suite.runs.length > 1 && (
              <label className="inline">
                Execução
                <select value={shown.id} onChange={(event) => setChosen(Number(event.target.value))}>
                  {suite.runs.map((item) => (
                    <option key={item.id} value={item.id}>
                      {formatAgo(item.at)}: {summaryOf(item)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <RunView key={shown.id} run={shown} suite={suite} />
          </>
        )
      )}
    </div>
  );
}

function summaryOf({ code, tests }: Run): string {
  if (code === null) return 'interrompida';
  if (!tests) return code === 0 ? 'terminou sem erro' : `terminou com o código ${code}`;
  const count = (outcome: string) => tests.filter((test) => test.outcome === outcome).length;
  const say = (number: number, one: string, many: string) => (number ? [`${number} ${number === 1 ? one : many}`] : []);
  const parts = [...say(count('failed'), 'falhou', 'falharam'), ...say(count('passed'), 'passou', 'passaram'), ...say(count('skipped'), 'pulado', 'pulados')];
  return parts.join(', ') || 'nenhum teste rodou';
}

function RunView({ run, suite }: { run: Run; suite: Suite }) {
  const known = new Map(suite.scenarios.map((scenario) => [scenario.number, scenario.id]));
  const open = (id: number) => {
    showTab('scenarios');
    select(id);
  };
  // Failures are what matters.
  const tests = [...(run.tests ?? [])].sort((a, b) => Number(b.outcome === 'failed') - Number(a.outcome === 'failed'));
  return (
    <section className="run" aria-label="Resultado">
      <h2>{summaryOf(run)}</h2>
      <p className="muted">
        {formatAgo(run.at)}, em {(run.took / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s
      </p>
      {tests.length > 0 && (
        <ul className="results">
          {tests.map((test, index) => (
            <li key={index}>
              <b data-outcome={test.outcome}>{OUTCOMES[test.outcome]}</b>
              <span>
                {test.numbers.map((number) =>
                  known.has(number) ? (
                    <button key={number} className="link" onClick={() => open(known.get(number)!)}>
                      {codeOf(number)}
                    </button>
                  ) : (
                    <span key={number}>{codeOf(number)}</span>
                  ),
                )}{' '}
                {test.numbers.length === 1 ? test.name.replace(/^\W*CT-\d+\W*/, '') : test.name}
                {test.message && <pre className="message">{test.message}</pre>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <details open={!run.tests}>
        <summary>Saída do comando</summary>
        <code>{run.command}</code>
        <Output text={run.output} label="Saída do comando" />
      </details>
    </section>
  );
}

/** Follows the end, unless the user has gone up to read. */
function Output({ text, label }: { text: string; label: string }) {
  const box = useRef<HTMLPreElement>(null);
  const following = useRef(true);
  useEffect(() => {
    if (following.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text]);
  return (
    <pre
      ref={box}
      className="output"
      aria-label={label}
      tabIndex={0}
      onScroll={({ currentTarget: { scrollTop, scrollHeight, clientHeight } }) => (following.current = scrollHeight - scrollTop - clientHeight < 40)}
    >
      {text || 'Sem saída.'}
    </pre>
  );
}
