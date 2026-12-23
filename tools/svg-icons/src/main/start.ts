import { mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { dialog, shell, type FileFilter } from 'electron';
import type { AppHost, RunningApp } from '@platform/main/app/run';
import { Attachments, MAX_INPUT } from '@platform/main/attachments';
import { shrinkImage } from '@platform/main/shrink-image';
import { SVG_ICONS_CHANNELS, type SvgIconsApi, type SvgIconsEvent } from '@tool/shared/ipc';
import { readSvg } from '@tool/shared/svg/read';
import { cleanSvg } from './clean';
import { Creator } from './create';
import { withDrawing } from './draw/window';
import { fileName, pngOf, reactFileName, reactOf, svgOf, writeIcons } from './export';
import { importSvg } from './import';
import { checkSteps, Library } from './library';
import * as valid from './validation';

/** Builds the services behind the tool. Everything the page sends has to be validated here. */
export function startSvgIcons({ data, window, providers, broadcast, register }: AppHost): RunningApp {
  const library = new Library(join(data, 'library.db'));
  const references = new Attachments(join(data, 'references'), shrinkImage);
  void references.removeOld();
  const cwd = join(data, 'empty');
  mkdirSync(cwd, { recursive: true });
  const creator = new Creator({ providers, library, cwd, onVariation: (job, drawing) => broadcast<SvgIconsEvent>({ type: 'variation', job, drawing }) });
  let exported: string | null = null;

  /** Windows asks before a file is replaced. */
  const save = async (name: string, filter: FileFilter, content: () => Promise<Buffer | string>): Promise<string | null> => {
    const options = { title: 'Exportar', defaultPath: name, filters: [filter] };
    const parent = window();
    const { filePath, canceled } = await (parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options));
    if (canceled || !filePath) return null;
    await writeFile(filePath, await content());
    exported = filePath;
    return basename(filePath);
  };

  register<SvgIconsApi>(SVG_ICONS_CHANNELS, {
    async createDrawings(job, value, ai) {
      const request = valid.request.parse(value);
      const attachments = request.image ? references.get([request.image.id]) : [];
      const like = request.like ? library.get(request.like.id) : null;
      return creator.create(valid.id.parse(job), request, valid.ai.parse(ai), attachments, like && svgOf(like.steps[like.at]!.svg));
    },
    adjustDrawing: async (job, svg, wish, ai) => creator.adjust(valid.id.parse(job), svgOf(valid.svg.parse(svg)), valid.wish.parse(wish), valid.ai.parse(ai)),
    cancelJob: async (job) => creator.cancel(valid.id.parse(job)),
    async addReference(name, value) {
      const content = Buffer.from(valid.data.parse(value));
      if (content.length > MAX_INPUT) throw new Error('A imagem é grande demais.');
      const { id, name: known } = await references.addImage(valid.query.parse(name), content);
      return { id, name: known, preview: await references.preview(id) };
    },

    listCreations: async (limit) => library.creations(valid.limit.parse(limit)),
    removeCreation: async (id) => library.removeCreation(valid.id.parse(id)),

    async importDrawing(name, value) {
      const { removed, ...drawing } = importSvg(valid.query.parse(name), valid.data.parse(value));
      const { id } = library.add({ ...drawing, prompt: null, kept: true, label: 'Importado' });
      return { drawing: library.get(id), removed };
    },
    listDrawings: async (query, limit) => library.list(valid.query.parse(query), valid.limit.parse(limit)),
    async openDrawing(value) {
      const id = valid.id.parse(value);
      library.keep(id);
      return library.get(id);
    },
    async saveDrawing(value, content) {
      const id = valid.id.parse(value);
      library.save(id, checkSteps(valid.content.parse(content), library.get(id).steps));
    },
    async duplicateDrawing(value) {
      const { name, steps, at, prompt } = library.get(valid.id.parse(value));
      const { id } = library.add({ name: `${name.slice(0, 72)} (cópia)`, svg: steps[at]!.svg, prompt, kept: true, label: 'Cópia' });
      return library.get(id);
    },
    removeDrawing: async (id) => library.remove(valid.id.parse(id)),

    cleanDrawing: async (svg, decimals) => cleanSvg(valid.svg.parse(svg), valid.decimals.parse(decimals)),

    async exportSvg(name, value) {
      const svg = svgOf(valid.svg.parse(value));
      return save(`${fileName(valid.name.parse(name))}.svg`, { name: 'Desenho SVG', extensions: ['svg'] }, async () => svg);
    },
    async exportReact(value, svg) {
      const file = valid.reactFile.parse(value);
      const code = reactOf(valid.svg.parse(svg), file);
      return save(reactFileName(file), { name: 'Componente React', extensions: [file.typescript ? 'tsx' : 'jsx'] }, async () => code);
    },
    async exportPng(name, svg, value) {
      const options = valid.png.parse(value);
      const { root } = readSvg(valid.svg.parse(svg));
      return save(`${fileName(valid.name.parse(name))}-${options.width}.png`, { name: 'Imagem PNG', extensions: ['png'] }, () => withDrawing(window(), (draw) => pngOf(root, options, draw)));
    },
    async exportIcons(name, svg, chosen, value) {
      const [title, sets, options] = [valid.name.parse(name), valid.sets.parse(chosen), valid.icons.parse(value)];
      const { root } = readSvg(valid.svg.parse(svg));
      const parent = window();
      const picker = { title: 'Escolha onde criar a pasta dos ícones', buttonLabel: 'Criar aqui', properties: ['openDirectory' as const, 'createDirectory' as const] };
      const { filePaths } = await (parent ? dialog.showOpenDialog(parent, picker) : dialog.showOpenDialog(picker));
      if (!filePaths[0]) return null;
      exported = await withDrawing(window(), (draw) => writeIcons(filePaths[0]!, title, root, [...new Set(sets)], options, draw));
      return basename(exported);
    },
    showExport: async () => {
      if (exported) shell.showItemInFolder(exported);
    },
  });

  return {
    async dispose() {
      creator.cancelAll();
      library.close();
    },
  };
}
