import { Check, CheckCheck, Plus, Sparkles, TriangleAlert, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { EnvironmentState } from '@platform/renderer/agents/useEnvironment';
import { attempt } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { isReady } from '@platform/shared/provider';
import { codeOf, KIND_IDS, KINDS, OUTCOMES, PRIORITIES, REFERENCE_PROBLEMS, REVIEW_IDS, REVIEWS, type Review, type Scenario } from '@tool/shared/scenario';
import type { Suite } from '@tool/shared/suite';
import { AiPicker } from './AiPicker';
import { dropDraft } from './drafts';
import { AMOUNTS } from './NewSuite';
import { ScenarioForm } from './ScenarioForm';
import { change, reloadAll, select, useTool, wish } from './state';

type Filter = 'all' | Review;

const SUGGESTIONS = ['mais casos de erro', 'mais valores no limite', 'casos de permissão', 'uso ao mesmo tempo por várias pessoas'];

export function Scenarios({ suite, busy, environment }: { suite: Suite; busy: boolean; environment: EnvironmentState }) {
  const selected = useTool((state) => state.selected);
  const [filter, setFilter] = useState<Filter>('all');
  const [deleting, setDeleting] = useState<Scenario | null>(null);
  const table = useRef<HTMLTableElement>(null);
  // One that was just judged stays in sight while it is open, so the list does not jump under the user.
  const shown = suite.scenarios.filter(({ id, review }) => filter === 'all' || review === filter || id === selected);
  const open = suite.scenarios.find(({ id }) => id === selected);
  const waiting = shown.filter(({ review }) => review === 'new').map(({ id }) => id);
  const count = (review: Review) => suite.scenarios.filter((scenario) => scenario.review === review).length;

  const judge = (scenario: Scenario, review: Review) => change(window.app.reviewScenarios([scenario.id], scenario.review === review ? 'new' : review));
  const add = async () => {
    const id = await window.app.addScenario(suite.id, { title: 'Novo cenário', kind: 'happy', priority: 'medium', setup: [], steps: [], expected: '', references: [] });
    await reloadAll();
    setFilter('all');
    select(id);
  };
  const focusRow = (id: number) => requestAnimationFrame(() => table.current?.querySelector<HTMLElement>(`[data-scenario="${id}"]`)?.focus());

  const onKeyDown = (event: KeyboardEvent, scenario: Scenario) => {
    // Only when the row itself is what is focused, and not a button in it.
    if (event.target !== event.currentTarget || event.ctrlKey) return;
    const index = shown.indexOf(scenario);
    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (step && event.altKey) {
      if (filter === 'all') change(window.app.moveScenario(scenario.id, step).then(() => focusRow(scenario.id)));
    } else if (step) {
      const next = shown[index + step];
      if (next) {
        focusRow(next.id);
        if (selected !== null) select(next.id);
      }
    } else if (event.key === 'Enter') select(scenario.id);
    else if (event.key === 'Escape') select(null);
    else if (event.key.toLowerCase() === 'a') judge(scenario, 'accepted');
    else if (event.key.toLowerCase() === 'r') judge(scenario, 'rejected');
    else if (event.key === 'Delete') setDeleting(scenario);
    else return;
    event.preventDefault();
  };

  const remove = async (scenario: Scenario) => {
    await window.app.deleteScenario(scenario.id);
    dropDraft(scenario.id);
    if (selected === scenario.id) select(null);
    await reloadAll();
  };

  return (
    <div className="scenarios" data-open={open ? '' : undefined}>
      <div className="scenario-list">
        <div className="toolbar">
          <select aria-label="Mostrar" value={filter} onChange={(event) => setFilter(event.target.value as Filter)}>
            <option value="all">Todos ({suite.scenarios.length})</option>
            {REVIEW_IDS.map((review) => (
              <option key={review} value={review}>
                {REVIEWS[review]} ({count(review)})
              </option>
            ))}
          </select>
          {waiting.length > 0 && (
            <button className="button" onClick={() => change(window.app.reviewScenarios(waiting, 'accepted'))}>
              <CheckCheck size={15} /> Aceitar os que faltam ({waiting.length})
            </button>
          )}
          <button className="button" onClick={() => attempt(add())}>
            <Plus size={15} /> Escrever um
          </button>
        </div>
        {shown.length > 0 ? (
          <table ref={table}>
            <thead>
              <tr>
                <th>Código</th>
                <th>Cenário</th>
                <th>Tipo</th>
                <th>Prioridade</th>
                <th>Resultado</th>
                <th>Revisão</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((scenario, index) => (
                <tr
                  key={scenario.id}
                  data-scenario={scenario.id}
                  data-review={scenario.review}
                  aria-selected={scenario.id === selected}
                  tabIndex={scenario.id === selected || (!open && index === 0) ? 0 : -1}
                  onClick={() => select(scenario.id)}
                  onKeyDown={(event) => onKeyDown(event, scenario)}
                >
                  <td className="mono">{codeOf(scenario.number)}</td>
                  <td>
                    {scenario.title}
                    <Problem scenario={scenario} />
                  </td>
                  <td>{KINDS[scenario.kind]}</td>
                  <td data-priority={scenario.priority}>{PRIORITIES[scenario.priority]}</td>
                  <td>{scenario.result ? <span data-outcome={scenario.result.outcome}>{OUTCOMES[scenario.result.outcome]}</span> : <span className="muted">{scenario.tests.length ? 'Não rodou' : ''}</span>}</td>
                  <td className="review">
                    <button className="icon-button" aria-label={`Aceitar ${codeOf(scenario.number)}`} aria-pressed={scenario.review === 'accepted'} title="Aceitar (A)" onClick={(event) => (event.stopPropagation(), judge(scenario, 'accepted'))}>
                      <Check size={15} />
                    </button>
                    <button className="icon-button" aria-label={`Recusar ${codeOf(scenario.number)}`} aria-pressed={scenario.review === 'rejected'} title="Recusar (R)" onClick={(event) => (event.stopPropagation(), judge(scenario, 'rejected'))}>
                      <X size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty muted">{suite.scenarios.length ? 'Nenhum cenário com esta revisão.' : busy ? 'Os cenários aparecem aqui quando a IA terminar.' : 'Ainda não há cenários. Peça à IA ou escreva o primeiro.'}</p>
        )}
        <More suite={suite} busy={busy} environment={environment} />
      </div>
      {open && (
        <ScenarioForm
          key={open.id}
          scenario={open}
          project={suite.project}
          onMove={filter === 'all' ? (places) => change(window.app.moveScenario(open.id, places)) : null}
          onDelete={() => setDeleting(open)}
          onClose={() => {
            select(null);
            focusRow(open.id);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog title={`Excluir ${codeOf(deleting.number)}?`} action="Excluir" onConfirm={() => attempt(remove(deleting))} onClose={() => setDeleting(null)}>
          <p>{deleting.title}</p>
          <p className="muted">Para só tirá-lo da lista e não vê-lo sugerido de novo, recuse-o em vez de excluir.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

/** What it points to and is not there. */
function Problem({ scenario }: { scenario: Scenario }) {
  const problems = [...new Set(scenario.references.flatMap(({ state }) => REFERENCE_PROBLEMS[state] ?? []))];
  if (!problems.length) return null;
  return (
    <span className="problem" title={problems.join('. ')}>
      <TriangleAlert size={13} aria-hidden /> {problems[0]}
    </span>
  );
}

/** Asks for others, which are added to the ones that are there. */
function More({ suite, busy, environment }: { suite: Suite; busy: boolean; environment: EnvironmentState }) {
  const ai = useTool((state) => state.ai);
  const wishKey = `${suite.id}:more`;
  const request = useTool((state) => state.wishes[wishKey] ?? '');
  const [amount, setAmount] = useState(5);
  const ready = isReady(environment.statuses[ai.provider]);
  const sent = useRef<string | null>(null);
  const wasBusy = useRef(false);
  const failed = useTool((state) => state.reports[suite.id]?.tone === 'error');
  // Only cleared once it has served its purpose, and if it is still what was asked.
  useEffect(() => {
    if (wasBusy.current && !busy && !failed && sent.current === request) wish(wishKey, '');
    wasBusy.current = busy;
  }, [busy, failed]);
  const more = () => {
    sent.current = request;
    attempt(window.app.generate(suite.id, ai, { kinds: KIND_IDS, amount, request }));
  };
  return (
    <form
      className="more"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && ready) more();
      }}
    >
      <label htmlFor="more">Pedir {suite.scenarios.length ? 'mais' : 'cenários'}</label>
      <div className="row">
        <input id="more" list="more-suggestions" value={request} maxLength={4000} placeholder="Ex.: mais casos de erro" onChange={(event) => wish(wishKey, event.target.value)} />
        <datalist id="more-suggestions">
          {SUGGESTIONS.map((text) => (
            <option key={text} value={text} />
          ))}
        </datalist>
        <select aria-label="Quantidade máxima" value={amount} onChange={(event) => setAmount(Number(event.target.value))}>
          {AMOUNTS.map((value) => (
            <option key={value} value={value}>
              até {value}
            </option>
          ))}
        </select>
        <button className="button" disabled={busy || !ready}>
          <Sparkles size={15} /> Gerar
        </button>
      </div>
      <AiPicker environment={environment} />
    </form>
  );
}
