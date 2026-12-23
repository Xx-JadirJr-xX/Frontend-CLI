import { FolderOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { attempt } from '@platform/renderer/notices';
import { folderName } from '@platform/renderer/ui/format';
import { openProject, pickProject } from './state';

export function Welcome() {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => attempt(window.app.recentFolders().then(setRecent)), []);
  return (
    <main className="start">
      <h1>O que você quer testar?</h1>
      <p className="muted">Escolha um projeto. A IA lê o código e propõe cenários de teste. Você revisa, exporta ou transforma em testes automatizados. Nada é gravado sem você ver.</p>
      <button className="button" data-kind="primary" onClick={() => attempt(pickProject())}>
        <FolderOpen size={15} /> Escolher a pasta do projeto
      </button>
      {recent.length > 0 && (
        <section>
          <h2>Recentes</h2>
          <ul className="recent">
            {recent.slice(0, 8).map((path) => (
              <li key={path}>
                <button onClick={() => attempt(openProject(path))}>
                  <strong>{folderName(path)}</strong>
                  <small>{path}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
