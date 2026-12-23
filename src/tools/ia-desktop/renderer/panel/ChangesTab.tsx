import { ChevronRight, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SessionSnapshot } from '@platform/shared/session';
import type { ChangedFile, WorkspaceChanges } from '@tools/ia-desktop/shared/workspace';
import { Tokens } from '@platform/renderer/code/Code';
import { useDiffColours } from '@platform/renderer/code/diffTokens';
import { languageOfFile } from '@platform/renderer/code/highlight';
import { useApp } from '../store';
import { errorText } from '@platform/renderer/ui/format';
import { GitActions } from './GitActions';
import { lineComment, parseDiff, type DiffLine } from '@platform/renderer/code/diff';

const KIND = { add: 'novo', update: '', delete: 'excluído', rename: 'renomeado', conflict: 'conflito' };

/** Changes whenever the agent finishes an action that may have touched the files. */
export function workMarker({ items, running }: SessionSnapshot): string {
  return `${items.filter((item) => item.kind === 'tool' && item.status !== 'running').length}-${running}`;
}

export function ChangesTab({ session }: { session: SessionSnapshot }) {
  const { cwd, id } = session;
  const show = useApp((state) => state.show);
  const [changes, setChanges] = useState<WorkspaceChanges | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++latest.current;
    try {
      const result = await window.app.getChanges(cwd);
      if (request !== latest.current) return;
      setChanges(result);
      setVersion(request);
      setError(null);
    } catch (reason) {
      if (request === latest.current) setError(errorText(reason));
    }
  }, [cwd]);

  const marker = workMarker(session);
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 250);
    return () => clearTimeout(timer);
  }, [refresh, marker]);
  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  const toggle = (path: string) => {
    const next = new Set(open);
    if (!next.delete(path)) next.add(path);
    setOpen(next);
  };

  if (error) {
    return (
      <p className="error panel-note" role="alert">
        {error}
      </p>
    );
  }
  if (!changes) return null;
  if (!changes.root) return <p className="panel-note">Esta pasta não é um repositório Git, por isso não há como comparar alterações.</p>;
  const total = changes.files.reduce((sum, file) => ({ added: sum.added + (file.added ?? 0), removed: sum.removed + (file.removed ?? 0) }), { added: 0, removed: 0 });
  return (
    <>
      <div className="panel-bar">
        <code>{changes.branch ?? 'sem branch'}</code>
        <Stat {...total} />
        <button className="link" onClick={() => show({ screen: 'git', cwd })}>
          Abrir no Git
        </button>
        <button className="icon-button" aria-label="Atualizar alterações" onClick={() => void refresh()}>
          <RefreshCw size={14} />
        </button>
      </div>
      {changes.files.length === 0 && <p className="panel-note">Nenhuma alteração desde o último commit.</p>}
      <GitActions session={session} dirty={changes.files.length > 0} version={version} onChanged={() => void refresh()} />
      <ul className="change-list">
        {changes.files.map((file) => (
          <li key={file.path}>
            <button className="change" aria-expanded={open.has(file.path)} onClick={() => toggle(file.path)}>
              <ChevronRight size={14} aria-hidden />
              <code title={file.from ? `${file.from} → ${file.path}` : file.path}>{file.path}</code>
              {KIND[file.kind] && <span className="muted">{KIND[file.kind]}</span>}
              {file.added === null ? <span className="muted">binário</span> : <Stat added={file.added} removed={file.removed ?? 0} />}
            </button>
            {open.has(file.path) && <FileChanges cwd={cwd} file={file} version={version} sessionId={id} />}
          </li>
        ))}
      </ul>
    </>
  );
}

function Stat({ added, removed }: { added: number; removed: number }) {
  return (
    <span className="diff-stat">
      {added > 0 && <span className="added">+{added}</span>}
      {removed > 0 && <span className="removed">−{removed}</span>}
    </span>
  );
}

const sameLine = (a: DiffLine, b: DiffLine) => a.kind === b.kind && a.number === b.number && a.text === b.text;

function FileChanges({ cwd, file, version, sessionId }: { cwd: string; file: ChangedFile; version: number; sessionId: string }) {
  const [lines, setLines] = useState<DiffLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The line itself, not its position: the diff can change while the user is typing.
  const [commenting, setCommenting] = useState<DiffLine | null>(null);
  const [comment, setComment] = useState('');
  const setDraft = useApp((state) => state.setDraft);

  useEffect(() => {
    let current = true;
    window.app.getFileDiff(cwd, file).then(
      (diff) => current && setLines(parseDiff(diff)),
      (reason: unknown) => current && setError(errorText(reason)),
    );
    return () => {
      current = false;
    };
    // `version` marks a new reading of the folder, even when this file's counts did not change.
  }, [cwd, file, version]);

  const add = (line: DiffLine) => {
    if (!comment.trim()) return;
    setDraft(sessionId, (draft) => [draft.trimEnd(), lineComment(file.path, line, comment)].filter(Boolean).join('\n'));
    setComment('');
    setCommenting(null);
  };

  const language = useMemo(() => languageOfFile(file.path), [file.path]);
  const colours = useDiffColours(lines, language);
  if (error) return <p className="error panel-note">{error}</p>;
  if (!lines) return null;
  if (lines.length === 0) return <p className="panel-note">Sem linhas para mostrar.</p>;
  const target = commenting ? lines.findIndex((line) => sameLine(line, commenting)) : -1;
  return (
    <div className="review" role="group" aria-label={`Alterações de ${file.path}`}>
      {commenting && target < 0 && (
        <p className="panel-note" role="status">
          A linha que você comentava mudou. Escolha a linha de novo; o texto foi mantido.
        </p>
      )}
      {lines.map((line, index) =>
        line.kind === 'hunk' ? (
          // The first marker only helps when it names the surrounding function.
          (index > 0 || line.text) && <div key={index} className="review-hunk">
            {line.text || '⋯'}
          </div>
        ) : (
          <div key={index} className="review-line" data-line={line.kind}>
            <button aria-label={`Comentar a linha ${line.number}`} onClick={() => setCommenting(target === index ? null : line)}>
              {line.number}
            </button>
            <code>{colours[index] ? <Tokens tokens={colours[index]} /> : line.text || ' '}</code>
            {target === index && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  add(line);
                }}
              >
                <input
                  autoFocus
                  className="field"
                  aria-label="Comentário"
                  placeholder="O que deve mudar aqui?"
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  onKeyDown={(event) => event.key === 'Escape' && setCommenting(null)}
                />
                <button className="button" disabled={!comment.trim()}>
                  Adicionar à mensagem
                </button>
              </form>
            )}
          </div>
        ),
      )}
    </div>
  );
}
