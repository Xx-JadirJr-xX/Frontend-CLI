import { LoaderCircle, Plus, ShieldCheck } from 'lucide-react';
import { attempt } from '@platform/renderer/notices';
import type { Project, SuiteSummary } from '@tool/shared/suite';
import { openSuite, show, useTool } from './state';

/** What says the most about where a suite is. */
export function progressOf({ scenarios, accepted, automated, failed }: SuiteSummary): string {
  if (!scenarios) return 'Sem cenários';
  const parts = [`${scenarios} ${scenarios === 1 ? 'cenário' : 'cenários'}`];
  if (failed) parts.push(`${failed} com falha`);
  else if (automated) parts.push(`${automated} com teste`);
  else if (accepted) parts.push(`${accepted} ${accepted === 1 ? 'aceito' : 'aceitos'}`);
  return parts.join(', ');
}

export function Sidebar({ project }: { project: Project }) {
  const { view, suite, jobs } = useTool();
  return (
    <nav className="suites" aria-label="Conjuntos de cenários">
      <button className="button" data-kind="primary" onClick={() => show('new')}>
        <Plus size={15} /> Novos cenários
      </button>
      <button className="suite-link" aria-current={view === 'project' ? 'page' : undefined} onClick={() => show('project')}>
        <strong>
          <ShieldCheck size={14} aria-hidden /> Visão do projeto
        </strong>
      </button>
      {project.suites.length > 0 && <h2>Histórico</h2>}
      <ul>
        {project.suites.map((item) => (
          <li key={item.id}>
            <button className="suite-link" aria-current={view === 'suite' && suite?.id === item.id ? 'page' : undefined} onClick={() => attempt(openSuite(item.id))}>
              <strong>{item.title}</strong>
              <small data-tone={item.failed ? 'danger' : undefined}>
                {jobs[item.id] && <LoaderCircle size={12} className="spin" aria-label="Em andamento" />} {progressOf(item)}
              </small>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
