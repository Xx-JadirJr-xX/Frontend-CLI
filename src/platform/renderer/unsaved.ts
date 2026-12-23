const counts = new Map<string, number>();

/** Tells the main process how many files have changes, so closing the app asks first. `where` is who is counting. */
export function reportUnsaved(where: string, count: number): void {
  if ((counts.get(where) ?? 0) === count) return;
  counts.set(where, count);
  void window.app.setUnsavedFiles([...counts.values()].reduce((sum, value) => sum + value, 0));
}
