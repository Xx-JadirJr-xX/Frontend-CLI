import { attempt } from '@platform/renderer/notices';
import { isWindows } from '@platform/renderer/system';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { formatAgo } from '@platform/renderer/ui/format';
import { Menu } from '@platform/renderer/ui/Menu';
import { GitPullRequest, Plus, ScanEye } from 'lucide-react';
import { useState } from 'react';
import type { ProjectSummary, PullSummary } from '@tool/shared/ipc';
import { nameOfSource, PULL_VERDICTS } from '@platform/shared/pull';
import { loadProjects, openProject, openPull, startCreating, useReview } from '../store';

export function HomeScreen() {
  const projects = useReview((state) => state.projects);
  const pulls = useReview((state) => state.pulls);
  const [deletingPull, setDeletingPull] = useState<PullSummary | null>(null);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Designer Review</h1>
          <p className="muted">Compara a aplicação de verdade com o protótipo e aponta o que ficou diferente. Em um pull request, revisa também o código.</p>
        </div>
        <div className="form-actions">
          <button className="button" onClick={() => startCreating('pull')}>
            <GitPullRequest size={16} aria-hidden /> Revisar uma PR
          </button>
          <button className="button" data-kind="primary" onClick={() => startCreating()}>
            <Plus size={16} aria-hidden /> Nova revisão
          </button>
        </div>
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
      {!!pulls?.length && (
        <section className="home-pulls">
          <h2>Pull requests</h2>
          <ul className="review-list">
            {pulls.map((pull) => (
              <li key={pull.id}>
                <button onClick={() => attempt(openPull(pull.id))}>
                  <strong>{pull.title || nameOfSource(pull.source)}</strong>
                  <span className="muted">
                    {pull.running ? 'Em andamento' : pull.verdict ? PULL_VERDICTS[pull.verdict] : 'Ainda não revisada'}, {formatAgo(pull.updatedAt)}
                  </span>
                </button>
                <Menu label={`Mais ações para ${nameOfSource(pull.source)}`} items={[{ label: 'Excluir', run: () => setDeletingPull(pull) }]} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {deletingPull && (
        <ConfirmDialog title="Excluir a revisão desta PR?" action="Excluir" onClose={() => setDeletingPull(null)} onConfirm={() => attempt(window.app.deletePull(deletingPull.id).then(loadProjects))}>
          <p>O resultado vai para a Lixeira. O pull request e a revisão com o protótipo não mudam.</p>
        </ConfirmDialog>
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
