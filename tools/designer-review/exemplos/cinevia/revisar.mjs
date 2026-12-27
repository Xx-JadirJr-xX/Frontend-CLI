// Reviews the example with the real Claude CLI, at low effort, on Haiku or on the one in
// `--modelo=<id>`, and checks what was found against the planted defects. Needs `npm run build -- designer-review workstation`. Uses the account
// of the user. `--medir` only measures, without the AI, the right application and then the wrong one.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { launchApp, root } from '../../../../testing/launch.mjs';
import { defects } from './aplicacao/erros.mjs';
import { startApp } from './aplicacao/servidor.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const onlyMeasure = process.argv.includes('--medir');
/** `--so=grade,busca` measures with just these defects. */
const one = process.argv.find((arg) => arg.startsWith('--so='))?.slice(5).split(',');
const model = process.argv.find((arg) => arg.startsWith('--modelo='))?.slice(9) ?? 'haiku';
if (!/^[\w-]+$/.test(model)) throw new Error('Modelo inválido.');
const ai = { provider: 'claude', model, effort: 'low' };
const results = join(here, 'resultado', model);
if (!onlyMeasure && !one) mkdirSync(results, { recursive: true });
const paths = { Main: '/', Perfis: '/perfis', Detalhe: '/titulo', Catalogo: '/catalogo', Configuracoes: '/configuracoes' };
const pageOf = (boardId) => boardId.split('.')[0].toLowerCase();

// A place of its own, so the reviews of the user are left alone.
const data = mkdtempSync(join(tmpdir(), 'cinevia-'));
writeFileSync(join(data, 'settings.json'), JSON.stringify({ globalShortcut: null, welcomed: true }));
mkdirSync(join(data, 'agent'));
writeFileSync(join(data, 'agent', 'link.cmd'), ['@echo off', 'set ELECTRON_RUN_AS_NODE=1', `"${electronPath}" "${resolve(root, 'workstation/out/main/agent.js')}" --root "%~dp0.." --tools "${resolve(root, 'tools')}" --app "${resolve(root, 'workstation')}" %*`, ''].join('\r\n'));

const { app, page, close } = await launchApp('designer-review', { root: data });
const call = (name, ...args) => page.evaluate(([method, values]) => window.app[method](...values), [name, args]);
let site;
try {
  // Every question is about this mock, which sends nothing anywhere. What was asked is told at the end.
  await app.evaluate(({ dialog }, prototype) => {
    globalThis.asked = [];
    dialog.showOpenDialog = async () => ({ filePaths: [prototype] });
    dialog.showMessageBox = async (...args) => (globalThis.asked.push(args.at(-1).message), { response: 0 });
  }, join(here, 'prototipo'));

  const create = async (address) => {
    const { id } = await call('chooseReference', 'folder');
    return call('createProject', { name: 'Cinevia', reference: { choice: id }, target: address });
  };
  /** The same screens and one with the mouse over the main button. */
  const withHover = (project) => {
    const main = project.screens.find(({ boardId }) => pageOf(boardId) === 'main');
    const on = { role: 'link', name: 'Assistir', text: 'Assistir', path: '', x: 128, y: 300 };
    const step = (id) => ({ do: 'hover', on, id, risky: false });
    return [...project.screens, { ...main, id: 'hover001', title: 'Início: mouse em cima de Assistir', referenceSteps: [step('passo001')], steps: [step('passo002')] }];
  };
  const measure = async (right, only) => {
    site = await startApp({ right, only });
    const project = await create(site.address);
    const screens = withHover(project).map((screen) => ({ ...screen, url: site.address + paths[screen.boardId.split('.')[0]] }));
    await call('updateProject', project.id, { screens });
    const pages = only && defects.filter(({ id }) => only.includes(id)).map(({ page: where }) => where);
    const chosen = screens.filter(({ boardId }) => !pages || pages.includes(pageOf(boardId)));
    const run = await call('run', project.id, chosen.map(({ id }) => id), { links: true });
    site.close();
    return { project: { ...project, screens }, run };
  };
  const lineOf = ({ property, subject, text }) => `${property} | ${subject} | ${text}`;
  const check = (project, results) => {
    const rows = defects.map((defect) => {
      const hits = results.flatMap(({ screenId, findings }) => {
        const screen = project.screens.find(({ id }) => id === screenId);
        const isHover = screen.referenceSteps.length > 0;
        return pageOf(screen.boardId) === defect.page && isHover === (defect.state === 'hover') ? findings.filter((finding) => defect.found.test(lineOf(finding))) : [];
      });
      return { ...defect, hits };
    });
    return rows;
  };

  if (one) {
    const { project, run } = await measure(false, one);
    for (const { title, findings } of run.screens) console.log(`\n## ${title}\n${findings.map(lineOf).join('\n')}`);
    for (const { id, hits } of check(project, run.screens)) if (one.includes(id)) console.log(hits.length ? 'ok    ' : 'FALTOU', id);
  } else if (onlyMeasure) {
    for (const right of [true, false]) {
      const { project, run } = await measure(right);
      console.log(`\n===== aplicação ${right ? 'certa' : 'com erros'}`);
      for (const { title, error, findings, notes } of run.screens) console.log(`\n## ${title}${error ? ` ERRO ${error}` : ''}\n${findings.map(lineOf).join('\n')}${notes.map((note) => `\n(aviso) ${note}`).join('')}`);
      if (!right) for (const { id, hits } of check(project, run.screens)) console.log(hits.length ? 'ok    ' : 'FALTOU', id);
    }
  } else {
    site = await startApp();
    const project = await create(site.address);
    // It has to find the way to each screen by itself: all of them start at the first page.
    await call('updateProject', project.id, { screens: withHover(project) });
    const began = Date.now();
    await call('startAgent', project.id, ai, 'É um aplicativo de streaming de exemplo, com dados fictícios. Teste também as ligações entre as telas (links: true).');
    let chat;
    for (let told = 0; Date.now() - began < 25 * 60_000; await new Promise((done) => setTimeout(done, 1000))) {
      chat = await call('agentChat');
      const ready = chat?.running ? chat.lines.length - 1 : (chat?.lines.length ?? 0);
      for (; told < ready; told += 1) console.log(`${Math.round((Date.now() - began) / 1000)}s [${chat.lines[told].kind}${chat.lines[told].state ? ` ${chat.lines[told].state}` : ''}] ${chat.lines[told].text}`);
      if (!chat || chat.closed || (!chat.running && chat.lines.some(({ kind }) => kind === 'assistant' || kind === 'error'))) break;
    }
    const { project: now, runs } = await call('openProject', project.id);
    const latest = new Map();
    for (const { id } of runs) for (const result of (await call('getRun', project.id, id)).screens) if (!latest.has(result.screenId)) latest.set(result.screenId, result);
    // From the oldest to the newest, so the last pictures of each screen are the ones that stay.
    for (const { id } of runs.toReversed()) {
      for (const { screenId, images } of (await call('getRun', project.id, id)).screens) {
        const screen = now.screens.find((candidate) => candidate.id === screenId);
        if (!images || !screen) continue;
        for (const [side, file] of Object.entries(images)) writeFileSync(join(results, `${pageOf(screen.boardId)}${screen.referenceSteps.length ? '-hover' : ''}-${side}.png`), Buffer.from((await call('runPicture', project.id, id, file)).split(',')[1], 'base64'));
      }
    }
    const rows = check(now, [...latest.values()]);
    const opinion = (hits) => ['defect', 'content', 'noise'].find((verdict) => hits.some((hit) => hit.opinion?.verdict === verdict)) ?? 'sem opinião';
    const asked = await app.evaluate(() => globalThis.asked);
    writeFileSync(join(results, 'resultado.json'), JSON.stringify({ ai, seconds: Math.round((Date.now() - began) / 1000), audit: now.audit, screens: now.screens, asked, chat, defects: rows.map(({ id, page: where, kind, what, hits }) => ({ id, page: where, kind, what, found: hits.length > 0, opinion: opinion(hits), hits: hits.map(lineOf) })), results: [...latest.values()] }, null, 2));
    console.log(`\n${rows.filter(({ hits }) => hits.length).length} de ${rows.length} medidos`);
    for (const { id, hits } of rows) console.log(hits.length ? 'ok    ' : 'FALTOU', id, opinion(hits));
    console.log('Perguntas respondidas com sim:', asked);
    for (const [format, file] of [['html', 'relatorio.html'], ['markdown', 'relatorio.md']]) {
      await app.evaluate(({ dialog }, path) => void (dialog.showSaveDialog = async () => ({ filePath: path })), join(results, file));
      await call('saveReport', project.id, null, format);
    }
  }
} finally {
  site?.close();
  await close();
}
