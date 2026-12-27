import { attempt } from '@platform/renderer/notices';
import { useEffect } from 'react';
import { loadProjects, useReview } from '../store';

/** The review of a prototype that tells how the application of a pull request should look. */
export function ProjectPicker({ value, disabled = false, onChange }: { value: string | null; disabled?: boolean; onChange: (projectId: string | null) => void }) {
  const projects = useReview((state) => state.projects);
  useEffect(() => {
    if (!projects) attempt(loadProjects());
  }, [projects]);
  return (
    <label className="form-row">
      Revisão com o protótipo
      <select value={value ?? ''} disabled={disabled} onChange={(event) => onChange(event.target.value || null)}>
        <option value="">Nenhuma: revisar só o código</option>
        {value && !projects?.some(({ id }) => id === value) && <option value={value}>Uma revisão que não existe mais</option>}
        {projects?.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <span className="hint">{projects?.length ? 'As telas dela são comparadas com a aplicação. Antes, abra a aplicação com o código desta PR.' : 'Para revisar o visual também, crie antes uma revisão com o protótipo.'}</span>
    </label>
  );
}
