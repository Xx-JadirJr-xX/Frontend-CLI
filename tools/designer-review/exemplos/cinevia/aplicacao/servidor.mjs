// The application under development. `node servidor.mjs` has the planted defects; `--certa` has none.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { defects } from './erros.mjs';

const routes = { '/': 'main', '/perfis': 'perfis', '/titulo': 'detalhe', '/catalogo': 'catalogo', '/configuracoes': 'configuracoes' };
const read = (name) => readFile(new URL(name, import.meta.url), 'utf8');

/** `only` plants just the defects with these ids. */
export async function startApp({ right = false, only, port = 0 } = {}) {
  const planted = right ? [] : defects.filter(({ id }) => !only || only.includes(id));
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const send = (type, text, status = 200) => response.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' }).end(text);
    if (pathname === '/estilos.css') return send('text/css', [await read('estilos.css'), ...planted.flatMap(({ css }) => css ?? [])].join('\n'));
    if (pathname === '/app.js') return send('text/javascript', await read('app.js'));
    const page = routes[pathname];
    if (!page) return send('text/plain', 'Página não encontrada', 404);
    let html = await read(`paginas/${page}.html`);
    for (const { from, to } of planted.filter((defect) => defect.page === page && defect.from)) {
      const next = html.replace(from, to);
      if (next === html) throw new Error(`O erro não foi plantado: ${from}`);
      html = next;
    }
    send('text/html', html);
  });
  await new Promise((done) => server.listen(port, '127.0.0.1', done));
  return { address: `http://localhost:${server.address().port}`.replace('localhost', '127.0.0.1'), close: () => (server.closeAllConnections(), server.close()) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { address } = await startApp({ right: process.argv.includes('--certa'), port: 4173 });
  console.log(`Cinevia em ${address}`);
}
