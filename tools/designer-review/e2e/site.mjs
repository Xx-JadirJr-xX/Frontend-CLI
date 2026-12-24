// The application under review: the same screens as the prototype in tests/fixtures/canvas, written
// the way a real one would be, with other elements and classes. `broken` has defects planted in it.
import { createServer } from 'node:http';

const css = ({ broken, hover }) => `
  * { box-sizing: border-box; } body { margin: 0; background: #f5f6fa; color: #1c2029; font-family: 'Segoe UI', sans-serif; }
  h1, p, ul, dl { margin: 0; } ul { padding: 0; list-style: none; }
  .topo { display: flex; align-items: center; height: 65px; padding: 0 32px; background: #fff; border-bottom: 1px solid #d9dce4; }
  .topo .marca { display: flex; align-items: center; gap: 12px; margin-right: auto; font-size: 18px; font-weight: 600; }
  .conta { padding: 8px 14px; border: 1px solid #d9dce4; border-radius: 6px; background: #fff; font: 14px 'Segoe UI', sans-serif; color: inherit; }
  .menu { position: absolute; top: 56px; right: 32px; width: 180px; padding: 12px; border: 1px solid #d9dce4; border-radius: 8px; background: #fff; box-shadow: 0 8px 24px rgb(0 0 0 / 0.2); }
  .miolo { width: min(1024px, 100%); margin: 0 auto; padding: 40px 32px; }
  .cabeca { display: grid; grid-template-columns: 1fr auto; align-items: center; margin-bottom: ${broken ? 32 : 24}px; } h1 { font-size: 28px; }
  .novo { padding: 10px 18px; border: 0; border-radius: 8px; background: ${broken ? '#4353C4' : 'hsl(243.4 75.4% 58.6%)'}; color: #fff; font: 600 ${broken ? 14 : 16}px 'Segoe UI', sans-serif; }
  .lista { background: #fff; } .lista li { display: grid; grid-template-columns: 1fr 172px 112px; align-items: center; border-bottom: 1px solid #d9dce4; } .lista li > * { padding: 16px; }
  .total { text-align: right; font-weight: 600; } a { color: #4f46e5; } .resumo { margin-top: 24px; color: #596073; font-size: 14px; }
  .pedido { padding: 48px; } .pedido h1 { margin-bottom: 16px; } .selo { display: inline-block; padding: 6px 14px; border-radius: 20px; background: #dff3e5; color: #23713f; font: 600 14px 'Segoe UI', sans-serif; }
  .pedido label { display: block; margin-top: 24px; font-size: 14px; } .pedido input { display: block; width: 320px; height: 40px; margin-top: 8px; padding: 0 12px; border: 1px solid #d9dce4; border-radius: 6px; font: inherit; } .pedido .tamanho { margin-top: 16px; font-size: 14px; }
  ${hover ? '.lista a:hover { color: #312e81; }' : ''}
  .entrada { padding: 48px; } .entrada input { display: block; margin: 8px 0 16px; }
`;
const icon = `<svg role="img" aria-label="Loja" width="28" height="28" viewBox="0 0 28 28"><rect width="28" height="28" rx="8" fill="#4f46e5"/><path d="M8 14l4 4 8-8" fill="none" stroke="#fff" stroke-width="3"/></svg>`;
const orders = [[104, 'Ana & filhos', 'R$ 120,00'], [105, 'Bruno', 'R$ 80,00'], [106, 'Carla', 'R$ 45,50']];

const pages = (broken) => ({
  '/': `<main class="entrada"><h1>Entrar</h1><form onsubmit="event.preventDefault(); sessionStorage.nome = nome.value; location = '/pedidos'"><label>Nome <input id="nome"></label><label>Senha <input type="password" id="senha"></label><button>Continuar</button></form></main>`,
  '/pedidos': `<header class="topo"><span class="marca">${broken ? '' : icon}Minha loja</span><button class="conta" aria-expanded="false" onclick="const aberto = menu.hidden; menu.hidden = !aberto; this.ariaExpanded = aberto">Conta</button></header>
    <nav class="menu" id="menu" hidden><a href="https://example.com/perfil">Meu perfil</a></nav>
    <main class="miolo"><div class="cabeca"><h1>Pedidos</h1><button class="novo">Novo pedido</button></div>
    <ul class="lista">${orders.map(([id, name, total]) => `<li><span>${name.replace('&', '&amp;')}</span><span class="total">${total}</span><span><a href="${broken && id === 105 ? '/pedidos' : `/pedidos/${id}`}">Abrir ${id}</a></span></li>`).join('')}</ul>
    <p class="resumo">${broken ? '3 pedidos neste mês' : '3 pedidos nesta semana'}</p></main>`,
  '/pedidos/104': `<main class="pedido"><h1>Pedido 104</h1>${broken ? '' : '<span class="selo">Pago</span>'}<label>Observação <input placeholder="Escreva aqui"></label><p class="tamanho">Tamanho: 0</p></main>`,
  '/fuga': `<h1>Fuga</h1><div id="tudo"></div><a id="baixar" href="data:application/octet-stream,oi" download="fuga.txt">Baixar</a><script>
    const tentar = async (nome, acao) => { let resposta; try { resposta = String(await acao()); } catch { resposta = 'recusado'; } const linha = document.createElement('p'); linha.textContent = nome + ': ' + resposta; tudo.append(linha); };
    (async () => {
      await tentar('node', () => typeof require + typeof process + typeof window.app + typeof review + typeof reportStep);
      await tentar('disco', () => fetch('${process.platform === 'win32' ? 'file:///C:/Windows/win.ini' : 'file:///etc/passwd'}').then((r) => r.text()));
      await tentar('protótipo', () => fetch('prototype://reference/project/canvas.json').then((r) => r.text()));
      await tentar('microfone', () => navigator.mediaDevices.getUserMedia({ audio: true }));
      await tentar('avisos', () => Notification.requestPermission());
      baixar.click();
      document.title = 'pronto';
    })();
  </script>`,
});

export async function startSite() {
  const state = { broken: false, hover: false, visits: 0 };
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://local');
    const known = pages(state.broken);
    const page = known[pathname] ?? (pathname.startsWith('/pedidos/') ? known['/pedidos/104'] : null);
    if (page) state.visits += 1;
    response.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html><html lang="pt-BR"><title>Minha loja</title><style>${css(state)}</style><body>${page ?? 'Nada aqui'}</body></html>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    address: `http://127.0.0.1:${server.address().port}`,
    visits: () => state.visits,
    /** Whether a link changes under the mouse, as in the prototype. */
    set hover(value) {
      state.hover = value;
    },
    set broken(value) {
      state.broken = value;
    },
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
