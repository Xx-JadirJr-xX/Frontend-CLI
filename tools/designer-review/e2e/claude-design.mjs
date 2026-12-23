// A design made in Claude Design, exactly as it is kept there, against an application written in another
// way: other elements, a style sheet with classes, and defects when `broken`.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { fixture, open } from './helpers.mjs';

const css = (broken) => `
  * { box-sizing: border-box } body { margin: 0; background: #f1f5f3; color: #14231d; font: 16px Figtree, 'Segoe UI', sans-serif } h1, h2, p, ul { margin: 0 } a { color: #0f5b3e }
  h1, h2, .marca, .hora { font-family: 'Bricolage Grotesque', Figtree, sans-serif } h1 { font-size: 36px; line-height: 44px; font-weight: 700 } h2 { font-size: 22px; line-height: 28px; font-weight: 600 }
  .topo { display: grid; grid-template-columns: auto 1fr auto; align-items: center; column-gap: 32px; height: 72px; padding: 0 32px; background: #fff; border-bottom: 1px solid #d5dfda; color: #4a5c54 }
  .marca { display: flex; align-items: center; gap: 12px; color: #14231d; font-size: 22px; font-weight: 700 } .topo nav a { margin-right: 24px; color: #4a5c54; font-weight: 500; text-decoration: none } .topo nav a.atual { color: #0f5b3e; font-weight: 600 }
  .miolo { width: min(1184px, 100%); margin: 0 auto; padding: 40px 32px 56px } .miolo.pedido { padding-top: 32px } .suave { color: #4a5c54; line-height: 24px }
  .cabeca { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px } .cabeca p { margin-top: 4px }
  .principal { height: 48px; padding: 0 24px; border: 0; border-radius: ${broken ? 4 : 10}px; background: ${broken ? '#1b7a55' : '#0f5b3e'}; color: #fff; font: 600 16px Figtree }
  .filtros button { height: 44px; margin-right: 8px; padding: 0 18px; border: 1px solid #b9c8c1; border-radius: 22px; background: #fff; color: #14231d; font: 500 16px Figtree } .filtros .atual { background: #14231d; border-color: #14231d; color: #fff } .filtros { display: flex; margin-bottom: 24px }
  .cartao { background: #fff; border: 1px solid #d5dfda; border-radius: 14px } .lista { width: 100%; margin-bottom: ${broken ? 40 : 24}px; border-spacing: 0; table-layout: fixed; overflow: clip }
  .lista th, .lista td { padding: 0 20px; text-align: left; border-bottom: 1px solid #e6ece9 } .lista thead th { padding: 14px 20px; font-size: 14px; font-weight: 600; color: #4a5c54; border-color: #d5dfda } .lista tbody > tr > * { height: 65px } .lista tbody th { font-weight: 600 } .lista .itens { color: #4a5c54 } .lista .total { text-align: right } .lista td.total { font-weight: 600 } .lista tbody tr:last-child > * { height: 64px; border-bottom: 0 }
  .selo { display: inline-block; padding: 4px 12px; border-radius: 14px; font-size: 14px; line-height: 20px; font-weight: 600 } .Novo { background: #dce8f7; color: #1d4373 } .Em { background: #fcebc2; color: #6b4700 } .Pronto { background: #d5eedf; color: #0f5b3e }
  .volta { display: inline-block; margin-bottom: 24px; padding: 10px 0; font-weight: 500 } .partes { display: grid; grid-template-columns: 1fr 340px; align-items: start; gap: 24px } .partes section { padding: 24px 28px } .partes h2 { margin-bottom: 8px } .partes .balcao { padding-bottom: 28px; box-shadow: ${broken ? 'none' : '0 6px 20px rgb(20 35 29 / 0.08)'} } .partes .balcao h2 { margin-bottom: 16px }
  .contas { width: 100%; border-spacing: 0 } .contas th, .contas td { padding: 16px 0; line-height: 24px; text-align: left; font-weight: 500; border-bottom: 1px solid #e6ece9 } .contas td { text-align: right; font-weight: 600 } .contas td.itens { font-weight: 400; color: #4a5c54 } .contas tfoot > tr > * { padding: 20px 0 4px; border: 0; font-size: 18px; font-weight: 600 }
  .campo { display: block; font-weight: 500; line-height: 24px } .campo input { display: block; width: 100%; height: 48px; margin: 8px 0 16px; padding: 0 14px; border: 1px solid #81948b; border-radius: 10px; font: 16px Figtree } .pago { display: flex; align-items: center; gap: 12px; height: 44px } .pago input { width: 20px; height: 20px; margin: 0; accent-color: #0f5b3e }
`;
const ROWS = [['1042', 'Helena Prado', '09:30', '2 pães da casa, 1 focaccia', 'R$ 78,00', 'Pronto'], ['1043', 'Café do Largo', '10:00', '20 croissants, 8 sonhos', 'R$ 210,00', 'Em preparo'], ['1044', 'Caio Menezes', '11:15', '1 panetone de chocolate', 'R$ 64,00', 'Em preparo'], ['1045', 'Ivone Tavares', '14:00', '4 baguetes', 'R$ 36,00', 'Pronto'], ['1046', 'Rui Sampaio', '16:30', '6 brioches', 'R$ 42,00', 'Novo']];
const top = `<header class="topo"><div class="marca"><img src="/logo.svg" width="40" height="40" alt="">Fornada</div><nav><a class="atual" href="/">Pedidos</a><a href="/produtos">Produtos</a><a href="/clientes">Clientes</a></nav><span>Loja da Praça</span></header>`;
const list = (broken) => `${top}<main class="miolo"><div class="cabeca"><div><h1>Pedidos de hoje</h1><p class="suave">Quarta-feira, 23 de dezembro</p></div><button class="principal">Novo pedido</button></div>
  <div class="filtros"><button class="atual">Todos</button><button>Novo</button><button>Em preparo</button>${broken ? '' : '<button>Pronto</button>'}</div>
  <table class="lista cartao"><thead><tr>${[['Pedido', 10], ['Cliente', 20], ['Retirada', 12], ['Itens', 30], ['Total', 12], ['Situação', 16]].map(([name, width]) => `<th style="width: ${width}%"${name === 'Total' ? ' class="total"' : ''}>${broken && name === 'Retirada' ? 'Horário' : name}</th>`).join('')}</tr></thead>
  <tbody>${ROWS.map(([id, client, time, items, total, status]) => `<tr><th><a href="/pedido/${id}">${id}</a></th><td>${client}</td><td>${time}</td><td class="itens">${items}</td><td class="total">${total}</td><td><span class="selo ${status.split(' ')[0]}">${status}</span></td></tr>`).join('')}</tbody></table>
  <p class="suave">5 pedidos, R$ 430,00 no total</p></main>`;
const order = `${top}<main class="miolo pedido"><a class="volta" href="/">Voltar aos pedidos</a><div class="cabeca"><div><h1>Pedido 1043</h1><p class="suave">Café do Largo, retirada às 10:00</p></div><button class="principal">Marcar como pronto</button></div>
  <div class="partes"><section class="cartao"><h2>Itens</h2><table class="contas"><tbody><tr><th>Croissant</th><td class="itens">20 unidades</td><td>R$ 130,00</td></tr><tr><th>Sonho de creme</th><td class="itens">8 unidades</td><td>R$ 80,00</td></tr></tbody><tfoot><tr><th>Total</th><td></td><td>R$ 210,00</td></tr></tfoot></table></section>
  <section class="cartao balcao"><h2>Entrega ao balcão</h2><label class="campo">Quem retira <input placeholder="Nome de quem vem buscar"></label><label class="pago"><input type="checkbox" checked> Já está pago</label></section></div></main>`;

let broken = false;
const server = createServer(({ url }, response) => {
  if (url === '/logo.svg') return response.writeHead(404).end();
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(`<!doctype html><html lang="pt-BR"><title>Fornada</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700&family=Figtree:wght@400;500;600&display=swap"><style>${css(broken)}</style>${url.startsWith('/pedido/') ? order : list(broken)}`);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = `http://127.0.0.1:${server.address().port}`;
const { errors, close, call, create, failed } = await open();
try {
  const project = await create(fixture('claude-design'), `${address}/`);
  const { boards, notes } = project.reference;
  assert.deepEqual([project.reference.kind, notes], ['canvas', []]);
  assert.deepEqual(boards.map(({ page, title, width, height }) => `${page}: ${title} ${width}×${height}`), ['Computador: Pedidos 1280×760', 'Computador: Pedido 1043 1280×640', 'Computador: Topo (componente) 1280×72', 'Celular: Pedidos no celular 390×844']);
  console.log('ok design do Claude lido, com páginas, componente e tamanhos');

  const [main, detail] = project.screens;
  await call('updateProject', project.id, { screens: [main, { ...detail, url: `${address}/pedido/1043` }] });
  const compare = async () => {
    const { screens } = await call('run', project.id, [main.id, detail.id], { links: true });
    // An image that was sent to the canvas is kept outside of its files.
    for (const { error, notes: said } of screens) assert.deepEqual([error, said], [null, ['Arquivos que o protótipo pede e não vieram: _blob/6b65d3088a79abf539e5d3121f525e78.']]);
    return screens.map(({ findings }) => findings.map(({ subject, text }) => `${subject}: ${text}`).sort());
  };
  assert.deepEqual(await compare(), [[], []]);
  console.log('ok nenhum alarme na versão certa, com as ligações testadas');

  broken = true;
  const button = (name) => [`Botão “${name}”: O arredondamento é de 4 px no lugar de 10 px`, `Botão “${name}”: O fundo é #1B7A55 no lugar de #0F5B3E`];
  assert.deepEqual(await compare(), [
    [...button('Novo pedido'), 'Botão “Pronto”: Não está na aplicação, nem o que há dentro', 'Texto “5 pedidos, R$ 430,00 no total”: O espaço até Caixa com “Pedido” é de 42 px no lugar de 26 px', 'Texto “Retirada”: Está escrito “Horário”, e deveria ser “Retirada”'],
    [...button('Marcar como pronto'), 'Caixa com “Entrega ao balcão”: Falta a sombra'],
  ]);
  console.log('ok os defeitos plantados, e só eles');
  assert.deepEqual(errors, []);
} catch (error) {
  await failed(error, 'claude-design');
} finally {
  server.close();
  server.closeAllConnections();
  await close();
}
