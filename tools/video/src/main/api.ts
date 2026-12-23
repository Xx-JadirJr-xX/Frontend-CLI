import { existsSync } from 'node:fs';
import { app, dialog, shell, type BrowserWindow, type OpenDialogOptions } from 'electron';
import type { VideoApi } from '@tool/shared/ipc';
import { obstacle } from '@tool/shared/convert';
import { conversion, type Workshop } from './convert/run';
import { planPieces } from './export/args';
import { exportation } from './export/run';
import type { JobQueue } from './jobs/queue';
import type { Library } from './media/library';
import type { Previews } from './media/previews';
import type { Preferences } from './preferences';
import type { Projects } from './projects';
import * as valid from './validation';

const VIDEOS = ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'wmv', 'flv', 'mpg', 'mpeg', 'ts', 'mts', 'm2ts', '3gp', 'ogv', 'vob', 'gif'];
const SOUNDS = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus', 'wma'];
const ALL = { name: 'Todos os arquivos', extensions: ['*'] };

interface Services extends Workshop {
  window: () => BrowserWindow | null;
  library: Library;
  previews: Previews;
  queue: JobQueue;
  projects: Projects;
  preferences: Preferences;
}

export function videoApi({ window, library, previews, queue, projects, preferences, ...workshop }: Services): VideoApi {
  /** Empty when the user gives up. */
  const ask = async (options: OpenDialogOptions): Promise<string[]> => {
    const parent = window();
    return (await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options))).filePaths;
  };
  return {
    async pickMedia(value) {
      const sound = valid.mediaKind.parse(value) === 'sound';
      const filters = sound ? [{ name: 'Áudio e vídeo', extensions: [...SOUNDS, ...VIDEOS] }, ALL] : [{ name: 'Vídeo e áudio', extensions: [...VIDEOS, ...SOUNDS] }, ALL];
      return library.add(await ask({ title: sound ? 'Escolher o som' : 'Adicionar vídeos', properties: sound ? ['openFile'] : ['openFile', 'multiSelections'], filters }));
    },
    hardware: () => workshop.encoders.name(),

    outputFolder: async () => preferences.outputFolder,
    async chooseOutputFolder() {
      const [folder] = await ask({ title: 'Onde salvar os vídeos prontos', properties: ['openDirectory', 'createDirectory'] });
      if (folder) await preferences.setOutputFolder(folder);
      return preferences.outputFolder;
    },
    clearOutputFolder: async () => preferences.setOutputFolder(null),

    async convert(ids, value) {
      const settings = valid.conversionSettings.parse(value);
      const files = valid.ids.parse(ids).map((id) => library.get(id));
      for (const { info } of files) {
        const problem = obstacle(info, settings);
        if (problem) throw new Error(problem);
      }
      queue.add(files.map(({ path, info }) => conversion(workshop, { path, info, folder: preferences.outputFolder }, settings)));
    },
    queue: async () => queue.get(),
    pauseQueue: async () => queue.pause(),
    resumeQueue: async () => queue.resume(),
    cancelJob: async (id) => queue.cancel(valid.id.parse(id)),
    retryJob: async (id) => queue.retry(valid.id.parse(id)),
    clearJobs: async () => queue.clear(),
    async showJob(id) {
      const file = queue.fileOf(valid.id.parse(id));
      if (!file || !existsSync(file)) throw new Error('O arquivo não está mais na pasta em que foi salvo.');
      shell.showItemInFolder(file);
    },

    preparePreview: (id, failed) => previews.prepare(valid.id.parse(id), valid.flag.parse(failed)),
    strip: (id) => previews.strip(valid.id.parse(id)),
    releasePreviews: () => previews.release(),

    listProjects: () => projects.list(),
    openProject: (id) => projects.open(valid.id.parse(id)),
    saveProject: (value) => projects.save(valid.project.parse(value)),
    async deleteProject(id) {
      // The bin gives it back if it was a mistake.
      await shell.trashItem(projects.pathOf(valid.id.parse(id)));
    },
    async findMedia(project, id) {
      const [path] = await ask({ title: `Onde está ${library.media(valid.id.parse(id)).name}?`, properties: ['openFile'], filters: [ALL] });
      return path ? projects.relocate(valid.id.parse(project), id, path) : null;
    },
    async exportProject(value, options, images) {
      const project = valid.project.parse(value);
      const settings = valid.exportSettings.parse(options);
      const texts = valid.textImages.parse(images);
      if (!project.clips.length) throw new Error('Adicione um vídeo antes de exportar.');
      if (!planPieces(project).length) throw new Error('O vídeo é curto demais: não chega a um quadro.');
      if (project.texts.some(({ id }) => !texts.some((text) => text.id === id))) throw new Error('Faltou a imagem de um texto.');
      // Known now, so that what the user does next to the project changes nothing in it.
      const files = new Map([...project.clips.map(({ media }) => media), ...(project.soundtrack ? [project.soundtrack.media] : [])].map((id) => [id, library.get(id)]));
      queue.add([exportation(workshop, { project, settings, texts, fileOf: (id) => files.get(id)!, folder: preferences.outputFolder ?? app.getPath('videos') })]);
    },
  };
}
