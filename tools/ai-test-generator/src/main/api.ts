import { open, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { dialog, type MessageBoxOptions } from 'electron';
import type { AppHost } from '@platform/main/app/run';
import { exportScenarios, FORMATS } from '@tool/shared/export';
import type { AiTestGeneratorApi } from '@tool/shared/ipc';
import { readSnippet, searchFiles } from './project';
import { isRepository, listChanges } from './project/git';
import type { Service } from './service';
import type { Store } from './store';
import * as schema from './validation';
import { valid } from './validation';

const fileName = (title: string) => title.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-').replace(/[. ]+$/, '').slice(0, 80) || 'cenarios';

/** What the page can ask for. Everything it sends is checked here, and so is the trust in the project. */
export function createApi({ window, folders }: Pick<AppHost, 'window' | 'folders'>, store: Store, service: Service): AiTestGeneratorApi {
  /** Commands the user does not want to be asked about again, until the tool closes. */
  const allowed = new Set<string>();

  const trusted = (value: unknown) => {
    const project = valid(schema.path, value);
    if (!folders.isTrusted(project)) throw new Error('Esta pasta ainda não é confiável. Escolha-a de novo.');
    return project;
  };
  /** The id of a suite whose project is still trusted. */
  const suite = (value: unknown) => {
    const id = valid(schema.id, value);
    trusted(store.suite(id).project);
    return id;
  };
  const scenario = (value: unknown) => {
    const id = valid(schema.id, value);
    trusted(store.suiteOf(id).project);
    return id;
  };
  const ask = async (options: MessageBoxOptions) => {
    const parent = window();
    return parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options);
  };

  return {
    openProject: async (path) => service.project(trusted(path)),
    searchFiles: async (project, query) => searchFiles(trusted(project), valid(schema.query, query)),
    async listChanges(project) {
      const cwd = trusted(project);
      return (await isRepository(cwd)) ? listChanges(cwd) : null;
    },
    async readRequirements() {
      const options = { title: 'Escolher o arquivo de requisitos', properties: ['openFile' as const], filters: [{ name: 'Texto', extensions: ['txt', 'md', 'markdown', 'feature', 'csv', 'json', 'yml', 'yaml', 'html', 'xml'] }, { name: 'Todos os arquivos', extensions: ['*'] }] };
      const parent = window();
      const { filePaths } = await (parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options));
      if (!filePaths[0]) return null;
      const file = await open(filePaths[0], 'r');
      try {
        if ((await file.stat()).size > schema.MAX_DESCRIPTION * 4) throw new Error('O arquivo é grande demais. Escolha um só com a parte que interessa.');
        const content = await file.readFile();
        if (content.includes(0)) throw new Error('Este arquivo não é de texto. Exporte-o como texto ou copie o conteúdo.');
        const text = content.toString('utf8').replace(/^\uFEFF/, '');
        if (text.length > schema.MAX_DESCRIPTION) throw new Error('O arquivo é grande demais. Escolha um só com a parte que interessa.');
        return { name: basename(filePaths[0]), text };
      } finally {
        await file.close();
      }
    },
    readSnippet: async (project, file, line) => readSnippet(trusted(project), valid(schema.path, file), valid(schema.line, line)),
    setCommand: async (project, command) => store.setCommand(trusted(project), valid(schema.command, command).trim()),

    async createSuite(project, target, title, ai, options) {
      const choice = valid(schema.ai.nullable(), ai);
      const wanted = valid(schema.options, options);
      const id = service.createSuite(trusted(project), valid(schema.title, title), valid(schema.target, target));
      if (choice) service.generate(id, choice, wanted);
      return id;
    },
    getSuite: async (id) => service.suite(suite(id)),
    renameSuite: async (id, title) => store.renameSuite(suite(id), valid(schema.title, title)),
    deleteSuite: async (id) => service.deleteSuite(suite(id)),
    generate: async (id, ai, options) => service.generate(suite(id), valid(schema.ai, ai), valid(schema.options, options)),

    addScenario: async (id, value) => store.addScenarios(suite(id), [valid(schema.scenario, value)], 'user', 'accepted')[0]!,
    saveScenario: async (id, value) => store.saveScenario(scenario(id), valid(schema.scenario, value)),
    reviewScenarios: async (ids, review) => store.review(valid(schema.ids, ids).map(scenario), valid(schema.review, review)),
    moveScenario: async (id, places) => store.moveScenario(scenario(id), valid(schema.places, places)),
    deleteScenario: async (id) => store.deleteScenario(scenario(id)),
    async exportSuite(value, format, onlyAccepted) {
      const id = suite(value);
      const kind = valid(schema.format, format);
      const accepted = valid(schema.flag, onlyAccepted);
      const { title } = store.suite(id);
      const { name, extension } = FORMATS[kind];
      const chosen = store.scenarios(id).filter(({ review }) => (accepted ? review === 'accepted' : review !== 'rejected'));
      if (!chosen.length) throw new Error('Não há cenários para exportar.');
      const options = { title: 'Exportar os cenários', defaultPath: join(store.suite(id).project, `${fileName(title)}.${extension}`), filters: [{ name, extensions: [extension] }] };
      const parent = window();
      // The system asks before writing over a file.
      const { filePath } = await (parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options));
      if (!filePath) return null;
      await writeFile(filePath, exportScenarios(kind, title, chosen));
      return basename(filePath);
    },

    automate: async (id, ai, scenarios, wish) => service.automate(suite(id), valid(schema.ai, ai), valid(schema.ids, scenarios), valid(schema.wish, wish)),
    editProposal: async (id, path, content) => service.editProposal(suite(id), valid(schema.path, path), valid(schema.content, content)),
    refreshProposal: async (id) => service.refreshProposal(suite(id)),
    discardProposal: async (id) => service.discardProposal(suite(id)),
    writeProposal: async (id, paths) => service.writeProposal(suite(id), valid(schema.path.array(), paths)),

    async runTests(value, text, onlySuite) {
      const id = suite(value);
      const { project } = store.suite(id);
      const typed = valid(schema.command, text).trim();
      if (!typed) throw new Error('Escreva o comando que roda os testes do projeto.');
      const { command, folder } = service.prepareRun(id, typed, valid(schema.flag, onlySuite));
      // The folder of the report changes every time, and says nothing about what will run.
      const key = JSON.stringify([project, command.replaceAll(folder, '')]);
      if (!allowed.has(key)) {
        const { response, checkboxChecked } = await ask({
          type: 'warning',
          title: 'Rodar os testes?',
          message: 'Este comando roda o código do projeto no seu computador.',
          detail: `${command}\n\nEm: ${project}`,
          buttons: ['Rodar', 'Cancelar'],
          defaultId: 0,
          cancelId: 1,
          noLink: true,
          checkboxLabel: 'Não perguntar de novo sobre este comando até eu fechar a ferramenta',
        });
        if (response !== 0) return false;
        if (checkboxChecked) allowed.add(key);
      }
      service.run(id, command, folder);
      return true;
    },
    stopJob: async (id) => service.jobs.stop(valid(schema.id, id)),
    runningState: async () => service.jobs.state(),
  };
}
