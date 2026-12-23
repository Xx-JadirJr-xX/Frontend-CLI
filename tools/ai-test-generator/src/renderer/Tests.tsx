import { createTwoFilesPatch } from 'diff';
import { Pencil, RefreshCw, Save, Sparkles, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import type { EnvironmentState } from '@platform/renderer/agents/useEnvironment';
import { Code } from '@platform/renderer/code/Code';
import { languageOfFile } from '@platform/renderer/code/highlight';
import { attempt, tell } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { DiffLines, DiffStat } from '@platform/renderer/ui/Diff';
import { reportUnsaved } from '@platform/renderer/unsaved';
import { isReady } from '@platform/shared/provider';
import { codeOf, numbersIn } from '@tool/shared/scenario';
import { missingTests, type Project, type ProposedFile, type Suite } from '@tool/shared/suite';
import { AiPicker } from './AiPicker';
import { change, reloadAll, showTab, useTool, wish } from './state';

/** What is being changed in the proposed files, by suite and path. Stays when the user looks at another tab. */
const useEdits = create<Record<string, string>>()(() => ({}));
useEdits.subscribe((edits) => reportUnsaved('tests', Object.keys(edits).length));
const editKey = (suite: number, path: string) => `${suite}:${path}`;
const setEdit = (key: string, text: string | null) =>
  useEdits.setState((edits) => (text === null ? Object.fromEntries(Object.entries(edits).filter(([other]) => other !== key)) : { ...edits, [key]: text }), true);

export function Tests({ suite, project, busy, environment }: { suite: Suite; project: Project; busy: boolean; environment: EnvironmentState }) {
  return (
    <div className="tests">
      {suite.proposal && <ProposalView suite={suite} busy={busy} />}
      <Automate suite={suite} project={project} busy={busy} environment={environment} />
    </div>
  );
}

function Automate({ suite, project, busy, environment }: { suite: Suite; project: Project; busy: boolean; environment: EnvironmentState }) {
  const ai = useTool((state) => state.ai);
  const accepted = suite.scenarios.filter(({ review }) => review === 'accepted');
  const without = accepted.filter(({ tests }) => !tests.length);
  const [all, setAll] = useState(false);
  const wishKey = `${suite.id}:automate`;
  const request = useTool((state) => state.wishes[wishKey] ?? '');
  const [asking, setAsking] = useState(false);
  const chosen = all || !without.length ? accepted : without;
  const written = [...new Set(suite.scenarios.flatMap(({ tests }) => tests))];
  const go = () => attempt(window.app.automate(suite.id, ai, chosen.map(({ id }) => id), request));
  return (
    <section className="automate">
      <h2>{written.length ? 'Escrever mais testes' : 'Automatizar os cenários aceitos'}</h2>
      {written.length > 0 && (
        <p className="muted">
          Já gravados:{' '}
          {written.map((path) => (
            <code key={path}>{path} </code>
          ))}
        </p>
      )}
      {!accepted.length ? (
        <p>
          Nenhum cenário foi aceito ainda.{' '}
          <button className="link" onClick={() => showTab('scenarios')}>
            Revisar os cenários
          </button>
        </p>
      ) : (
        <>
          <p>
            {project.framework ? `O projeto usa ${project.framework.name}.` : 'Não foi possível descobrir como este projeto é testado. A IA vai procurar.'} A IA escreve os testes no estilo dos que já existem, e você confere antes de gravar.
          </p>
          {without.length > 0 && without.length < accepted.length && (
            <fieldset className="checks">
              <legend>Quais</legend>
              <label>
                <input type="radio" name="automate" checked={!all} onChange={() => setAll(false)} /> Só os que não têm teste ({without.length})
              </label>
              <label>
                <input type="radio" name="automate" checked={all} onChange={() => setAll(true)} /> Todos os aceitos ({accepted.length})
              </label>
            </fieldset>
          )}
          <div className="field">
            <label htmlFor="automate-request">Pedido para a IA (opcional)</label>
            <textarea id="automate-request" rows={2} maxLength={4000} value={request} placeholder="Ex.: use o banco em memória" onChange={(event) => wish(wishKey, event.target.value)} />
          </div>
          <AiPicker environment={environment} />
          <button className="button" data-kind={suite.proposal ? undefined : 'primary'} disabled={busy || !isReady(environment.statuses[ai.provider])} onClick={() => (suite.proposal ? setAsking(true) : go())}>
            <Sparkles size={15} /> Escrever os testes de {chosen.length === 1 ? codeOf(chosen[0]!.number) : `${chosen.length} cenários`}
          </button>
        </>
      )}
      {asking && (
        <ConfirmDialog title="Trocar os testes que esperam a conferência?" action="Pedir outros" onConfirm={go} onClose={() => setAsking(false)}>
          <p>Os testes que ainda não foram gravados, e o que você mudou neles, serão trocados quando a IA responder.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function ProposalView({ suite, busy }: { suite: Suite; busy: boolean }) {
  const proposal = suite.proposal!;
  const edits = useEdits();
  const [left, setLeft] = useState<string[]>([]);
  const [discarding, setDiscarding] = useState(false);
  const usable = proposal.files.filter(({ problem }) => !problem);
  const chosen = usable.filter(({ path }) => !left.includes(path));
  const missing = missingTests(proposal, numbersIn);
  const editing = proposal.files.some(({ path }) => editKey(suite.id, path) in edits);
  const refresh = () => change(window.app.refreshProposal(suite.id));
  // The disk may have changed since the last look.
  useEffect(() => {
    if (!busy) refresh();
  }, []);

  const write = async () => {
    try {
      const written = await window.app.writeProposal(suite.id, chosen.map(({ path }) => path));
      tell(written.length === 1 ? `Gravado: ${written[0]}` : `${written.length} arquivos gravados.`);
      if (written.length === proposal.files.length) showTab('runs');
    } finally {
      await reloadAll();
    }
  };
  return (
    <section className="proposal" aria-label="Testes para conferir">
      <header>
        <h2>Confira antes de gravar</h2>
        <button className="button" disabled={busy} onClick={refresh}>
          <RefreshCw size={14} /> Comparar de novo
        </button>
        <button className="button" disabled={busy} onClick={() => setDiscarding(true)}>
          Descartar
        </button>
        <button className="button" data-kind="primary" disabled={busy || editing || !chosen.length} title={editing ? 'Conclua a edição antes de gravar' : undefined} onClick={() => attempt(write())}>
          <Save size={15} /> Gravar {chosen.length === 1 ? '1 arquivo' : `${chosen.length} arquivos`}
        </button>
      </header>
      {proposal.notes && <p>{proposal.notes}</p>}
      {missing.length > 0 && (
        <p className="problem">
          <TriangleAlert size={14} aria-hidden /> Sem um teste com o código no nome: {missing.map(codeOf).join(', ')}
        </p>
      )}
      {proposal.files.map((file) => (
        <ProposedFileView
          key={file.path}
          suite={suite.id}
          file={file}
          busy={busy}
          chosen={!left.includes(file.path)}
          onChoose={(yes) => setLeft(yes ? left.filter((path) => path !== file.path) : [...left, file.path])}
        />
      ))}
      {discarding && (
        <ConfirmDialog
          title="Descartar estes testes?"
          action="Descartar"
          onConfirm={() => {
            proposal.files.forEach(({ path }) => setEdit(editKey(suite.id, path), null));
            change(window.app.discardProposal(suite.id));
          }}
          onClose={() => setDiscarding(false)}
        >
          <p>Nada foi gravado no projeto. Para tê-los de novo, será preciso pedir à IA.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}

function ProposedFileView({ suite, file, busy, chosen, onChoose }: { suite: number; file: ProposedFile; busy: boolean; chosen: boolean; onChoose: (yes: boolean) => void }) {
  const { path, original, content, problem } = file;
  const key = editKey(suite, path);
  const edit = useEdits((edits) => edits[key]);
  const diff = useMemo(() => (original === null ? null : createTwoFilesPatch(path, path, original, content).split('\n').slice(4).join('\n').trimEnd()), [path, original, content]);
  const language = useMemo(() => languageOfFile(path), [path]);
  const finish = async () => {
    if (edit !== content) await window.app.editProposal(suite, path, edit!);
    await reloadAll();
    // What was typed while it was being saved goes on being edited.
    if (useEdits.getState()[key] === edit) setEdit(key, null);
  };
  return (
    <article className="proposed" data-problem={problem ? '' : undefined}>
      <header>
        <label>
          <input type="checkbox" checked={chosen && !problem} disabled={problem !== null} onChange={(event) => onChoose(event.target.checked)} />
          <code>{path}</code>
        </label>
        {!problem && <span className="muted">{original === null ? 'novo' : 'alterado'}</span>}
        {diff && <DiffStat diff={diff} />}
        {edit === undefined ? (
          <button className="icon-button" aria-label={`Editar ${path}`} title="Editar" disabled={busy} onClick={() => setEdit(key, content)}>
            <Pencil size={14} />
          </button>
        ) : (
          <>
            <button className="button" onClick={() => setEdit(key, null)}>
              Desfazer a edição
            </button>
            <button className="button" data-kind="primary" disabled={busy} onClick={() => attempt(finish())}>
              Concluir
            </button>
          </>
        )}
      </header>
      {problem && (
        <p className="problem">
          <TriangleAlert size={14} aria-hidden /> Não pode ser gravado: {problem}
        </p>
      )}
      {edit !== undefined ? (
        <textarea className="mono" aria-label={`Conteúdo de ${path}`} spellCheck={false} rows={Math.min(30, edit.split('\n').length + 2)} value={edit} onChange={(event) => setEdit(key, event.target.value)} />
      ) : diff !== null ? (
        diff.trim() ? <DiffLines diff={diff} path={path} /> : <p className="muted">Igual ao que já está no projeto.</p>
      ) : (
        <pre>
          <Code code={content} language={language} />
        </pre>
      )}
    </article>
  );
}
