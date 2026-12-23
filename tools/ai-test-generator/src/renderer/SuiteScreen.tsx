import { LoaderCircle, Square, TriangleAlert, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { EnvironmentState } from '@platform/renderer/agents/useEnvironment';
import { attempt } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { formatAgo } from '@platform/renderer/ui/format';
import { Menu } from '@platform/renderer/ui/Menu';
import type { Job, JobReport, Project, Suite, Target } from '@tool/shared/suite';
import { ExportDialog, useExport } from './ExportDialog';
import { Runs } from './Runs';
import { Scenarios } from './Scenarios';
import { change, dismissReport, reloadProject, show, showTab, useTool, type Tab } from './state';
import { Tests } from './Tests';

function aboutTarget(target: Target): string {
  if (target.kind === 'description') return target.source ? `Descrição, com ${target.source}` : 'Descrição';
  return `${target.kind === 'changes' ? 'Alterações do Git em' : 'Arquivos:'} ${target.files.join(', ')}`;
}

export function SuiteScreen({ suite, project, environment }: { suite: Suite; project: Project; environment: EnvironmentState }) {
  const tab = useTool((state) => state.tab);
  const job = useTool((state) => state.jobs[suite.id]);
  const report = useTool((state) => state.reports[suite.id]);
  const exporting = useExport((state) => state.open);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const rename = () => {
    if (renaming !== null && renaming.trim() && renaming !== suite.title) change(window.app.renameSuite(suite.id, renaming));
    setRenaming(null);
  };
  const remove = async () => {
    await window.app.deleteSuite(suite.id);
    show('project');
    useTool.setState({ suite: null });
    await reloadProject();
  };
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'scenarios', label: 'Cenários', count: suite.scenarios.length },
    { id: 'tests', label: 'Testes', count: suite.scenarios.filter(({ tests }) => tests.length).length },
    { id: 'runs', label: 'Execuções', count: suite.runs.length },
  ];

  return (
    <main className="suite">
      <header className="suite-head">
        <div>
          {renaming === null ? (
            <h1>{suite.title}</h1>
          ) : (
            <input
              className="rename"
              aria-label="Nome do conjunto"
              autoFocus
              value={renaming}
              maxLength={200}
              onChange={(event) => setRenaming(event.target.value)}
              onBlur={rename}
              onKeyDown={(event) => {
                if (event.key === 'Enter') rename();
                if (event.key === 'Escape') setRenaming(null);
              }}
            />
          )}
          <p className="muted" title={aboutTarget(suite.target)}>
            {aboutTarget(suite.target)} · {formatAgo(suite.createdAt)}
          </p>
        </div>
        <Menu
          label="Ações do conjunto"
          items={[
            { label: 'Exportar…', run: () => useExport.setState({ open: true }) },
            { label: 'Renomear', run: () => setRenaming(suite.title) },
            { label: 'Excluir…', run: () => setDeleting(true) },
          ]}
        />
      </header>
      {job && <JobBar job={job} />}
      {!job && report && <Report report={report} onClose={() => dismissReport(suite.id)} />}
      <div className="tabs" role="tablist">
        {tabs.map(({ id, label, count }) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => showTab(id)}>
            {label} {count > 0 && <small>{count}</small>}
          </button>
        ))}
        {suite.proposal && tab !== 'tests' && (
          <button className="link" onClick={() => showTab('tests')}>
            Há testes esperando a sua conferência
          </button>
        )}
      </div>
      {tab === 'scenarios' && <Scenarios suite={suite} busy={job !== undefined} environment={environment} />}
      {tab === 'tests' && <Tests suite={suite} project={project} busy={job !== undefined} environment={environment} />}
      {tab === 'runs' && <Runs suite={suite} project={project} job={job} />}
      {exporting && <ExportDialog suite={suite} />}
      {deleting && (
        <ConfirmDialog title={`Excluir "${suite.title}"?`} action="Excluir" onConfirm={() => attempt(remove())} onClose={() => setDeleting(false)}>
          <p>Os cenários e as execuções deste conjunto serão apagados. Os testes já gravados no projeto continuam lá.</p>
        </ConfirmDialog>
      )}
    </main>
  );
}

function JobBar({ job }: { job: Job }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - job.startedAt) / 1000));
  return (
    <div className="job" data-testid="job">
      <LoaderCircle size={15} className="spin" aria-hidden />
      <span role="status">{job.text}</span>
      <span className="muted">{seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : `${seconds} s`}</span>
      <button className="button" onClick={() => attempt(window.app.stopJob(job.suite))}>
        <Square size={13} /> Parar
      </button>
    </div>
  );
}

function Report({ report, onClose }: { report: JobReport; onClose: () => void }) {
  return (
    <div className="report" data-tone={report.tone} role={report.tone === 'error' ? 'alert' : 'status'} data-testid="report">
      <div>
        <p>
          {report.tone === 'error' && <TriangleAlert size={14} aria-hidden />} {report.text}
        </p>
        {report.answer && (
          <details>
            <summary>Ver o que a IA respondeu</summary>
            <pre>{report.answer}</pre>
          </details>
        )}
      </div>
      <button className="icon-button" aria-label="Fechar mensagem" onClick={onClose}>
        <X size={14} />
      </button>
    </div>
  );
}
