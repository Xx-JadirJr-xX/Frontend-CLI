import { attempt } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { ArrowDown, ArrowUp, Circle, Sparkles, Trash2, TriangleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Locator, Project, Screen, Step, StepAction } from '@tool/shared/model';
import { ACTIONS, newId, stateOf } from '@tool/shared/screens';
import { describeStep, KEY_NAMES, labelOf } from '@tool/shared/steps';
import { STARTS } from '@tool/shared/target';
import { changeScreen, changeScreens, finishRecording, openScreen, searchSteps, startRecording, useReview } from '../store';
import { toUrl } from '../url';
import { AiPicker, useAi, useAiReady } from './AiPicker';

/** How the application gets to the state that this screen of the prototype shows. */
export function StepsTab({ project, screen }: { project: Project; screen: Screen }) {
  const { recording, work } = useReview();
  const isWindow = project.target.kind === 'window';
  const board = project.reference.boards.find(({ id }) => id === screen.boardId);
  const [url, setUrl] = useState(screen.url);
  const [invalid, setInvalid] = useState(false);
  const [replacing, setReplacing] = useState<(() => void) | null>(null);
  const isBusy = work !== null || recording !== null;
  const save = (steps: Step[]) => attempt(changeScreen(screen.id, { steps }));
  const saveUrl = () => {
    const next = toUrl(url);
    setInvalid(!next);
    if (!next) return;
    setUrl(next);
    if (next !== screen.url) attempt(changeScreen(screen.id, { url: next }));
  };
  /** Steps that are already there took someone's work. */
  const replace = (action: () => void, steps = screen.steps) => (steps.length ? setReplacing(() => action) : action());

  if (recording?.screenId === screen.id) return <Recording steps={recording.steps} side={recording.side} />;
  return (
    <div className="setup">
      <section>
        <h2>Na aplicação</h2>
        {isWindow ? (
          <label className="form-row">
            Antes dos passos
            <select value={screen.url} disabled={isBusy} onChange={(event) => attempt(changeScreen(screen.id, { url: event.target.value }))}>
              {Object.entries(STARTS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="form-row">
            Começa em
            <input className="field" spellCheck={false} aria-invalid={invalid} value={url} onChange={(event) => setUrl(event.target.value)} onBlur={saveUrl} />
          </label>
        )}
        <StepList steps={screen.steps} empty={isWindow ? 'Nenhum passo. A tela é a que o programa estiver mostrando.' : 'Nenhum passo. A tela é a que abre neste endereço.'} onChange={save} />
        <div className="form-actions">
          <button className="button" data-kind={screen.steps.length ? undefined : 'primary'} disabled={isBusy} onClick={() => replace(() => attempt(startRecording(screen.id, 'target')))}>
            <Circle size={12} aria-hidden className="record-dot" /> Gravar navegando
          </button>
          <AddStep isWindow={isWindow} onAdd={(step) => save([...screen.steps, step])} />
        </div>
      </section>
      <AskForSteps
        project={project}
        screen={screen}
        disabled={isBusy}
        onAsk={(start) => replace(start)}
      />
      <section>
        <h2>No protótipo</h2>
        <p className="hint">O que fazer no protótipo antes de olhar, como abrir um menu.</p>
        <StepList steps={screen.referenceSteps} empty="Nenhum passo. A tela é vista como abre." onChange={(referenceSteps) => attempt(changeScreen(screen.id, { referenceSteps }))} />
        {board?.kind === 'page' && (
          <div className="form-actions">
            <button className="button" disabled={isBusy} onClick={() => replace(() => attempt(startRecording(screen.id, 'reference')), screen.referenceSteps)}>
              <Circle size={12} aria-hidden className="record-dot" /> Gravar no protótipo
            </button>
          </div>
        )}
        <NewState screen={screen} isSite={project.reference.kind === 'site'} />
      </section>
      {replacing && (
        <ConfirmDialog title="Trocar os passos desta tela?" action="Trocar" onClose={() => setReplacing(null)} onConfirm={replacing}>
          <p>Os passos que existem serão substituídos pelos novos, quando houver.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function Recording({ steps, side }: { steps: Step[]; side: 'reference' | 'target' }) {
  return (
    <div className="setup">
      <section aria-live="polite">
        <h2>
          <Circle size={12} aria-hidden className="record-dot" /> Gravando
        </h2>
        <p>Use a janela {side === 'target' ? 'da aplicação' : 'do protótipo'} até chegar à tela certa. Cada clique e cada texto vira um passo. Senhas não são guardadas.</p>
        <StepList steps={steps} empty="Nada ainda." />
        <div className="form-actions">
          <button className="button" data-kind="primary" onClick={() => attempt(finishRecording(true))}>
            Concluir
          </button>
          <button className="button" onClick={() => attempt(finishRecording(false))}>
            Descartar
          </button>
        </div>
      </section>
    </div>
  );
}

function StepList({ steps, empty, onChange }: { steps: Step[]; empty: string; onChange?: (steps: Step[]) => void }) {
  if (!steps.length) return <p className="muted">{empty}</p>;
  const move = (at: number, by: 1 | -1) => {
    const next = [...steps];
    [next[at], next[at + by]] = [next[at + by]!, next[at]!];
    onChange?.(next);
  };
  return (
    <ol className="steps">
      {steps.map((step, index) => (
        <li key={step.id}>
          <span>
            {describeStep(step)}
            {step.risky && (
              <small className="warn">
                <TriangleAlert size={12} aria-hidden /> Pergunta antes de repetir
              </small>
            )}
          </span>
          {onChange && (
            <span className="step-actions">
              {step.do === 'type' && !step.secret && <EditText key={step.text} text={step.text} onSave={(text) => onChange(steps.map((item) => (item.id === step.id ? { ...step, text } : item)))} />}
              {step.do === 'click' && (
                <label className="check" title="Para o que compra, apaga ou sai da conta">
                  <input type="checkbox" checked={step.risky} onChange={(event) => onChange(steps.map((item) => (item.id === step.id ? { ...step, risky: event.target.checked } : item)))} /> Perguntar
                </label>
              )}
              <button className="icon-button" aria-label={`Subir o passo ${index + 1}`} disabled={index === 0} onClick={() => move(index, -1)}>
                <ArrowUp size={14} />
              </button>
              <button className="icon-button" aria-label={`Descer o passo ${index + 1}`} disabled={index === steps.length - 1} onClick={() => move(index, 1)}>
                <ArrowDown size={14} />
              </button>
              <button className="icon-button" aria-label={`Apagar o passo ${index + 1}`} onClick={() => onChange(steps.filter(({ id }) => id !== step.id))}>
                <Trash2 size={14} />
              </button>
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function EditText({ text, onSave }: { text: string; onSave: (text: string) => void }) {
  const [typed, setTyped] = useState(text);
  return <input className="field" aria-label="Texto a digitar" maxLength={5000} value={typed} onChange={(event) => setTyped(event.target.value)} onBlur={() => typed !== text && onSave(typed)} />;
}

/** What cannot be recorded, because nobody does it with the mouse. */
const EXTRA = { wait: 'Esperar um texto', pause: 'Esperar um tempo', scroll: 'Rolar a página', open: 'Abrir um endereço', press: 'Apertar uma tecla' };

function AddStep({ isWindow, onAdd }: { isWindow: boolean; onAdd: (step: Step) => void }) {
  const [kind, setKind] = useState<keyof typeof EXTRA | ''>('');
  const [value, setValue] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const number = Number(value.replace(',', '.'));
    const url = toUrl(value);
    const step: StepAction | null =
      kind === 'wait' && value.trim()
        ? { do: 'wait', text: value.trim().slice(0, 300), seconds: 10 }
        : kind === 'pause' && number > 0
          ? { do: 'wait', text: '', seconds: Math.min(60, Math.max(0.1, number)) }
          : kind === 'scroll' && number >= 0 && value.trim()
            ? { do: 'scroll', y: Math.min(100_000, Math.round(number)) }
            : kind === 'open' && url
              ? { do: 'open', url }
              : kind === 'press' && value in KEY_NAMES
                ? { do: 'press', key: value }
                : null;
    if (!step) return;
    onAdd({ ...step, id: newId(), risky: false });
    setKind('');
    setValue('');
  };
  const PLACEHOLDERS = { wait: 'Texto que aparece quando fica pronto', pause: 'Segundos', scroll: 'Posição, em pixels', open: 'Endereço' };
  return (
    <form className="inline-form" onSubmit={submit}>
      <select
        aria-label="Adicionar passo"
        value={kind}
        onChange={(event) => {
          const next = event.target.value as keyof typeof EXTRA | '';
          setKind(next);
          setValue(next === 'press' ? 'Escape' : '');
        }}
      >
        <option value="">Adicionar outro passo…</option>
        {Object.entries(EXTRA).filter(([id]) => !isWindow || id !== 'open').map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      {kind === 'press' ? (
        <select aria-label="Tecla" value={value} onChange={(event) => setValue(event.target.value)}>
          {Object.entries(KEY_NAMES).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      ) : (
        kind && <input className="field" autoFocus aria-label={EXTRA[kind]} placeholder={PLACEHOLDERS[kind]} value={value} onChange={(event) => setValue(event.target.value)} />
      )}
      {kind && <button className="button">Adicionar</button>}
    </form>
  );
}

function AskForSteps({ project, screen, disabled, onAsk }: { project: Project; screen: Screen; disabled: boolean; onAsk: (start: () => void) => void }) {
  const [goal, setGoal] = useState('');
  const choice = useAi((state) => state.choice);
  const ready = useAiReady();
  const start = () =>
    attempt(searchSteps(project.id, screen.id, goal, choice).then(() => setGoal('')));
  return (
    <section>
      <h2>Pedir a uma IA</h2>
      <p className="hint">Ela procura o caminho e os passos ficam guardados. Antes de enviar um formulário, comprar, apagar ou sair da conta, você é consultado. Ela não digita senhas. As imagens da tela são enviadas à IA escolhida.</p>
      <textarea className="field" aria-label="Aonde chegar" rows={2} maxLength={2000} placeholder="Por exemplo: a tela do primeiro pedido, com o menu Conta aberto" value={goal} onChange={(event) => setGoal(event.target.value)} />
      <div className="form-actions">
        <button className="button" disabled={disabled || !ready || goal.trim().length < 3} onClick={() => onAsk(start)}>
          <Sparkles size={14} aria-hidden /> Procurar o caminho
        </button>
        <AiPicker />
      </div>
    </section>
  );
}

/** Another screen, the same as this one but with something done on both sides: a menu open, or the mouse over a button. */
function NewState({ screen, isSite }: { screen: Screen; isSite: boolean }) {
  const controls = useReview((state) => state.results[screen.id]?.result.controls) ?? [];
  const [action, setAction] = useState<keyof typeof ACTIONS>('hover');
  const [at, setAt] = useState('0');
  const isBusy = useReview((state) => state.work !== null);
  if (!controls.length) return <p className="hint">Para criar um estado a partir desta tela, como um menu aberto ou o mouse sobre um botão, compare-a uma vez.</p>;
  const add = () => {
    const on: Locator | undefined = controls[Number(at)];
    if (!on) return;
    const state = stateOf(screen, action, on, isSite);
    attempt(changeScreens((all) => all.flatMap((item) => (item.id === screen.id ? [item, state] : [item]))).then(() => openScreen(state.id, 'steps')));
  };
  return (
    <div className="inline-form">
      <span>Criar um estado:</span>
      <select aria-label="Estado" value={action} onChange={(event) => setAction(event.target.value as keyof typeof ACTIONS)}>
        {Object.entries(ACTIONS).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      <select aria-label="Elemento" value={at} onChange={(event) => setAt(event.target.value)}>
        {controls.map((control, index) => (
          <option key={`${control.path}-${index}`} value={index}>
            {labelOf(control)}
          </option>
        ))}
      </select>
      <button className="button" disabled={isBusy} onClick={add}>
        Criar
      </button>
    </div>
  );
}
