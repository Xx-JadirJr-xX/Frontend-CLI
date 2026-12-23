import { Download, FileText, GitCompare, Link2, Repeat, Square, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { attempt } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { isJudgeable, KIND_IDS, KINDS, titleOf, type Comparison, type Kind } from '@tool/shared/comparison';
import { formatDate } from '@tool/shared/format';
import { AnswerColumn } from './AnswerColumn';
import { Differences } from './Differences';
import { losesDraft } from './draft';
import { Files } from './Files';
import { Judge } from './Judge';
import type { Models } from './participants';
import { changeLook, exportOpen, repeat, show, useApp } from './store';
import { useScrollTogether } from './useScrollTogether';
import { decide, Verdict } from './Verdict';

/** Only this follows the text while it arrives, and not the whole window. */
export function ComparisonScreen({ models }: { models: Models | null }) {
  const comparison = useApp((state) => state.open);
  return comparison ? <Loaded key={comparison.id} comparison={comparison} models={models} /> : <main />;
}

function Loaded({ comparison, models }: { comparison: Comparison; models: Models | null }) {
  const { id, createdAt, prompt, kind, attachments, answers, verdict, judgements } = comparison;
  const look = useApp((state) => state.look);
  const work = useApp((state) => state.work);
  const draft = useApp((state) => state.draft);
  const [asking, setAsking] = useState<'delete' | 'repeat' | null>(null);
  const { box, onScroll } = useScrollTogether(look.together);
  const running = work?.comparison === id;
  const judgeable = isJudgeable(comparison);

  const remove = async () => {
    await window.app.deleteComparison(id);
    show({ screen: 'new' });
  };
  const changeKind = (next: Kind) => {
    useApp.setState({ open: { ...comparison, kind: next } });
    attempt(window.app.setKind(id, next));
  };
  return (
    <main className="comparison">
      <header className="comparison-head">
        <details>
          <summary>
            <h1>{titleOf(prompt)}</h1>
          </summary>
          <pre className="plain">{prompt}</pre>
          <Files attachments={attachments} />
        </details>
        <div className="comparison-tools">
          <span className="muted">{formatDate(createdAt)}</span>
          <select aria-label="Tipo de pedido" value={kind} onChange={(event) => changeKind(event.target.value as Kind)}>
            {KIND_IDS.map((name) => (
              <option key={name} value={name}>
                {KINDS[name]}
              </option>
            ))}
          </select>
          <Toggle label="Diferenças" title="Diferenças entre duas respostas (Ctrl+D)" on={look.differences} onClick={() => changeLook({ differences: !look.differences })}>
            <GitCompare size={14} aria-hidden />
          </Toggle>
          <Toggle label="Texto" title="Mostra as respostas como foram escritas, sem formatação" on={look.plain} disabled={look.differences} onClick={() => changeLook({ plain: !look.plain })}>
            <FileText size={14} aria-hidden />
          </Toggle>
          <Toggle label="Rolar juntas" title="Todas as colunas chegam ao fim ao mesmo tempo" on={look.together} disabled={look.differences} onClick={() => changeLook({ together: !look.together })}>
            <Link2 size={14} aria-hidden />
          </Toggle>
          <span className="space" />
          {running && work.what === 'answers' && (
            <button className="button" title="Parar todas (Ctrl+.)" onClick={() => attempt(window.app.stop(null))}>
              <Square size={11} aria-hidden /> Parar todas
            </button>
          )}
          <button className="icon-button" aria-label="Repetir" title="Repetir: volta para o formulário com este pedido e estes participantes" onClick={() => (losesDraft(draft, comparison) ? setAsking('repeat') : attempt(repeat(comparison)))}>
            <Repeat size={15} />
          </button>
          <button className="icon-button" aria-label="Exportar" title="Exportar em Markdown (Ctrl+E)" onClick={() => attempt(exportOpen())}>
            <Download size={15} />
          </button>
          <button className="icon-button" aria-label="Excluir" title="Excluir" disabled={running} onClick={() => setAsking('delete')}>
            <Trash2 size={15} />
          </button>
        </div>
      </header>

      {look.differences ? (
        <Differences answers={answers} />
      ) : (
        <div className="answers" ref={box}>
          {answers.map((answer) => (
            <AnswerColumn
              key={answer.id}
              comparison={id}
              answer={answer}
              plain={look.plain}
              best={verdict.winner === answer.id}
              onChoose={judgeable ? () => decide(id, { winner: verdict.winner === answer.id ? null : answer.id }) : null}
              retriable={work === null && verdict.winner === null && !judgements.length}
              onScroll={onScroll}
            />
          ))}
        </div>
      )}

      <footer className="comparison-foot">
        <Verdict comparison={comparison} />
        <Judge comparison={comparison} models={models} />
      </footer>

      {asking === 'delete' && (
        <ConfirmDialog title="Excluir esta comparação?" action="Excluir" onConfirm={() => attempt(remove())} onClose={() => setAsking(null)}>
          <p>As respostas, a sua escolha e as avaliações serão apagadas, e ela sairá do placar. Não dá para desfazer.</p>
        </ConfirmDialog>
      )}
      {asking === 'repeat' && (
        <ConfirmDialog title="Trocar o que você estava preparando?" action="Trocar" onConfirm={() => attempt(repeat(comparison))} onClose={() => setAsking(null)}>
          <p>O formulário tem um pedido ou anexos que ainda não foram enviados. Repetir esta comparação põe os dela no lugar.</p>
        </ConfirmDialog>
      )}
    </main>
  );
}

function Toggle({ label, title, on, disabled, onClick, children }: { label: string; title: string; on: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button className="button toggle" aria-pressed={on} title={title} disabled={disabled} onClick={onClick}>
      {children} {label}
    </button>
  );
}
