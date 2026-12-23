import { useSettings } from '@platform/renderer/settings/useSettings';
import { ChevronRight } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { parseConflicts, resolveParts, type ConflictChoice } from '@tools/ia-desktop/shared/conflict';
import { sideNames, type ConflictFile, type ConflictText, type GitProgress } from '@tools/ia-desktop/shared/git';
import { PROVIDER_IDS, PROVIDERS, isReady, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import { useApp } from '../store';
import { errorText } from '@platform/renderer/ui/format';
import { conflictPrompt } from './conflictPrompt';
import type { GitTool } from './useGit';

interface Props {
  git: GitTool;
  progress: GitProgress;
  statuses: Partial<Record<ProviderId, EnvStatus>>;
}

export function ConflictView({ git, progress, statuses }: Props) {
  const { conflicts, operation } = progress;
  const [open, setOpen] = useState<string | null>(conflicts[0]?.path ?? null);
  if (!conflicts.length) return <p className="panel-note">Todos os conflitos foram resolvidos. Use Continuar para concluir.</p>;
  return (
    <>
      <div className="git-section">
        <h2>Resolver conflitos</h2>
        <p>Os dois lados mudaram os mesmos trechos. Escolha o que fica em cada um, ou peça a uma IA e depois confira.</p>
        <AskAgent git={git} progress={progress} statuses={statuses} />
      </div>
      {conflicts.map((file) => (
        <section key={file.path} className="conflict-file">
          <button className="change" aria-expanded={open === file.path} onClick={() => setOpen(open === file.path ? null : file.path)}>
            <ChevronRight size={14} aria-hidden />
            <code title={file.path}>{file.path}</code>
          </button>
          {open === file.path && <Conflict git={git} file={file} names={sideNames(operation)} />}
        </section>
      ))}
    </>
  );
}

function AskAgent({ git, progress, statuses }: Props) {
  const createSession = useApp((state) => state.createSession);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = async (provider: ProviderId) => {
    setBusy(true);
    setError(null);
    try {
      await createSession({
        provider,
        cwd: git.cwd,
        settings: { ...useSettings.getState().defaults[provider], permission: 'edits' },
        prompt: conflictPrompt(progress),
        attachments: [],
        isolate: false,
        origin: null,
      });
    } catch (reason) {
      setError(errorText(reason));
      setBusy(false);
    }
  };
  return (
    <div className="git-buttons">
      {PROVIDER_IDS.filter((id) => isReady(statuses[id])).map((id) => (
        <button key={id} className="button" disabled={busy || git.busy !== null} onClick={() => void ask(id)}>
          Pedir ao {PROVIDERS[id].name}
        </button>
      ))}
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

function Conflict({ git, file, names }: { git: GitTool; file: ConflictFile; names: ReturnType<typeof sideNames> }) {
  const { path } = file;
  const { cwd, version } = git;
  /** undefined while loading. */
  const [content, setContent] = useState<ConflictText | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<number, ConflictChoice>>({});
  useEffect(() => {
    let current = true;
    window.app.gitReadConflict(cwd, path).then(
      (latest) => {
        if (!current) return;
        setError(null);
        setContent((before) => {
          // Choices belong to the text they were made on. Reading the same text again keeps them.
          if (before?.text !== latest?.text) setChoices({});
          return latest;
        });
      },
      (reason: unknown) => current && setError(errorText(reason)),
    );
    return () => {
      current = false;
    };
    // `version` marks a new reading of the repository: an agent may have changed the file.
  }, [cwd, path, version]);

  const disabled = git.busy !== null;
  if (error) return <p className="error panel-note">{error}</p>;
  if (content === undefined) return null;
  const parts = content && parseConflicts(content.text, content.markerSize);
  if (!content || !parts) {
    const describe = (side: 'ours' | 'theirs') => (file[side] ? 'Manter a versão' : 'Excluir o arquivo');
    return (
      <div className="conflict-body">
        <p className="muted">
          {file.ours && file.theirs ? 'Este arquivo não pode ser resolvido por trechos.' : 'Um lado excluiu o arquivo, e o outro o alterou.'}
        </p>
        <div className="git-buttons">
          {(['ours', 'theirs'] as const).map((side) => (
            <button key={side} className="button" disabled={disabled} onClick={() => void git.takeSide(path, side)}>
              {describe(side)} ({names[side].toLowerCase()})
            </button>
          ))}
        </div>
      </div>
    );
  }

  const total = parts.filter(({ kind }) => kind === 'conflict').length;
  const made = Array.from({ length: total }, (_, index) => choices[index]).filter((choice) => choice !== undefined);
  let index = -1;
  return (
    <div className="conflict-body">
      {total === 0 ? (
        <p>Não há mais marcas de conflito neste arquivo. Confira o conteúdo e confirme.</p>
      ) : (
        <div className="git-buttons">
          {(['ours', 'theirs'] as const).map((side) => (
            <button key={side} className="link" onClick={() => setChoices(Object.fromEntries(Array.from({ length: total }, (_, item) => [item, side])))}>
              Usar “{names[side]}” em tudo
            </button>
          ))}
        </div>
      )}
      {parts.map((part, key) => {
        if (part.kind === 'same') return <Context key={key} text={part.text} whole={total === 0} />;
        const item = (index += 1);
        return (
          <Choice
            key={key}
            position={item + 1}
            ours={part.ours}
            theirs={part.theirs}
            names={names}
            value={choices[item]}
            onChange={(choice) => setChoices((current) => ({ ...current, [item]: choice }))}
          />
        );
      })}
      <div className="git-buttons">
        <button
          className="button"
          data-kind="primary"
          disabled={disabled || made.length < total}
          onClick={() => void git.resolveConflict(path, content.text, resolveParts(parts, made))}
        >
          Marcar como resolvido
        </button>
        {made.length < total && <span className="muted">{total - made.length === 1 ? 'Falta 1 escolha' : `Faltam ${total - made.length} escolhas`}</span>}
      </div>
    </div>
  );
}

const CONTEXT = 3;

/** Only the lines next to a conflict help to decide it. */
function Context({ text, whole }: { text: string; whole: boolean }) {
  const lines = text.replace(/\r?\n$/, '').split('\n');
  const short = whole || lines.length <= CONTEXT * 2 + 1 ? lines : [...lines.slice(0, CONTEXT), '⋯', ...lines.slice(-CONTEXT)];
  return <pre className="conflict-same">{short.join('\n')}</pre>;
}

function Choice({ position, ours, theirs, names, value, onChange }: {
  position: number;
  ours: string;
  theirs: string;
  names: { ours: string; theirs: string };
  value: ConflictChoice | undefined;
  onChange: (choice: ConflictChoice) => void;
}) {
  const group = useId();
  const option = (choice: ConflictChoice, label: string, content?: string) => (
    <label className="conflict-side" data-only-label={content === undefined || undefined}>
      <span>
        <input type="radio" name={group} checked={value === choice} onChange={() => onChange(choice)} />
        {label}
      </span>
      {content !== undefined && <pre>{content || '(nada)'}</pre>}
    </label>
  );
  return (
    <fieldset className="conflict-choice">
      <legend className="visually-hidden">Conflito {position}</legend>
      {option('ours', names.ours, ours)}
      {option('theirs', names.theirs, theirs)}
      {option('ours-theirs', 'Os dois, nesta ordem')}
    </fieldset>
  );
}
