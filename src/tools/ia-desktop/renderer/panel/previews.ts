import { create } from 'zustand';
import { findLocalUrls } from '@tools/ia-desktop/shared/preview';

interface Previews {
  /** Address showing in each project. */
  urls: Record<string, string>;
  /** Addresses seen in the terminal and in the agents' commands. */
  suggested: Record<string, string[]>;
}

export const usePreviews = create<Previews>()(() => ({ urls: {}, suggested: {} }));

const MAX_SUGGESTED = 5;
const MAX_LINE = 4000;

export const previewKey = (cwd: string) => cwd.toLowerCase();

export function setPreviewUrl(cwd: string, url: string): void {
  usePreviews.setState(({ urls }) => ({ urls: { ...urls, [previewKey(cwd)]: url } }));
}

/** Follows a stream that breaks anywhere, looking only at whole lines. */
export function lineWatcher(onLines: (lines: string) => void): (chunk: string) => void {
  let rest = '';
  return (chunk) => {
    const text = rest + chunk;
    const end = text.lastIndexOf('\n') + 1;
    rest = text.slice(end).slice(-MAX_LINE);
    if (end) onLines(text.slice(0, end));
  };
}

/** Looks for a development server that has just said where it is. */
export function watchOutput(cwd: string, output: string): void {
  const found = findLocalUrls(output);
  const key = previewKey(cwd);
  const known = usePreviews.getState().suggested[key] ?? [];
  if (found.every((url) => known.includes(url))) return;
  usePreviews.setState(({ suggested }) => ({ suggested: { ...suggested, [key]: [...new Set([...found, ...known])].slice(0, MAX_SUGGESTED) } }));
}
