import { writeFile } from 'node:fs/promises';
import { dialog, type BrowserWindow } from 'electron';
import { z } from 'zod';
import type { AiCompareApi } from '@tool/shared/ipc';
import { titleOf } from '@tool/shared/comparison';
import { toMarkdown } from './export';
import type { Runner } from './runner';
import type { Store } from './store';
import type { SupportFiles } from './support-files';
import * as valid from './validation';

interface Services {
  window: () => BrowserWindow | null;
  store: Store;
  files: SupportFiles;
  runner: Runner;
}

/** What is wrong, in the words written for the user and not in those of the library. */
function check<T>(schema: z.ZodType<T>, value: unknown): T {
  const { success, data, error } = schema.safeParse(value);
  if (success) return data;
  throw new Error(error.issues[0]?.code === 'custom' || error.issues[0]?.code === 'too_big' ? error.issues[0].message : 'Pedido inválido.');
}

/** A name Windows accepts, from the request. */
export const fileNameOf = (prompt: string): string => {
  const name = titleOf(prompt).replace(/[^\p{L}\p{N} -]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  return `Comparação - ${name || 'sem título'}.md`;
};

export function aiCompareApi({ window, store, files, runner }: Services): AiCompareApi {
  const open = <O extends Electron.OpenDialogOptions>(options: O) => (window() ? dialog.showOpenDialog(window()!, options) : dialog.showOpenDialog(options));
  return {
    listComparisons: async () => store.list(),
    searchComparisons: async (text) => store.search(valid.searchText.parse(text)),
    async getComparison(id) {
      const comparison = runner.get(valid.id.parse(id));
      files.restore(comparison.attachments);
      return comparison;
    },
    async deleteComparison(id) {
      await files.remove(runner.remove(valid.id.parse(id)), store.filesInUse());
    },
    async startComparison(value) {
      const request = check(valid.comparison, value);
      return runner.start({ ...request, attachments: files.get(request.attachments) });
    },
    stop: async (answer) => runner.stop(valid.id.nullable().parse(answer)),
    retryAnswer: async (comparison, answer) => runner.retry(valid.id.parse(comparison), valid.id.parse(answer)),
    setKind: async (comparison, kind) => runner.setKind(valid.id.parse(comparison), valid.kind.parse(kind)),
    setVerdict: async (comparison, verdict) => runner.setVerdict(valid.id.parse(comparison), valid.verdict.parse(verdict)),
    judge: async (comparison, request) => runner.judge(valid.id.parse(comparison), check(valid.judge, request)),
    async exportComparison(id) {
      const comparison = runner.get(valid.id.parse(id));
      const options = { title: 'Exportar comparação', defaultPath: fileNameOf(comparison.prompt), filters: [{ name: 'Markdown', extensions: ['md'] }] };
      const { canceled, filePath } = await (window() ? dialog.showSaveDialog(window()!, options) : dialog.showSaveDialog(options));
      if (canceled || !filePath) return false;
      await writeFile(filePath, toMarkdown(comparison));
      return true;
    },
    getWork: async () => runner.current(),
    async getDraft() {
      const draft = store.draft();
      return draft && { ...draft, attachments: files.restore(draft.attachments) };
    },
    async saveDraft(value) {
      const draft = valid.draft.parse(value);
      // What was written is kept even when a file that went with it is gone.
      store.saveDraft({ ...draft, attachments: files.available(draft.attachments) });
    },
    reuseAttachments: async (comparison) => files.restore(store.get(valid.id.parse(comparison)).attachments),
    async pickAttachments() {
      const { filePaths } = await open({ title: 'Anexar arquivos', properties: ['openFile', 'multiSelections'] });
      const added = [];
      // One at a time, so a batch of large pictures is never all in memory.
      for (const path of filePaths) added.push(await files.addFile(path));
      return added;
    },
    attachImage: async (name, data) => files.addImage(valid.name.parse(name), Buffer.from(valid.imageData.parse(data))),
    previewAttachment: async (id) => files.preview(valid.id.parse(id)),
  };
}
