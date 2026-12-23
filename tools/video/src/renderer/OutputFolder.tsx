import { Folder } from 'lucide-react';
import { attempt } from '@platform/renderer/notices';
import { folderName } from '@platform/renderer/ui/format';
import { useVideo } from './state';

/** Where the finished videos go. `beside` says where that is when no folder was chosen. */
export function OutputFolder({ beside }: { beside: string }) {
  const folder = useVideo((state) => state.outputFolder);
  const choose = () => attempt(window.app.chooseOutputFolder().then((outputFolder) => useVideo.setState({ outputFolder })));
  const clear = () => attempt(window.app.clearOutputFolder().then(() => useVideo.setState({ outputFolder: null })));
  return (
    <div className="output-folder">
      <Folder size={16} aria-hidden />
      <span title={folder ?? undefined}>
        Salvar {folder && 'em '}
        <b>{folder ? folderName(folder) : beside}</b>
      </span>
      <button type="button" className="link" onClick={choose}>
        Trocar pasta
      </button>
      {folder && (
        <button type="button" className="link" onClick={clear}>
          Voltar ao normal
        </button>
      )}
    </div>
  );
}
