import { errorText } from '@platform/renderer/ui/format';
import { AppWindow, FileArchive, Folder, Globe } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Choice } from '@tool/shared/ipc';
import { goHome, openProject, useReview } from '../store';
import { toUrl } from '../url';
import { WindowPicker } from '../WindowPicker';

const SOURCES = [
  { id: 'file', label: 'Arquivo', hint: 'ZIP, HTML ou imagem', Icon: FileArchive },
  { id: 'folder', label: 'Pasta', hint: 'Canvas, HTML ou imagens', Icon: Folder },
  { id: 'url', label: 'Endereço', hint: 'Um site publicado', Icon: Globe },
] as const;
const TARGETS = [
  { id: 'site', label: 'Site', hint: 'Pelo endereço', Icon: Globe },
  { id: 'window', label: 'Programa', hint: 'Uma janela do Windows', Icon: AppWindow },
] as const;

export function NewReview() {
  const [source, setSource] = useState<(typeof SOURCES)[number]['id']>('file');
  const [choice, setChoice] = useState<Choice | null>(null);
  const [referenceUrl, setReferenceUrl] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<(typeof TARGETS)[number]['id']>('site');
  const [target, setTarget] = useState('');
  const [program, setProgram] = useState<Choice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useReview((state) => state.work !== null);

  const choose = async (kind: 'file' | 'folder') => {
    const next = await window.app.chooseReference(kind);
    if (!next) return;
    setChoice(next);
    setError(null);
    setName((current) => current || next.name.replace(/\.[a-z]+$/i, ''));
  };
  const create = async (event: FormEvent) => {
    event.preventDefault();
    const [from, to] = [toUrl(referenceUrl), toUrl(target)];
    if (source === 'url' ? !from : !choice) return setError(source === 'url' ? 'Escreva o endereço do protótipo, sem usuário e senha.' : 'Escolha o protótipo.');
    if (kind === 'window' && !program) return setError('Escolha a janela do programa.');
    if (kind === 'site' && !to) return setError('Escreva o endereço da aplicação, como localhost:3000, sem usuário e senha.');
    setError(null);
    try {
      const project = await window.app.createProject({ name: name.trim() || (kind === 'window' ? program!.name.slice(0, 200) : new URL(to!).host), reference: source === 'url' ? { url: from! } : { choice: choice!.id }, target: kind === 'window' ? { choice: program!.id } : to! });
      await openProject(project.id);
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  return (
    <main className="page review-new">
      <h1>Nova revisão</h1>
      <form onSubmit={(event) => void create(event)}>
        <fieldset>
          <legend>Protótipo</legend>
          <div className="source-options">
            {SOURCES.map(({ id, label, hint, Icon }) => (
              <label key={id}>
                <input
                  type="radio"
                  name="source"
                  checked={source === id}
                  onChange={() => {
                    setSource(id);
                    setChoice(null);
                  }}
                />
                <Icon size={18} aria-hidden />
                <span>
                  {label}
                  <small>{hint}</small>
                </span>
              </label>
            ))}
          </div>
          {source === 'url' ? (
            <input className="field" aria-label="Endereço do protótipo" placeholder="https://" spellCheck={false} value={referenceUrl} onChange={(event) => setReferenceUrl(event.target.value)} />
          ) : (
            <div className="chosen">
              <button type="button" className="button" onClick={() => void choose(source).catch((reason: unknown) => setError(errorText(reason)))}>
                {choice ? 'Trocar' : source === 'file' ? 'Escolher arquivo' : 'Escolher pasta'}
              </button>
              <span className={choice ? undefined : 'muted'}>{choice?.name ?? 'Nada escolhido'}</span>
            </div>
          )}
        </fieldset>
        <fieldset>
          <legend>Aplicação</legend>
          <div className="source-options">
            {TARGETS.map(({ id, label, hint, Icon }) => (
              <label key={id}>
                <input type="radio" name="target" checked={kind === id} onChange={() => setKind(id)} />
                <Icon size={18} aria-hidden />
                <span>
                  {label}
                  <small>{hint}</small>
                </span>
              </label>
            ))}
          </div>
          {kind === 'site' ? <input className="field" aria-label="Endereço da aplicação" placeholder="localhost:3000" spellCheck={false} value={target} onChange={(event) => setTarget(event.target.value)} /> : <WindowPicker value={program} onChange={setProgram} />}
        </fieldset>
        <label className="form-row">
          Nome da revisão
          <input className="field" maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button className="button" data-kind="primary" disabled={busy}>
            Criar revisão
          </button>
          <button type="button" className="button" disabled={busy} onClick={goHome}>
            Cancelar
          </button>
        </div>
      </form>
    </main>
  );
}
