// The defects planted on purpose, and how each one should show up in the Designer Review. `found` is
// tested against "property | subject | text" of each finding of that screen.
export const defects = [
  // Quem está assistindo
  { id: 'fonte-titulo', page: 'perfis', kind: 'Fonte', what: 'Título com 32 px no lugar de 40 px', css: '.pagina-perfis .pergunta { font-size: 32px; }', found: /^font-size \| .*Quem está/ },
  { id: 'cantos-avatar', page: 'perfis', kind: 'Forma', what: 'Avatares redondos no lugar de cantos de 8 px', css: '.pagina-perfis .avatar { border-radius: 70px; }', found: /^radius \|/ },
  { id: 'botao-perfis', page: 'perfis', kind: 'Tamanho de botão', what: '“Gerenciar perfis” com 150 × 32 no lugar de 200 × 44', css: '.pagina-perfis .contorno { width: 150px; height: 32px; }', found: /^(width|height) \| .*Gerenciar perfis/ },
  // Início
  { id: 'cor-principal', page: 'main', kind: 'Cor', what: '“Assistir” laranja no lugar de vermelho', css: '.pagina-main .primario { background: #F97316; }', found: /^background \| .*Assistir/ },
  { id: 'botao-baixo', page: 'main', kind: 'Tamanho de botão', what: '“Mais informações” com 36 px de altura no lugar de 48 px', css: '.pagina-main .secundario { height: 36px; line-height: 36px; }', found: /^height \| .*Mais informações/ },
  { id: 'espaco-fileiras', page: 'main', kind: 'Espaçamento', what: '56 px entre as seções no lugar de 32 px', css: '.pagina-main .fileira { margin-top: 56px; }', found: /^space-above \| Título “(Em alta|Continuar)/ },
  { id: 'texto', page: 'main', kind: 'Texto', what: '“Continue assistindo” no lugar de “Continuar assistindo”', from: 'Continuar assistindo', to: 'Continue assistindo', found: /^text \| .*Continuar assistindo/ },
  { id: 'fluxo-informacoes', page: 'main', kind: 'Fluxo de botão', what: '“Mais informações” leva ao catálogo, e não aos detalhes', from: '<a href="/titulo" class="secundario">', to: '<a href="/catalogo" class="secundario">', found: /^link \| .*Mais informações/ },
  { id: 'sem-hover', page: 'main', state: 'hover', kind: 'Estado', what: '“Assistir” não reage ao mouse', css: '.pagina-main .primario:hover { opacity: 1; }', found: /^opacity \| .*Assistir/ },
  // Detalhes do título
  { id: 'contraste', page: 'detalhe', kind: 'Cor e contraste', what: 'Sinopse em cinza escuro, quase ilegível', css: '.pagina-detalhe .sinopse { color: #4A4A4A; }', found: /^color \| .*Uma cidade/ },
  { id: 'peso', page: 'detalhe', kind: 'Fonte', what: 'Título com peso normal no lugar de negrito', css: '.pagina-detalhe .tituloGrande { font-weight: 400; }', found: /^font-weight \| .*A Noite/ },
  { id: 'botao-faltando', page: 'detalhe', kind: 'Elemento faltando', what: 'Falta o botão “+ Minha lista”', from: '<button class="secundario">+ Minha lista</button>', to: '', found: /^missing \| .*Minha lista/ },
  { id: 'fluxo-voltar', page: 'detalhe', kind: 'Fluxo de botão', what: '“Voltar ao início” leva à escolha de perfil', from: '<a href="/" class="voltar">', to: '<a href="/perfis" class="voltar">', found: /^link \| .*Voltar/ },
  // Catálogo
  { id: 'grade', page: 'catalogo', kind: 'Grade', what: '4 colunas de 284 px no lugar de 5 de 224 px', css: '.pagina-catalogo .grade { grid-template-columns: repeat(4, 284px); }', found: /^(width|space-left|space-above) \| .*(Maré|Última|Sertão|Farol|Casa|Linha|Jardim|Contramão|Domingo|Travessia)/ },
  { id: 'filtro', page: 'catalogo', kind: 'Estado', what: 'O filtro ativo não se destaca dos outros', css: '.pagina-catalogo .filtroAtivo { background: #333333; color: #E5E5E5; }', found: /^(background|color) \| .*Todos/ },
  { id: 'busca', page: 'catalogo', kind: 'Tamanho de campo', what: 'Busca com 220 px de largura no lugar de 320 px', css: '.pagina-catalogo .busca { width: 220px; }', found: /^width \| .*Buscar/ },
  // Configurações
  { id: 'chave', page: 'configuracoes', kind: 'Acessibilidade', what: 'A chave de notificações é uma div, que o teclado não alcança', from: /<button role="switch" aria-checked="false" aria-label="Notificações do Windows" class="chaveFora">(.*?)<\/button>/, to: '<div class="chaveFora">$1</div>', found: /^(role|missing|extra) \|.*(Notificações|44 × 24)/ },
  { id: 'botao-habilitado', page: 'configuracoes', kind: 'Estado', what: '“Salvar alterações” habilitado sem nada para salvar', from: '<button disabled class="salvar">', to: '<button class="salvar">', found: /^state \| .*Salvar/ },
  { id: 'alinhamento', page: 'configuracoes', kind: 'Alinhamento', what: 'Botões à esquerda no lugar da direita', css: '.pagina-configuracoes .rodape { justify-content: flex-start; }', found: /^space-(left|right) \| .*(Cancelar|Salvar)/ },
];
