import { attempt } from '@platform/renderer/notices';
import { isWindows } from '@platform/renderer/system';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { formatAgo } from '@platform/renderer/ui/format';
import { Menu } from '@platform/renderer/ui/Menu';
import { Plus, ScanEye } from 'lucide-react';
import { useState } from 'react';
import type { ProjectSummary } from '@tool/shared/ipc';
import { loadProjects, openProject, startCreating, useReview } from '../store';

export function HomeScreen() {
  const projects = useReview((state) => state.projects);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Designer Review</h1>
          <p className="muted">Compara a aplicação de verdade com o protótipo e aponta o que ficou diferente.</p>
        </div>
        <button className="button" data-kind="primary" onClick={startCreating}>
          <Plus size={16} aria-hidden /> Nova revisão
        </button>
      </header>
      {projects?.length === 0 && (
        <div className="blank">
          <ScanEye size={32} aria-hidden />
          <h2>Comece pelo protótipo</h2>
          <p>Você precisa de duas coisas: o protótipo, como o ZIP que o Claude Design exporta, e o endereço da aplicação, que pode ser o servidor local do seu projeto{isWindows && ', ou a janela de um programa'}.</p>
        </div>
      )}
      {!!projects?.length && (
        <ul className="review-list">
          {projects.map((project) => (
            <li key={project.id}>
              <button onClick={() => attempt(openProject(project.id))}>
                <strong>{project.name}</strong>
                <span className="muted">
                  {project.screens === 1 ? '1 tela' : `${project.screens} telas`}, {formatAgo(project.updatedAt)}
                </span>
              </button>
              <Menu label={`Mais ações para ${project.name}`} items={[{ label: 'Excluir', run: () => setDeleting(project) }]} />
            </li>
          ))}
        </ul>
      )}
      {deleting && (
        <ConfirmDialog
          title={`Excluir “${deleting.name}”?`}
          action="Excluir"
          onClose={() => setDeleting(null)}
          onConfirm={() => attempt(window.app.deleteProject(deleting.id).then(loadProjects))}
        >
          <p>A cópia do protótipo, os passos e os resultados vão para a Lixeira. O protótipo original não muda. A sessão da aplicação é apagada de vez.</p>
        </ConfirmDialog>
      )}
    </main>
  );
}
