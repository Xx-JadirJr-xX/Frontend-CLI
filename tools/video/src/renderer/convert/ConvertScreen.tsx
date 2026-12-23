import { Film, Music, Plus, Scissors, X } from 'lucide-react';
import { attempt } from '@platform/renderer/notices';
import { obstacle } from '@tool/shared/convert';
import { DropArea } from '../DropArea';
import { newProject } from '../editor/store';
import { describeMedia } from '../format';
import { OutputFolder } from '../OutputFolder';
import { JobList } from '../queue/JobList';
import { addFiles, show, useVideo } from '../state';
import { useChoice } from './choices';
import { ConvertOptions } from './ConvertOptions';

export const pickFiles = (): void => attempt(window.app.pickMedia('video').then(addFiles));
const setFiles = (files: ReturnType<typeof useVideo.getState>['files']) => useVideo.setState({ files });

export function ConvertScreen() {
  const files = useVideo((state) => state.files);
  const hasJobs = useVideo((state) => state.queue.jobs.length > 0);
  const choice = useChoice();
  const ready = files.filter((file) => !obstacle(file, choice.settings));
  const start = () =>
    attempt(
      window.app.convert(ready.map(({ id }) => id), choice.settings).then(() => setFiles(files.filter((file) => !ready.includes(file)))),
    );
  return (
    <main className="convert">
      <DropArea className="convert-files" onAdd={addFiles}>
        <header>
          <h1>Converter</h1>
          {files.length > 0 && (
            <>
              <button className="button" onClick={pickFiles}>
                <Plus size={15} aria-hidden /> Adicionar
              </button>
              <button className="button" onClick={() => setFiles([])}>
                Tirar todos
              </button>
            </>
          )}
        </header>
        {files.length === 0 ? (
          <div className="drop-hint" data-small={hasJobs || undefined}>
            <Film size={32} aria-hidden />
            <p>Arraste vídeos para cá</p>
            <button className="button" data-kind="primary" onClick={pickFiles}>
              Escolher vídeos
            </button>
            <small className="muted">As originais nunca são alteradas. Nada sai deste computador.</small>
          </div>
        ) : (
          <ul className="file-list" aria-label="Para converter">
            {files.map((file) => {
              const problem = obstacle(file, choice.settings);
              return (
                <li key={file.id}>
                  {file.video ? <Film size={18} aria-hidden /> : <Music size={18} aria-hidden />}
                  <div>
                    <b title={file.folder}>{file.name}</b>
                    <p className="muted">{describeMedia(file)}</p>
                    {problem && <p className="error">{problem}</p>}
                  </div>
                  {file.video && (
                    <button
                      className="icon-button"
                      aria-label={`Editar ${file.name}`}
                      title="Abrir no editor"
                      onClick={() => {
                        newProject([file]);
                        show('edit');
                      }}
                    >
                      <Scissors size={16} />
                    </button>
                  )}
                  <button className="icon-button" aria-label={`Tirar ${file.name}`} title="Tirar da lista" onClick={() => setFiles(files.filter(({ id }) => id !== file.id))}>
                    <X size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <JobList />
      </DropArea>
      <aside className="convert-options" aria-label="Como converter">
        <div className="convert-scroll">
          <ConvertOptions {...choice} />
        </div>
        <OutputFolder beside="na pasta do original" />
        <button className="button" data-kind="primary" data-convert disabled={!ready.length} onClick={start}>
          {ready.length > 1 ? `Converter ${ready.length} arquivos` : 'Converter'}
        </button>
      </aside>
    </main>
  );
}
