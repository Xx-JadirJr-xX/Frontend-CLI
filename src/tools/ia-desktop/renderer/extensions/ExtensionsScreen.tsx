import { attempt } from '@platform/renderer/notices';
import { Plug, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { McpScope, McpServer } from '@tools/ia-desktop/shared/extensions';
import { PROVIDER_IDS, PROVIDERS, type EnvStatus, type ProviderId } from '@platform/shared/provider';
import { useApp } from '../store';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { errorText, folderName } from '@platform/renderer/ui/format';
import { loadInstructions, saveInstructions, settleInstructions, useInstructions, write } from './instructions';
import { isDirty, type OpenInstructions } from './merge';

/** What the user adds to the agents: tools from other programs and instructions of their own. */
export function ExtensionsScreen({ statuses }: { statuses: Partial<Record<ProviderId, EnvStatus>> }) {
  const projects = useApp((state) => state.projects);
  const [cwd, setCwd] = useState<string | null>(null);
  const installed = PROVIDER_IDS.filter((id) => statuses[id]?.installed);
  return (
    <main className="settings-screen">
      <h1>Extensões</h1>
      <div className="settings-row">
        <span>
          Projeto
          <small>As configurações pessoais aparecem sempre. Escolha um projeto para ver também as dele.</small>
        </span>
        <select aria-label="Projeto" value={cwd ?? ''} onChange={(event) => setCwd(event.target.value || null)}>
          <option value="">Só as minhas</option>
          {projects.map(({ path }) => (
            <option key={path} value={path}>
              {folderName(path)}
            </option>
          ))}
        </select>
      </div>
      <section>
        <h2>Servidores MCP</h2>
        <p className="hint">Dão às IAs acesso a outros programas e serviços. Cada um roda com as suas permissões, então adicione só os que você conhece. Valem para novas conversas.</p>
        {installed.map((id) => (
          <Servers key={`${id}-${cwd}`} provider={id} cwd={cwd} />
        ))}
      </section>
      <section>
        <h2>Instruções</h2>
        <p className="hint">O que cada IA lê no começo de toda conversa: como você prefere que ela trabalhe, padrões do projeto, comandos úteis.</p>
        <InstructionList key={cwd} cwd={cwd} />
      </section>
      {cwd && <p className="hint">Conversas em uma cópia do projeto só recebem o que já está em um commit. Depois de mudar algo do projeto aqui, faça o commit.</p>}
    </main>
  );
}

const SCOPES: Record<McpScope, string> = { user: 'todos os meus projetos', project: 'projeto, para todos que o usam', local: 'projeto, só para mim' };
const STATE: Record<McpServer['state'], string> = { ok: 'ok', failed: 'warn', 'needs-login': 'warn', disabled: '', unknown: '' };

function Servers({ provider, cwd }: { provider: ProviderId; cwd: string | null }) {
  const [servers, setServers] = useState<McpServer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<{ name: string; scopes: McpScope[]; scope: McpScope | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const { name } = PROVIDERS[provider];

  const load = useCallback(async () => {
    try {
      setServers(await window.app.listMcpServers(provider, cwd));
    } catch (reason) {
      setServers([]);
      setError(errorText(reason));
    }
  }, [provider, cwd]);
  useEffect(() => void load(), [load]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
      return true;
    } catch (reason) {
      setError(errorText(reason));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="extension-group">
      <header>
        <h3 data-provider={provider}>{name}</h3>
        <button className="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          Adicionar servidor
        </button>
      </header>
      {adding && (
        <ServerForm
          provider={provider}
          canShare={provider === 'claude' && cwd !== null}
          busy={busy}
          onAdd={async (server) => {
            if (await run(() => window.app.addMcpServer(provider, cwd, server))) setAdding(false);
          }}
        />
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {servers === null && <p className="muted">Consultando o CLI…</p>}
      {servers?.length === 0 && !error && <p className="muted">Nenhum servidor.</p>}
      <ul>
        {servers?.map((server) => (
          <li key={server.name}>
            <Plug size={15} aria-hidden />
            <span>
              {server.name} <span className="state" data-tone={STATE[server.state]}>{server.detail}</span>
              <code title={server.target}>{server.target}</code>
            </span>
            <button className="icon-button" aria-label={`Remover ${server.name}`} disabled={busy} onClick={() => setRemoving({ name: server.name, scopes: [], scope: null })}>
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>
      {removing && (
        <ConfirmDialog
          key={removing.scopes.length}
          title={`Remover ${removing.name} do ${name}?`}
          action="Remover"
          onConfirm={() =>
            void run(async () => {
              const scopes = await window.app.removeMcpServer(provider, cwd, removing.name, removing.scope);
              if (scopes.length) setRemoving({ name: removing.name, scopes, scope: scopes[0]! });
            })
          }
          onClose={() => setRemoving(null)}
        >
          {removing.scopes.length > 0 ? (
            <label>
              Ele está em mais de um lugar. Remover de{' '}
              <select value={removing.scope!} onChange={(event) => setRemoving({ ...removing, scope: event.target.value as McpScope })}>
                {removing.scopes.map((scope) => (
                  <option key={scope} value={scope}>
                    {SCOPES[scope]}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p>Ele sai da configuração do CLI, inclusive no terminal.{provider === 'claude' && cwd && ' Se for do projeto, sai também para quem o compartilha.'}</p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}

function ServerForm({ provider, canShare, busy, onAdd }: {
  provider: ProviderId;
  canShare: boolean;
  busy: boolean;
  onAdd: (server: { name: string; target: string; scope: 'user' | 'project' }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [shared, setShared] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void onAdd({ name: name.trim(), target: target.trim(), scope: shared ? 'project' : 'user' });
  };
  return (
    <form className="extension-form" onSubmit={submit}>
      <input autoFocus className="field" aria-label="Nome do servidor" placeholder="Nome, como github" value={name} onChange={(event) => setName(event.target.value)} />
      <input className="field" aria-label="Comando ou endereço" placeholder="Comando ou endereço, como npx -y pacote ou https://…" spellCheck={false} value={target} onChange={(event) => setTarget(event.target.value)} />
      {canShare && (
        <label className="check">
          <input type="checkbox" checked={shared} onChange={(event) => setShared(event.target.checked)} /> Compartilhar com quem usa o projeto
        </label>
      )}
      <p className="hint">Se o servidor precisar de uma chave, adicione-o pelo terminal com {PROVIDERS[provider].id} mcp add, para ela não ficar à vista aqui.</p>
      <button className="button" data-kind="primary" disabled={busy || !name.trim() || !target.trim()}>
        {busy ? 'Adicionando…' : 'Adicionar'}
      </button>
    </form>
  );
}

function InstructionList({ cwd }: { cwd: string | null }) {
  const [paths, setPaths] = useState<string[]>([]);
  const files = useInstructions((state) => state.files);
  useEffect(() => {
    let current = true;
    const load = () => attempt(loadInstructions(cwd).then((list) => current && setPaths(list)));
    load();
    // Agents and other programs write these files too.
    window.addEventListener('focus', load);
    return () => {
      current = false;
      window.removeEventListener('focus', load);
    };
  }, [cwd]);
  return paths.flatMap((path) => (files[path] ? [<InstructionFile key={path} file={files[path]} />] : []));
}

function InstructionFile({ file }: { file: OpenInstructions }) {
  const { provider, scope, path, text, draft, disk, readOnly, problem } = file;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changed = isDirty(file);
  // Work under way is in sight when the user comes back. From then on, only they open and close it.
  const [open, setOpen] = useState(changed);
  const label = `${path.split(/[\\/]/).at(-1)} ${scope === 'user' ? 'pessoal' : 'do projeto'}`;
  const run = async (action: Promise<void>) => {
    setSaving(true);
    setError(null);
    try {
      await action;
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  };
  return (
    <details className="extension-group" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <h3 data-provider={provider}>{PROVIDERS[provider].name}</h3>
        <span>{scope === 'user' ? 'Em todos os projetos' : 'Só neste projeto'}</span>
        <span className="muted">{problem ? 'não pôde ser aberto' : text === null ? 'ainda não existe' : text.split('\n').length === 1 ? '1 linha' : `${text.split('\n').length} linhas`}</span>
        {changed && <span className="unsaved" role="img" aria-label="Não salvo" />}
      </summary>
      <code className="muted">{path}</code>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {readOnly && !problem && <p className="hint">Só leitura: o arquivo está em outra codificação, e salvar aqui estragaria os acentos.</p>}
      {disk && (
        <div className="git-notice" data-tone="warn" role="alert">
          <span>Este arquivo mudou no disco enquanto você o editava.</span>
          <button className="button" disabled={saving} onClick={() => void run(settleInstructions(path, 'disk'))}>
            Usar a versão do disco
          </button>
          <button className="button" disabled={saving} onClick={() => void run(settleInstructions(path, 'mine'))}>
            Salvar a minha por cima
          </button>
        </div>
      )}
      {/* What was written before the problem came up stays in sight. */}
      {(!problem || changed) && (
        <textarea className="field mono" aria-label={label} rows={12} spellCheck={false} readOnly={readOnly} value={draft} onChange={(event) => write(path, event.target.value)} />
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {(!problem || changed) && (
        <button className="button" data-kind="primary" disabled={!changed || saving || readOnly || disk !== null || problem !== null} onClick={() => void run(saveInstructions(path))}>
          {text === null ? 'Criar arquivo' : 'Salvar'}
        </button>
      )}
    </details>
  );
}
