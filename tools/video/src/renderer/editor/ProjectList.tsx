import { Film, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { formatAgo } from '@platform/renderer/ui/format';
import type { ProjectSummary } from '@tool/shared/project';
import { DropArea } from '../DropArea';
import { formatLength } from '../format';
import { accept } from '../state';
import { newProject, openProject } from './store';

/** Where the editor starts: another project, or one from before. */
export function ProjectList() {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [leaving, setLeaving] = useState<ProjectSummary | null>(null);
  const load = () => attempt(window.app.listProjects().then(setProjects));
  useEffect(load, []);
  const start = () =>
    attempt(
      window.app.pickMedia('video').then((result) => {
        const files = accept(result);
        if (files.length) newProject(files);
      }),
    );
  return (
    <DropArea
      className="projects"
      onAdd={(result) => {
        const files = accept(result);
        if (files.length) newProject(files);
      }}
    >
      <main>
        <h1>Editar</h1>
        <div className="drop-hint" data-small={projects?.length ? true : undefined}>
          <Film size={32} aria-hidden />
          <p>Arraste vídeos para começar um projeto</p>
          <button className="button" data-kind="primary" onClick={start}>
            <Plus size={15} aria-hidden /> Escolher vídeos
          </button>
          <small className="muted">O projeto se salva sozinho e guarda só os cortes. Os vídeos ficam onde estão.</small>
        </div>
        {projects && projects.length > 0 && (
          <section aria-labelledby="projects-title">
            <h2 id="projects-title">Projetos</h2>
            <ul className="project-list">
              {projects.map((project) => (
                <li key={project.id}>
                  <button onClick={() => attempt(openProject(project.id))}>
                    <b>{project.name}</b>
                    <span className="muted">
                      {project.clips === 1 ? '1 trecho' : `${project.clips} trechos`}, {formatLength(project.duration)} · {formatAgo(project.updated)}
                    </span>
                  </button>
                  <button className="icon-button" aria-label={`Apagar o projeto ${project.name}`} title="Apagar" onClick={() => setLeaving(project)}>
                    <Trash2 size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      {leaving && (
        <ConfirmDialog title={`Apagar o projeto "${leaving.name}"?`} action="Apagar" onConfirm={() => attempt(window.app.deleteProject(leaving.id).then(load))} onClose={() => setLeaving(null)}>
          <p>Ele vai para a Lixeira do Windows. Os vídeos que ele usa não são tocados.</p>
        </ConfirmDialog>
      )}
    </DropArea>
  );
}
