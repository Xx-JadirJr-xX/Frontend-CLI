import type { Project } from '@tool/shared/suite';
import { attempt } from '@platform/renderer/notices';
import { folderName, formatAgo } from '@platform/renderer/ui/format';
import { progressOf } from './Sidebar';
import { openSuite, show } from './state';

/** What has been covered so far, and by which group of scenarios. */
export function ProjectScreen({ project }: { project: Project }) {
  const { suites, coverage, framework, path } = project;
  return (
    <main className="project">
      <h1>{folderName(path)}</h1>
      <p className="muted">
        {path} · {framework ? `Testes com ${framework.name}` : 'Ainda não se sabe como o projeto é testado'}
      </p>
      {!suites.length ? (
        <p>
          Nenhum cenário ainda.{' '}
          <button className="link" onClick={() => show('new')}>
            Criar os primeiros
          </button>
        </p>
      ) : (
        <>
          <h2>Arquivos com cenários</h2>
          {coverage.length ? (
            <table>
              <thead>
                <tr>
                  <th>Arquivo</th>
                  <th>Cenários</th>
                  <th>Com teste</th>
                  <th>Passaram</th>
                  <th>Falharam</th>
                </tr>
              </thead>
              <tbody>
                {coverage.map((item) => (
                  <tr key={item.file}>
                    <td className="mono">{item.file}</td>
                    <td>{item.scenarios}</td>
                    <td>{item.automated}</td>
                    <td data-outcome={item.passed ? 'passed' : undefined}>{item.passed}</td>
                    <td data-outcome={item.failed ? 'failed' : undefined}>{item.failed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">Os cenários deste projeto não apontam para nenhum arquivo.</p>
          )}
          <p className="hint">Pelos arquivos que os cenários citam, sem contar os recusados. Não é a cobertura de linhas.</p>
          <h2>Conjuntos</h2>
          <ul className="recent">
            {suites.map((suite) => (
              <li key={suite.id}>
                <button onClick={() => attempt(openSuite(suite.id))}>
                  <strong>{suite.title}</strong>
                  <small>
                    {progressOf(suite)} · {formatAgo(suite.createdAt)}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
