import { attempt } from '@platform/renderer/notices';
import { useApp } from '../store';

/** Adds what was pasted or dropped to the message being written, which cannot be sent until all of it is ready. */
export async function attach(key: string, files: Iterable<File>): Promise<void> {
  const { addAttachments, setAttaching } = useApp.getState();
  setAttaching(key, 1);
  try {
    // One at a time, so a batch of large pictures is never all in memory.
    for (const file of files) {
      const add = async () => {
        const known = await window.app.attachFile(file);
        const added = known ?? (await window.app.attachImage(file.name || 'imagem.png', new Uint8Array(await file.arrayBuffer())));
        addAttachments(key, [added]);
      };
      const adding = add();
      attempt(adding);
      await adding.catch(() => {});
    }
  } finally {
    setAttaching(key, -1);
  }
}
