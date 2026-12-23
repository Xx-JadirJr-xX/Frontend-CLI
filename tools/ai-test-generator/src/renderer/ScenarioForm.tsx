import { ArrowDown, ArrowUp, Trash2, TriangleAlert, X } from 'lucide-react';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { attempt } from '@platform/renderer/notices';
import { codeOf, KIND_IDS, KINDS, OUTCOMES, PRIORITIES, PRIORITY_IDS, REFERENCE_PROBLEMS, type CheckedReference, type Kind, type Priority, type Scenario } from '@tool/shared/scenario';
import type { Snippet } from '@tool/shared/ipc';
import { closeDraft, editDraft, saveDraft, toDraft, useDrafts, type Draft } from './drafts';

interface Props {
  scenario: Scenario;
  project: string;
  /** null while the list shows only some of them, when a place would mean nothing. */
  onMove: ((places: number) => void) | null;
  onDelete: () => void;
  onClose: () => void;
}

/** The text of a scenario. There is no save button: it is saved while it is written. */
export function ScenarioForm({ scenario, project, onMove, onDelete, onClose }: Props) {
  const { id } = scenario;
  const entry = useDrafts((drafts) => drafts[id]);
  const draft = entry?.draft ?? toDraft(scenario);
  const edit = (changes: Partial<Draft>) => editDraft(scenario, changes);
  useEffect(() => () => void closeDraft(id), [id]);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    onClose();
  };
  const area = (field: 'setup' | 'steps' | 'expected', label: string, hint: string, rows: number) => (
    <div className="field">
      <label htmlFor={`scenario-${field}`}>
        {label} {hint && <small className="muted">{hint}</small>}
      </label>
      <textarea id={`scenario-${field}`} rows={rows} value={draft[field]} onChange={(event) => edit({ [field]: event.target.value })} />
    </div>
  );
  return (
    <section className="scenario-form" aria-label={`Cenário ${codeOf(scenario.number)}`} onKeyDown={onKeyDown} onBlur={() => void saveDraft(id)}>
      <header>
        <h2>{codeOf(scenario.number)}</h2>
        <span className="muted" role="status">
          {entry?.error ? '' : entry && !entry.saved ? 'Salvando…' : entry ? 'Salvo' : scenario.origin === 'ai' ? 'Escrito pela IA' : 'Escrito por você'}
        </span>
        {onMove && (
          <>
            <button className="icon-button" aria-label="Mover para cima" title="Mover para cima (Alt+↑ na tabela)" onClick={() => onMove(-1)}>
              <ArrowUp size={15} />
            </button>
            <button className="icon-button" aria-label="Mover para baixo" title="Mover para baixo (Alt+↓ na tabela)" onClick={() => onMove(1)}>
              <ArrowDown size={15} />
            </button>
          </>
        )}
        <button className="icon-button" aria-label="Excluir cenário" title="Excluir" onClick={onDelete}>
          <Trash2 size={15} />
        </button>
        <button className="icon-button" aria-label="Fechar cenário" title="Fechar (Esc)" onClick={onClose}>
          <X size={15} />
        </button>
      </header>
      {entry?.error && (
        <p className="error" role="alert">
          Não foi salvo: {entry.error}
        </p>
      )}
      <div className="field">
        <label htmlFor="scenario-title">Título</label>
        <input id="scenario-title" value={draft.title} maxLength={300} onChange={(event) => edit({ title: event.target.value })} />
      </div>
      <div className="row">
        <label className="inline">
          Tipo
          <select value={draft.kind} onChange={(event) => edit({ kind: event.target.value as Kind })}>
            {KIND_IDS.map((kind) => (
              <option key={kind} value={kind}>
                {KINDS[kind]}
              </option>
            ))}
          </select>
        </label>
        <label className="inline">
          Prioridade
          <select value={draft.priority} onChange={(event) => edit({ priority: event.target.value as Priority })}>
            {PRIORITY_IDS.map((priority) => (
              <option key={priority} value={priority}>
                {PRIORITIES[priority]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {area('setup', 'Preparação', 'um item por linha', 3)}
      {area('steps', 'Passos', 'um por linha', 5)}
      {area('expected', 'Resultado esperado', '', 3)}
      <References scenario={scenario} project={project} draft={draft} onChange={(references) => edit({ references })} />
      {scenario.tests.length > 0 && (
        <div className="field">
          <span>Testes</span>
          {scenario.tests.map((path) => (
            <code key={path}>{path}</code>
          ))}
        </div>
      )}
      {scenario.result && (
        <div className="field">
          <span>
            Último resultado: <b data-outcome={scenario.result.outcome}>{OUTCOMES[scenario.result.outcome]}</b>
          </span>
          {scenario.result.message && <pre className="message">{scenario.result.message}</pre>}
        </div>
      )}
    </section>
  );
}

function References({ scenario, project, draft, onChange }: { scenario: Scenario; project: string; draft: Draft; onChange: (references: Draft['references']) => void }) {
  const [place, setPlace] = useState('');
  const add = () => {
    const [, file, line] = /^(.+?)(?::(\d+))?$/.exec(place.trim().replaceAll('\\', '/')) ?? [];
    if (!file) return;
    onChange([...draft.references, { file, line: line ? Number(line) : null, quote: '' }]);
    setPlace('');
  };
  return (
    <div className="field">
      <label htmlFor="scenario-reference">Origem</label>
      <ul className="references">
        {draft.references.map((reference, index) => {
          // Compared with the project once it is saved.
          const checked = scenario.references[index];
          return (
            <ReferenceRow
              key={`${index}-${reference.file}-${reference.line}`}
              project={project}
              reference={checked && checked.file === reference.file && checked.quote === reference.quote ? checked : { ...reference, state: 'found' }}
              onRemove={() => onChange(draft.references.filter((_, other) => other !== index))}
            />
          );
        })}
      </ul>
      <input
        id="scenario-reference"
        value={place}
        placeholder="Acrescentar: pasta/arquivo.ts:12"
        onChange={(event) => setPlace(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          add();
        }}
        onBlur={add}
      />
    </div>
  );
}

function ReferenceRow({ project, reference, onRemove }: { project: string; reference: CheckedReference; onRemove: () => void }) {
  const [snippet, setSnippet] = useState<Snippet | null>(null);
  const { file, line, quote, state } = reference;
  const problem = REFERENCE_PROBLEMS[state];
  const toggle = () => {
    if (snippet) setSnippet(null);
    else if (file) attempt(window.app.readSnippet(project, file, line).then(setSnippet));
  };
  return (
    <li>
      <div>
        {file ? (
          <button className="link" aria-expanded={snippet !== null} disabled={state === 'no-file' || state === 'secret'} title="Ver o trecho" onClick={toggle}>
            {file}
            {line && `:${line}`}
          </button>
        ) : (
          <q>{quote}</q>
        )}
        <button className="icon-button" aria-label={`Tirar ${file ?? 'este requisito'}`} onClick={onRemove}>
          <X size={13} />
        </button>
      </div>
      {problem && (
        <p className="problem">
          <TriangleAlert size={13} aria-hidden /> {problem}
        </p>
      )}
      {state === 'moved' && <p className="muted">O trecho mudou de lugar e foi reencontrado.</p>}
      {snippet && (
        <pre>
          {snippet.lines.map((text, index) => (
            <span key={index} data-current={snippet.first + index === line ? '' : undefined}>
              <i>{snippet.first + index}</i>
              {text}
              {'\n'}
            </span>
          ))}
        </pre>
      )}
    </li>
  );
}
