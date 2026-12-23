import { attempt } from '@platform/renderer/notices';
import { ChevronRight, File, FolderTree, MessageSquareQuote, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SessionSnapshot } from '@platform/shared/session';
import type { DirectoryEntry } from '@tools/ia-desktop/shared/workspace';
import { checkDisk, close, filesOf, mount, openFile, reportSave, selectedLines, settle, show, useEditor, type OpenFile } from '../editor/documents';
import { focusComposer } from '../session/focus';
import { useApp } from '../store';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { errorText } from '@platform/renderer/ui/format';
import { workMarker } from './ChangesTab';

export function FilesTab({ session }: { session: SessionSnapshot }) {
  const { cwd } = session;
  const files = filesOf(useEditor((state) => state.files), cwd);
  const activeKey = useEditor((state) => state.active[cwd.toLowerCase()] ?? null);
  const active = files.find(({ key }) => key === activeKey) ?? null;
  const [closing, setClosing] = useState<OpenFile | null>(null);

  const marker = workMarker(session);
  useEffect(() => {
    const check = () => attempt(checkDisk(filesOf(useEditor.getState().files, cwd)));
    check();
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [cwd, marker]);

  return (
    <>
      {files.length > 0 && (
        <div className="editor-tabs">
          <button className="icon-button" aria-label="Árvore de arquivos" aria-pressed={!active} onClick={() => show(cwd, null)}>
            <FolderTree size={15} />
          </button>
          <ul aria-label="Arquivos abertos">
            {files.map((file) => (
              <li key={file.key} data-active={file === active || undefined}>
                <button title={file.path} aria-current={file === active} onClick={() => show(cwd, file.key)}>
                  {file.path.slice(file.path.lastIndexOf('/') + 1)}
                  {file.dirty && <span className="unsaved" role="img" aria-label="Não salvo" />}
                </button>
                <button className="icon-button" aria-label={`Fechar ${file.path}`} onClick={() => (file.dirty ? setClosing(file) : close(file.key))}>
                  <X size={13} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {active && <Editor key={active.key} file={active} sessionId={session.id} />}
      {/* Kept in place so the open folders are still open when the user comes back. */}
      <div hidden={active !== null} className="tree">
        <Directory cwd={cwd} path="." onOpen={(path) => attempt(openFile(cwd, path))} />
      </div>
      {closing && (
        <ConfirmDialog title={`Fechar ${closing.path} sem salvar?`} action="Fechar sem salvar" onConfirm={() => close(closing.key)} onClose={() => setClosing(null)}>
          <p>As alterações feitas neste arquivo serão perdidas.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

function Editor({ file, sessionId }: { file: OpenFile; sessionId: string }) {
  const { key, path, dirty, readOnly, outdated } = file;
  const container = useRef<HTMLDivElement>(null);
  const { setDraft } = useApp();
  useEffect(() => mount(key, container.current!), [key]);

  const quote = () => {
    const selection = selectedLines();
    const place = !selection ? `Em ${path}: ` : selection.from === selection.to ? `Em ${path}, linha ${selection.from}: ` : `Em ${path}, linhas ${selection.from} a ${selection.to}: `;
    setDraft(sessionId, (draft) => [draft.trimEnd(), place].filter(Boolean).join('\n'));
    focusComposer();
  };
  return (
    <div
      className="editor"
      onKeyDown={(event) => {
        if (!event.ctrlKey || event.shiftKey || event.altKey || event.key.toLowerCase() !== 's') return;
        event.preventDefault();
        reportSave(key);
      }}
    >
      <div className="panel-bar">
        <code title={path}>{path}</code>
        {readOnly && <span className="muted">Só leitura: outra codificação</span>}
        <button className="icon-button" aria-label="Citar na conversa" title="Citar na conversa as linhas selecionadas" onClick={quote}>
          <MessageSquareQuote size={15} />
        </button>
        {!readOnly && (
          <button className="button" disabled={!dirty} title="Ctrl+S" onClick={() => reportSave(key)}>
            Salvar
          </button>
        )}
      </div>
      {outdated && (
        <div className="git-notice" data-tone="warn" role="alert">
          <span>Este arquivo mudou no disco enquanto você o editava.</span>
          <button className="button" onClick={() => attempt(settle(key, 'disk'))}>
            Usar a versão do disco
          </button>
          <button className="button" onClick={() => attempt(settle(key, 'mine'))}>
            Salvar a minha por cima
          </button>
        </div>
      )}
      <div className="editor-text" ref={container} />
    </div>
  );
}

function Directory({ cwd, path, onOpen }: { cwd: string; path: string; onOpen: (path: string) => void }) {
  const [entries, setEntries] = useState<DirectoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const version = useApp((state) => state.repositoryVersion);
  useEffect(() => {
    let current = true;
    window.app.listDirectory(cwd, path).then(
      (list) => current && (setEntries(list), setError(null)),
      (reason: unknown) => current && setError(errorText(reason)),
    );
    return () => {
      current = false;
    };
  }, [cwd, path, version]);
  if (error) return <p className="error panel-note">{error}</p>;
  if (entries?.length === 0) return <p className="panel-note">Pasta vazia.</p>;
  return (
    <ul>
      {entries?.map((entry) => (
        <li key={entry.path}>
          {entry.directory ? (
            <Folder cwd={cwd} entry={entry} onOpen={onOpen} />
          ) : (
            <button onClick={() => onOpen(entry.path)}>
              <File size={14} aria-hidden /> {entry.name}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Folder({ cwd, entry, onOpen }: { cwd: string; entry: DirectoryEntry; onOpen: (path: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronRight size={14} aria-hidden /> {entry.name}
      </button>
      {open && <Directory cwd={cwd} path={entry.path} onOpen={onOpen} />}
    </>
  );
}
