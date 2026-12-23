import { useId, useState, type FormEvent } from 'react';
import { PROVIDERS, type ProviderId } from '@platform/shared/provider';
import type { PendingRequest, Question, RequestAnswer } from '@platform/shared/session';
import { FileDiff } from '@platform/renderer/ui/Diff';
import { errorText } from '@platform/renderer/ui/format';
import { Markdown } from '@platform/renderer/ui/Markdown';

interface Props {
  request: PendingRequest;
  sessionId: string;
  provider: ProviderId;
  cwd: string;
}

export function RequestCard({ request, sessionId, provider, cwd }: Props) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answer = async (value: RequestAnswer) => {
    setSending(true);
    setError(null);
    try {
      await window.app.answerRequest(sessionId, request.id, value);
    } catch (reason) {
      setError(errorText(reason));
      setSending(false);
    }
  };
  return (
    <section className="request" aria-label="O agente precisa de você" data-testid="request">
      {request.kind === 'question' ? (
        <QuestionForm questions={request.questions} sending={sending} onAnswer={answer} />
      ) : (
        <Approval request={request} name={PROVIDERS[provider].name} cwd={cwd} sending={sending} onAnswer={answer} />
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

type ApprovalRequest = Exclude<PendingRequest, { kind: 'question' }>;

function approvalTitle(request: ApprovalRequest, name: string): string {
  switch (request.kind) {
    case 'command':
      if (request.input) return `${name} quer enviar texto a um programa em execução`;
      return request.command ? `${name} quer executar um comando` : `${name} pede acesso à rede`;
    case 'files':
      return request.files.length > 1 ? `${name} quer alterar ${request.files.length} arquivos` : `${name} quer alterar um arquivo`;
    case 'plan':
      return `${name} propôs um plano`;
    case 'tool':
      return `${name} pede permissão`;
  }
}

function Approval({ request, name, cwd, sending, onAnswer }: {
  request: ApprovalRequest;
  name: string;
  cwd: string;
  sending: boolean;
  onAnswer: (answer: RequestAnswer) => void;
}) {
  const [refusing, setRefusing] = useState(false);
  const [message, setMessage] = useState('');
  // Only Claude's protocol carries the reason back to the agent.
  const canExplain = request.kind === 'plan' || name === PROVIDERS.claude.name;
  const deny = () => onAnswer({ kind: 'decision', decision: 'deny', ...(message.trim() && { message }) });
  return (
    <>
      <h2>{approvalTitle(request, name)}</h2>
      {request.reason && <p className="muted">{request.reason}</p>}
      {request.kind === 'command' && request.command && <pre className="request-body">{request.command}</pre>}
      {request.kind === 'files' && request.files.map((file) => <FileDiff key={file.path} file={file} cwd={cwd} />)}
      {request.kind === 'tool' && (
        <>
          <p>{request.title}</p>
          {request.detail && <pre className="request-body">{request.detail}</pre>}
        </>
      )}
      {request.kind === 'plan' && <Markdown text={request.plan} />}
      {request.grants.length > 0 && (
        <div className="grants">
          <p>Ao permitir, você também libera:</p>
          <ul>
            {request.grants.map((grant) => (
              <li key={grant}>{grant}</li>
            ))}
          </ul>
        </div>
      )}
      {refusing && (
        <input
          autoFocus
          className="field"
          aria-label="O que deve mudar"
          placeholder="O que deve mudar? (opcional)"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && deny()}
        />
      )}
      <div className="request-actions">
        {request.decisions.includes('allow') && (
          <button className="button" data-kind="primary" disabled={sending} onClick={() => onAnswer({ kind: 'decision', decision: 'allow' })}>
            {request.kind === 'plan' ? 'Aprovar plano' : 'Permitir'}
          </button>
        )}
        {request.decisions.includes('allow-session') && (
          <button className="button" disabled={sending} onClick={() => onAnswer({ kind: 'decision', decision: 'allow-session' })}>
            Permitir nesta conversa
          </button>
        )}
        <button className="button" disabled={sending} onClick={() => (canExplain && !refusing ? setRefusing(true) : deny())}>
          {refusing ? 'Enviar recusa' : 'Recusar'}
        </button>
      </div>
    </>
  );
}

interface Choice {
  selected: string[];
  other: string;
  useOther: boolean;
}

export function choiceValues(question: Question, { selected, other, useOther }: Choice): string[] {
  const text = other.trim();
  const custom = (useOther || question.options.length === 0) && text ? [text] : [];
  return question.multiple ? [...selected, ...custom] : custom.length ? custom : useOther ? [] : selected;
}

function QuestionForm({ questions, sending, onAnswer }: {
  questions: Question[];
  sending: boolean;
  onAnswer: (answer: RequestAnswer) => void;
}) {
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const choiceOf = (id: string): Choice => choices[id] ?? { selected: [], other: '', useOther: false };
  const values = Object.fromEntries(questions.map((question) => [question.id, choiceValues(question, choiceOf(question.id))]));
  const complete = questions.every(({ id }) => values[id]!.length > 0);
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (complete) onAnswer({ kind: 'answers', answers: values });
      }}
    >
      {questions.map((question) => (
        <QuestionFields
          key={question.id}
          question={question}
          choice={choiceOf(question.id)}
          onChange={(choice) => setChoices((current) => ({ ...current, [question.id]: choice }))}
        />
      ))}
      <div className="request-actions">
        <button className="button" data-kind="primary" disabled={!complete || sending}>
          Responder
        </button>
      </div>
    </form>
  );
}

function QuestionFields({ question, choice, onChange }: { question: Question; choice: Choice; onChange: (choice: Choice) => void }) {
  const name = useId();
  const type = question.multiple ? 'checkbox' : 'radio';
  const toggle = (label: string, checked: boolean) => {
    if (!question.multiple) onChange({ ...choice, selected: [label], useOther: false });
    else onChange({ ...choice, selected: checked ? [...choice.selected, label] : choice.selected.filter((item) => item !== label) });
  };
  return (
    <fieldset className="question">
      <legend>{question.text}</legend>
      {question.options.map(({ label, description }) => (
        <label key={label} className="option">
          <input type={type} name={name} checked={choice.selected.includes(label)} onChange={(event) => toggle(label, event.target.checked)} />
          <span>
            {label}
            {description && <small>{description}</small>}
          </span>
        </label>
      ))}
      {question.allowOther && question.options.length > 0 && (
        <label className="option">
          <input
            type={type}
            name={name}
            checked={choice.useOther}
            onChange={(event) => onChange({ ...choice, useOther: event.target.checked, ...(!question.multiple && { selected: [] }) })}
          />
          <span>Outra resposta</span>
        </label>
      )}
      {(choice.useOther || question.options.length === 0) && (
        <input
          autoFocus
          className="field"
          type={question.secret ? 'password' : 'text'}
          aria-label={question.text}
          value={choice.other}
          onChange={(event) => onChange({ ...choice, other: event.target.value })}
        />
      )}
    </fieldset>
  );
}
