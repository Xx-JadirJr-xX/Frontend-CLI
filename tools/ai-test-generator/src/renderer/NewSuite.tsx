import { FileText, Sparkles, X } from 'lucide-react';
import { useEffect, useState, type KeyboardEvent } from 'react';
import type { EnvironmentState } from '@platform/renderer/agents/useEnvironment';
import { attempt } from '@platform/renderer/notices';
import { errorText } from '@platform/renderer/ui/format';
import { isReady } from '@platform/shared/provider';
import { KIND_IDS, KINDS, type Kind } from '@tool/shared/scenario';
import type { ChangedFile, Project, Target } from '@tool/shared/suite';
import { AiPicker } from './AiPicker';
import { openSuite, reloadProject, useTool } from './state';

interface Form {
  kind: Target['kind'];
  files: string[];
  /** Those chosen from the Git changes. */
  changes: string[];
  text: string;
  source: string | null;
  request: string;
  kinds: Kind[];
  amount: number;
}

const EMPTY: Form = { kind: 'files', files: [], changes: [], text: '', source: null, request: '', kinds: KIND_IDS, amount: 10 };
export const AMOUNTS = [5, 10, 20, 40];
const TARGETS: Record<Target['kind'], string> = { files: 'Arquivos', changes: 'Alterações do Git', description: 'Descrição' };

/** What was written is still there after going to another screen, or closing the program. One for each project. */
const keyOf = (project: string) => `ai-test-generator.form.${project.toLowerCase()}`;

function savedForm(project: string): Form {
  try {
    return { ...EMPTY, ...(JSON.parse(localStorage.getItem(keyOf(project)) ?? '{}') as Partial<Form>) };
  } catch {
    return EMPTY;
  }
}

const nameOf = (path: string) => path.split('/').at(-1)!;

const chosenIn = (form: Form) => (form.kind === 'changes' ? form.changes : form.files);

function titleOf(form: Form): string {
  const { kind, text } = form;
  if (kind === 'description') return text.trim().split('\n')[0]!.replace(/^#+\s*/, '').slice(0, 80);
  const [first = '', ...others] = chosenIn(form);
  const names = `${nameOf(first)}${others.length ? ` e mais ${others.length}` : ''}`;
  return kind === 'changes' ? `Alterações: ${names}` : names;
}

export function NewSuite({ project, environment }: { project: Project; environment: EnvironmentState }) {
  const [form, setForm] = useState(() => savedForm(project.path));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ai = useTool((state) => state.ai);
  const change = (changes: Partial<Form>) => {
    setError(null);
    setForm((before) => {
      const next = { ...before, ...changes };
      localStorage.setItem(keyOf(project.path), JSON.stringify(next));
      return next;
    });
  };
  const ready = isReady(environment.statuses[ai.provider]);
  const missing = form.kind === 'description' ? !form.text.trim() : !chosenIn(form).length;

  const create = async (generate: boolean) => {
    setBusy(true);
    setError(null);
    const target: Target = form.kind === 'description' ? { kind: 'description', text: form.text, source: form.source } : { kind: form.kind, files: chosenIn(form) };
    try {
      const id = await window.app.createSuite(project.path, target, titleOf(form), generate ? ai : null, { kinds: form.kinds, amount: form.amount, request: form.request });
      localStorage.removeItem(keyOf(project.path));
      await openSuite(id);
      await reloadProject();
    } catch (reason) {
      setError(errorText(reason));
      setBusy(false);
    }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !event.ctrlKey || busy || missing || !ready) return;
    event.preventDefault();
    void create(true);
  };

  return (
    <main className="new-suite" inert={busy} onKeyDown={onKeyDown}>
      <h1>Novos cenários</h1>
      <fieldset>
        <legend>O que testar</legend>
        <div className="segments">
          {(Object.keys(TARGETS) as Target['kind'][]).map((kind) => (
            <label key={kind}>
              <input type="radio" name="target" checked={form.kind === kind} onChange={() => change({ kind })} />
              {TARGETS[kind]}
            </label>
          ))}
        </div>
      </fieldset>

      {form.kind === 'files' && <FilePicker project={project.path} files={form.files} onChange={(files) => change({ files })} />}
      {form.kind === 'changes' && <ChangesPicker project={project.path} files={form.changes} onChange={(changes) => change({ changes })} />}
      {form.kind === 'description' && (
        <div className="field">
          <label htmlFor="description">Descrição ou requisitos</label>
          <textarea id="description" rows={10} value={form.text} placeholder="Ex.: O frete é grátis em compras a partir de R$ 100. Abaixo disso, custa R$ 10 em SP e R$ 25 nos outros estados." onChange={(event) => change({ text: event.target.value })} />
          <div className="row">
            <button
              className="button"
              onClick={() =>
                attempt(
                  window.app.readRequirements().then((file) => {
                    // What was already written stays.
                    if (file) change({ text: form.text.trim() ? `${form.text.trimEnd()}\n\n${file.text}` : file.text, source: file.name });
                  }),
                )
              }
            >
              <FileText size={15} /> Trazer de um arquivo de texto
            </button>
            {form.source && <span className="muted">Inclui {form.source}</span>}
          </div>
        </div>
      )}

      <div className="field">
        <label htmlFor="request">Pedido para a IA (opcional)</label>
        <textarea id="request" rows={2} value={form.request} placeholder="Ex.: dê atenção aos arredondamentos" onChange={(event) => change({ request: event.target.value })} />
      </div>

      <fieldset className="checks">
        <legend>Tipos de cenário</legend>
        {KIND_IDS.map((kind) => (
          <label key={kind}>
            <input
              type="checkbox"
              checked={form.kinds.includes(kind)}
              onChange={(event) => change({ kinds: KIND_IDS.filter((id) => (id === kind ? event.target.checked : form.kinds.includes(id))) })}
            />
            {KINDS[kind]}
          </label>
        ))}
        <label className="amount">
          Até
          <select aria-label="Quantidade máxima" value={form.amount} onChange={(event) => change({ amount: Number(event.target.value) })}>
            {AMOUNTS.map((amount) => (
              <option key={amount} value={amount}>
                {amount}
              </option>
            ))}
          </select>
          cenários
        </label>
      </fieldset>

      <AiPicker environment={environment} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button className="button" data-kind="primary" disabled={busy || missing || !ready || !form.kinds.length} title="Ctrl+Enter" onClick={() => void create(true)}>
          <Sparkles size={15} /> Gerar cenários
        </button>
        <button className="button" disabled={busy || missing} onClick={() => void create(false)}>
          Criar vazio e escrever à mão
        </button>
      </div>
      <p className="hint">A IA só lê o projeto. O conteúdo escolhido vai para o serviço dela, pela conta em que você já entrou.</p>
    </main>
  );
}

function FilePicker({ project, files, onChange }: { project: string; files: string[]; onChange: (files: string[]) => void }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<string[] | null>(null);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => attempt(window.app.searchFiles(project, query).then((list) => current && setFound(list))), 120);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [project, query]);
  const toggle = (path: string) => onChange(files.includes(path) ? files.filter((file) => file !== path) : [...files, path]);
  return (
    <div className="field">
      <label htmlFor="file-search">Arquivos do projeto</label>
      {files.length > 0 && (
        <ul className="chips" aria-label="Escolhidos">
          {files.map((path) => (
            <li key={path}>
              <code title={path}>{path}</code>
              <button className="icon-button" aria-label={`Tirar ${path}`} onClick={() => toggle(path)}>
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input id="file-search" type="search" value={query} placeholder="Buscar pelo nome" onChange={(event) => setQuery(event.target.value)} />
      <ul className="file-list" aria-label="Encontrados">
        {found?.map((path) => (
          <li key={path}>
            <label>
              <input type="checkbox" checked={files.includes(path)} onChange={() => toggle(path)} />
              <code>{path}</code>
            </label>
          </li>
        ))}
        {found?.length === 0 && <li className="muted">Nenhum arquivo com esse nome.</li>}
      </ul>
    </div>
  );
}

const CHANGE = { add: 'novo', update: 'alterado', delete: 'excluído' };

function ChangesPicker({ project, files, onChange }: { project: string; files: string[]; onChange: (files: string[]) => void }) {
  const [changes, setChanges] = useState<ChangedFile[] | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    window.app.listChanges(project).then(
      (list) => {
        setChanges(list);
        const usable = (list ?? []).filter(({ secret }) => !secret).map(({ path }) => path);
        // Everything at first. Coming back, what was chosen, if it is still there.
        const kept = files.filter((path) => usable.includes(path));
        onChange((kept.length ? kept : usable).slice(0, 100));
      },
      (reason: unknown) => setError(errorText(reason)),
    );
    // Once, when it opens.
  }, [project]);
  if (error) return <p className="error">{error}</p>;
  if (changes === undefined) return <p className="muted">Consultando o Git…</p>;
  if (changes === null) return <p className="muted">Esta pasta não é um repositório do Git. Escolha arquivos ou descreva a funcionalidade.</p>;
  if (!changes.length) return <p className="muted">Não há alterações desde o último commit.</p>;
  return (
    <ul className="file-list" aria-label="Alterações">
      {changes.map(({ path, kind, secret }) => (
        <li key={path}>
          <label>
            <input type="checkbox" disabled={secret} checked={files.includes(path)} onChange={() => onChange(files.includes(path) ? files.filter((file) => file !== path) : [...files, path])} />
            <code>{path}</code>
            <span className="muted">{secret ? 'não é enviado: pode guardar chaves' : CHANGE[kind]}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}
