import { Download, RefreshCw, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { compareVersions } from '@platform/shared/package';
import { TOOLS } from '@platform/shared/tools';
import type { ToolState } from '@tool/shared/ipc';
import { ToolIcon } from './ToolIcon';
import { useTools } from './useTools';

const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1_000_000))} MB`;

export function ToolList() {
  const { tools, problem } = useTools();
  const [asking, setAsking] = useState(false);
  const mine = tools.filter(({ installed }) => installed);
  const others = tools.filter(({ installed, available }) => !installed && available);
  const coming = tools.filter(({ installed, available }) => !installed && !available);
  const refresh = () => {
    setAsking(true);
    attempt(window.app.refreshCatalog().finally(() => setAsking(false)));
  };
  return (
    <main className="page catalog">
      <header className="page-head">
        <h1>Ferramentas</h1>
        <button className="button" disabled={asking} onClick={refresh}>
          <RefreshCw size={14} className={asking ? 'spin' : undefined} aria-hidden /> Procurar atualizações
        </button>
      </header>
      {problem && (
        <p className="catalog-problem" role="status">
          {problem}
        </p>
      )}
      <Group title="Instaladas" tools={mine} />
      <Group title="Para baixar" tools={others} />
      <Group title="Em desenvolvimento" tools={coming} />
    </main>
  );
}

function Group({ title, tools }: { title: string; tools: ToolState[] }) {
  if (!tools.length) return null;
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <ul>
        {tools.map((tool) => (
          <Tool key={tool.id} tool={tool} />
        ))}
      </ul>
    </section>
  );
}

function Tool({ tool }: { tool: ToolState }) {
  const { id, installed, available, progress, running } = tool;
  const { name, summary } = TOOLS[id];
  const [removing, setRemoving] = useState(false);
  const open = running !== undefined;
  const newer = installed && installed !== 'local' && available && compareVersions(available.version, installed) > 0;
  const install = () => attempt(window.app.installTool(id));
  return (
    <li>
      <ToolIcon id={id} />
      <div className="catalog-tool">
        <h3>{name}</h3>
        <p>{summary}</p>
        {open && (
          <p className="catalog-activity" data-tone={running?.tone}>
            {running?.text ?? 'Aberta'}
          </p>
        )}
      </div>
      <div className="catalog-actions">
        {progress !== null ? (
          <>
            <progress value={progress} max={1} aria-label={`Baixando ${name}`} />
            <span className="catalog-detail">{progress < 1 ? `${Math.floor(progress * 100)}%` : 'Instalando'}</span>
            <button className="icon-button" aria-label={`Cancelar o download de ${name}`} disabled={progress === 1} onClick={() => attempt(window.app.cancelInstall(id))}>
              <X size={15} />
            </button>
          </>
        ) : !installed ? (
          available && (
            <button className="button" aria-label={`Baixar ${name}`} onClick={install}>
              <Download size={14} aria-hidden /> Baixar <span className="catalog-detail">{megabytes(available.size)}</span>
            </button>
          )
        ) : (
          <>
            <span className="catalog-detail">{installed === 'local' ? 'Do código-fonte' : installed}</span>
            {installed !== 'local' && !open && (
              <button className="icon-button" aria-label={`Desinstalar ${name}`} title="Desinstalar" onClick={() => setRemoving(true)}>
                <Trash2 size={15} />
              </button>
            )}
            {newer && (
              <button className="button" aria-label={`Atualizar ${name} para ${available.version}`} title={open ? 'A nova versão vale quando você fechar e abrir a ferramenta.' : undefined} onClick={install}>
                Atualizar para {available.version}
              </button>
            )}
            <button className="button" data-kind="primary" aria-label={`Abrir ${name}`} onClick={() => attempt(window.app.openTool(id))}>
              {open ? 'Mostrar' : 'Abrir'}
            </button>
          </>
        )}
      </div>
      {removing && (
        <ConfirmDialog title={`Desinstalar ${name}?`} action="Desinstalar" onConfirm={() => attempt(window.app.uninstallTool(id))} onClose={() => setRemoving(false)}>
          <p>O que você fez nela continua neste computador, para quando baixar de novo.</p>
        </ConfirmDialog>
      )}
    </li>
  );
}
