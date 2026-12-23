import { ArrowLeft, ChevronRight, File } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { DirectoryEntry, FileContent } from '@shared/workspace';
import { Code } from '../code/Code';
import { languageOfFile } from '../code/highlight';
import { errorText } from '../ui/format';

export function FilesTab({ cwd }: { cwd: string }) {
  const [file, setFile] = useState<string | null>(null);
  return (
    <>
      {file && <Viewer cwd={cwd} path={file} onBack={() => setFile(null)} />}
      {/* Kept in place so the open folders are still open when the user comes back. */}
      <div hidden={file !== null} className="tree">
        <Directory cwd={cwd} path="." onOpen={setFile} />
      </div>
    </>
  );
}

function Directory({ cwd, path, onOpen }: { cwd: string; path: string; onOpen: (path: string) => void }) {
  const [entries, setEntries] = useState<DirectoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    window.app.listDirectory(cwd, path).then(
      (list) => current && setEntries(list),
      (reason: unknown) => current && setError(errorText(reason)),
    );
    return () => {
      current = false;
    };
  }, [cwd, path]);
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

function Viewer({ cwd, path, onBack }: { cwd: string; path: string; onBack: () => void }) {
  const [content, setContent] = useState<FileContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    window.app.readFile(cwd, path).then(setContent, (reason: unknown) => setError(errorText(reason)));
  }, [cwd, path]);
  const language = useMemo(() => languageOfFile(path), [path]);
  return (
    <>
      <div className="panel-bar">
        <button className="icon-button" aria-label="Voltar aos arquivos" onClick={onBack}>
          <ArrowLeft size={15} />
        </button>
        <code title={path}>{path}</code>
      </div>
      {error && <p className="error panel-note">{error}</p>}
      {content?.kind === 'binary' && <p className="panel-note">Arquivo binário, sem visualização.</p>}
      {content?.kind === 'too-large' && <p className="panel-note">Arquivo grande demais para mostrar aqui ({Math.round(content.bytes / 1e6)} MB).</p>}
      {content?.kind === 'text' && (
        <pre className="file-view" tabIndex={0}>
          <Code code={content.text} language={language} />
        </pre>
      )}
    </>
  );
}
