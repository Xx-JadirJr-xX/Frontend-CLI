import { create } from 'zustand';
import { tell } from '@platform/renderer/notices';
import type { JobsEvent, Queue } from '@tool/shared/jobs';
import type { AddedMedia, Media } from '@tool/shared/media';

interface State {
  tab: 'convert' | 'edit';
  queue: Queue;
  /** The graphics card. undefined while it is being tried. */
  hardware: string | null | undefined;
  /** null means next to each original. */
  outputFolder: string | null;
  /** What is waiting to be converted. */
  files: Media[];
}

/** What both halves of the tool share. */
export const useVideo = create<State>()(() => ({ tab: 'convert', queue: { paused: false, jobs: [] }, hardware: undefined, outputFolder: null, files: [] }));

export const show = (tab: State['tab']): void => useVideo.setState({ tab });

/** Tells what was wrong with the files that cannot be used, and gives the others. */
export function accept({ added, refused }: AddedMedia): Media[] {
  const [first] = refused;
  if (first) tell(refused.length === 1 ? `${first.name}: ${first.reason}` : `${refused.length} arquivos não puderam ser usados. ${first.name}: ${first.reason}`, 'error');
  return added;
}

export function addFiles(result: AddedMedia): void {
  const added = accept(result);
  useVideo.setState(({ files }) => ({ files: [...files.filter(({ id }) => !added.some((media) => media.id === id)), ...added] }));
}

export async function startState(): Promise<void> {
  window.app.onEvent<JobsEvent>((event) => {
    if (event.type === 'video:jobs') useVideo.setState({ queue: event.queue });
  });
  void window.app.hardware().then((hardware) => useVideo.setState({ hardware }), () => useVideo.setState({ hardware: null }));
  const [queue, outputFolder] = await Promise.all([window.app.queue(), window.app.outputFolder()]);
  useVideo.setState({ queue, outputFolder });
}
