import { randomUUID } from 'node:crypto';
import { basename, dirname, extname, join } from 'node:path';
import { dialog, shell, type OpenDialogOptions } from 'electron';
import type { AppHost, RunningApp } from '@platform/main/app/run';
import { FORMATS, type OutputFormat } from '@tool/shared/convert';
import { DROP_CHANNELS, IMAGE_CHANNELS, type Added, type ImageApi, type OpenPicture } from '@tool/shared/ipc';
import { withoutExtension } from '@tool/shared/naming';
import { Batch } from './batch';
import { readClipboard, writeClipboard } from './clipboard';
import { Engine } from './engine';
import { startEngine } from './engine/start';
import { read, type Input } from './engine/read';
import { replaceFile } from './files';
import { EXTENSIONS, Pictures } from './pictures';
import * as valid from './validation';
import { Works, type OpenWork } from './works';

/** In the list, on screens with twice the points. */
const THUMBNAIL_SIDE = 96;

const FILTERS = [{ name: 'Imagens', extensions: EXTENSIONS }, { name: 'Todos os arquivos', extensions: ['*'] }];

/** What crosses to the page. Without this it would arrive with the memory of other things around it. */
const own = (data: Uint8Array) => new Uint8Array(data);

/** Builds the services behind the tool. Everything the page sends has to be validated here. */
export function startImage({ register, broadcast, window, data }: AppHost): RunningApp {
  const engine = new Engine(startEngine);
  const pictures = new Pictures();
  const works = new Works(join(data, 'works'));
  const converted = new Map<string, string>();
  let destination: string | null = null;
  let batch: Batch | null = null;
  /** The file that waits for a place to go. */
  let prepared: { id: string; name: string; format: OutputFormat; data: Uint8Array } | null = null;
  /** Where the last result went, and where the last picture came from. */
  let lastFolder: string | null = null;

  const ask = async (options: OpenDialogOptions): Promise<string[]> => {
    const parent = window();
    return (await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options))).filePaths;
  };
  const addAll = async (paths: string[]): Promise<Added | null> => (paths.length ? pictures.add(paths) : null);

  const openInEditor = async (work: OpenWork): Promise<OpenPicture> => {
    const { data: pixels, ...picture } = await engine.run('decode', work.original);
    // Only now: what was open stays open when the new one cannot be read.
    works.open(work);
    prepared = null;
    return { ...picture, work: work.id, name: work.name, pixels: own(pixels), edits: work.edits };
  };
  const openFile = async (path: string) => {
    const opened = await openInEditor(await works.find(basename(path), await read(path)));
    lastFolder = dirname(path);
    return opened;
  };
  const encode = (pixels: unknown, options: Parameters<typeof valid.encodeOptions.parse>[0], original: Input) => engine.run('encode', valid.pixels.parse(pixels), valid.encodeOptions.parse(options), original);

  register<ImageApi>(IMAGE_CHANNELS, {
    pickPictures: async () => addAll(await ask({ title: 'Escolher imagens', filters: FILTERS, properties: ['openFile', 'multiSelections'] })),
    pickPictureFolder: async () => addAll(await ask({ title: 'Escolher uma pasta com imagens', properties: ['openDirectory', 'multiSelections'] })),
    forgetPictures: async (ids) => pictures.remove(valid.ids.parse(ids)),
    async describePicture(id) {
      const { thumbnail, ...info } = await engine.run('describe', pictures.get(valid.id.parse(id)).path, THUMBNAIL_SIDE);
      return { ...info, thumbnail: own(thumbnail) };
    },
    async previewPicture(id, options) {
      const { original, result } = await engine.run('preview', pictures.get(valid.id.parse(id)).path, valid.convertOptions.parse(options));
      return { original: own(original), result: own(result.data), width: result.width, height: result.height };
    },
    async pickDestination() {
      const [folder] = await ask({ title: 'Escolher onde gravar', properties: ['openDirectory', 'createDirectory'] });
      if (!folder) return null;
      destination = folder;
      return basename(folder) || folder;
    },
    async convertPictures(ids, options, output) {
      if (batch) throw new Error('Já existe uma conversão em andamento.');
      const files = valid.ids.parse(ids).map((id) => pictures.get(id));
      const place = valid.outputOptions.parse(output);
      if (place.place === 'folder' && !destination) throw new Error('Escolha a pasta de destino.');
      batch = new Batch(engine, broadcast, (id, path) => converted.set(id, path));
      try {
        return await batch.run({ files, options: valid.convertOptions.parse(options), output: place, folder: destination });
      } finally {
        batch = null;
      }
    },
    cancelConversion: async () => batch?.cancel(),
    async showConverted(id) {
      const path = converted.get(valid.id.parse(id));
      if (path) shell.showItemInFolder(path);
    },

    async openPicture(id) {
      if (id !== null) return openFile(pictures.get(valid.id.parse(id)).path);
      const [path] = await ask({ title: 'Abrir uma imagem', filters: FILTERS, properties: ['openFile'] });
      return path ? openFile(path) : null;
    },
    async openClipboard() {
      const copied = await readClipboard();
      if (!copied) return null;
      return 'path' in copied ? openFile(copied.path) : openInEditor(await works.find(copied.name, copied.data));
    },
    openWork: async (id) => openInEditor(await works.findSaved(valid.id.parse(id))),
    listWorks: () => works.list(),
    deleteWork: async (id) => works.delete(valid.id.parse(id)),
    async saveEdits(work, edits) {
      const checked = valid.edits.safeParse(edits);
      if (!checked.success) throw new Error('Há edições demais, ou uma delas passou dos limites.');
      await works.save(valid.id.parse(work), checked.data);
    },
    async saveThumbnail(work, thumbnail) {
      const options = { format: 'webp', quality: 80, lossless: false, keepDetails: false, background: '#ffffff' } as const;
      await works.saveThumbnail(valid.id.parse(work), async () => (await encode(thumbnail, options, new Uint8Array())).data);
    },
    async prepareResult(work, pixels, options) {
      const { name, original } = works.get(valid.id.parse(work));
      const { data: file } = await encode(pixels, options, original);
      const id = randomUUID();
      prepared = { id, name, format: options.format, data: file };
      return { id, size: file.length };
    },
    async saveResult(id) {
      const parent = window();
      // An older one that took longer may have come after it.
      if (prepared?.id !== valid.id.parse(id) || !parent) throw new Error('O arquivo não está mais pronto. Feche esta janela e salve de novo.');
      const { name, format, data: file } = prepared;
      const { label, extension } = FORMATS[format];
      const suggestion = `${withoutExtension(name)}-editada.${extension}`;
      // Windows asks before it lets the user pick a file that exists.
      const { filePath } = await dialog.showSaveDialog(parent, { title: 'Salvar imagem', defaultPath: lastFolder ? join(lastFolder, suggestion) : suggestion, filters: [{ name: label, extensions: format === 'jpeg' ? ['jpg', 'jpeg'] : [extension] }] });
      if (!filePath) return null;
      const accepted = format === 'jpeg' ? ['.jpg', '.jpeg', '.jfif'] : [`.${extension}`];
      if (!accepted.includes(extname(filePath).toLowerCase())) throw new Error(`O nome precisa terminar em ${accepted[0]}, porque o arquivo é ${label}.`);
      await replaceFile(filePath, file);
      lastFolder = dirname(filePath);
      return basename(filePath);
    },
    async copyResult(pixels) {
      const { data: png } = await encode(pixels, { format: 'png', quality: 100, lossless: true, keepDetails: false, background: '#ffffff' }, new Uint8Array());
      await writeClipboard(own(png));
    },
  });
  register(DROP_CHANNELS, {
    addDropped: async (paths: unknown) => pictures.add(valid.paths.parse(paths)),
    openDropped: async (path: unknown) => openFile(valid.path.parse(path)),
  });

  return {
    async dispose() {
      batch?.cancel();
      await works.close();
      engine.dispose();
    },
  };
}
