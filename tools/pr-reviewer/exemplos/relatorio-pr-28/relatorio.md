# Revisão: Xx-JadirJr-xX/Frontend-CLI #28

**Visual novo em todas as telas**

## Veredito: Aprovar com ressalvas

- A01 (média): 'Git do projeto' abre a pasta anterior depois de escolher outra pasta na nova conversa
- ux: A função nova é fácil de achar e de entender sem explicação
- acessibilidade: Estado atual da trilha exposto ao leitor de tela

## O que o PR faz

PR que dá a mesma aparência às oito janelas do Dev Workstation (a central e sete ferramentas). A trilha de ícones à esquerda (componente Rail) recebe as abas, os botões do topo e as listas de navegação que antes ficavam nas barras laterais. A área principal vira uma "folha" sobre a barra de título, o CSS repetido sai para platform/renderer/styles/content.css e a paleta passa de índigo para cinza quente, com índigo só no foco e na seleção. São 85 arquivos (+1842 -1801). Li o diff inteiro e os arquivos ligados a ele. Não compilei, não rodei os testes e não abri os apps. Não encontrei, só pela leitura, defeito de gravidade crítica ou alta. Os pontos de atenção são de acessibilidade e de descoberta de controles.

## Cenários de teste (4 de 4 passaram)

- [x] **C01 Abrir a central e navegar pela trilha**: passou (prioridade média)
  - [x] Abra o Dev Workstation.
  - [x] Na trilha à esquerda, clique em “Ambiente”.
  - [x] Clique em “Configurações”.
  - [x] Clique em “Ferramentas”.
  - Esperado: A central abre na tela Ferramentas, mostra os cartões do catálogo e permite alternar entre Ferramentas, Ambiente e Configurações pela trilha. O item atual fica marcado.
  - Observado: Dev Workstation abriu em 1,8 s, na tela Ferramentas, com os 7 cartões de Instaladas (IA Desktop, Designer Review, Vídeo, Imagem, AI Compare, AI Test Generator, SVG e ícones). A trilha à esquerda alternou entre Ferramentas, Ambiente e Configurações nos quatro passos, e o item atual ficou marcado em cada tela. Evidências: c01-01 a c01-04. Observação de ambiente, não defeito: a tela Ambiente mostrou Claude 2.1.317 e Codex 0.166.0 instalados ("Sem login"), apesar da pré-condição de nenhuma ferramenta externa. Não verifiquei o perfil de dados gravado.
- [x] **C02 Alternar entre Converter e Editar pela trilha de Imagem**: passou (prioridade média)
  - [x] Abra a ferramenta Imagem pela central.
  - [x] Clique em “Editar” na trilha.
  - [x] Clique em “Converter” na trilha.
  - [x] Use Alt+2 e depois Alt+1.
  - Esperado: Cada ação abre a área correspondente, marca o item atual na trilha e os atalhos alternam entre as mesmas duas áreas.
  - Observado: A ferramenta Imagem abriu pela central. Editar e Converter alternaram pelas opções da trilha, e Alt+2 e Alt+1 alternaram entre as mesmas áreas. A tela final mostra “Converter imagens” com Converter selecionado. Evidência final: c02-06-atalho\_alt1\_final.png.
- [x] **C03 Manter o rascunho de Nova revisão ao trocar de tela**: passou (prioridade baixa)
  - [x] Abra Designer Review e escolha “Nova revisão”.
  - [x] Em “Endereço do protótipo”, digite “https://exemplo.com/prototipo”.
  - [x] Em “Nome da revisão”, digite “Revisão de teste”.
  - [x] Clique em “Todas as revisões” na trilha.
  - [x] Volte a “Nova revisão” pela tela inicial.
  - Esperado: O campo Endereço do protótipo continua com “https://exemplo.com/prototipo” e Nome da revisão continua com “Revisão de teste”.
  - Observado: Com o app aberto em perfil vazio, criei o rascunho em Nova revisão (Designer Review), fui para Todas as revisões e voltei a Nova revisão pela tela inicial. Os dois valores continuaram no formulário: "https://exemplo.com/prototipo" no endereço do protótipo e "Revisão de teste" em Nome da revisão. Verifiquei pela captura "rascunho-restaurado". Uma diferença em relação ao roteiro: o campo "Endereço do protótipo" só aparece depois de escolher o cartão "Endereço" em Protótipo (o padrão é "Arquivo"). Também não tem rótulo visível: na captura, o campo aparece sem texto acima, enquanto "Nome da revisão" tem rótulo. Não repeti o cenário, porque ele passou. O app continuou aberto ao final.
  - Problema (baixa): **Campo do endereço do protótipo sem rótulo visível**. Em Nova revisão, com o cartão Endereço escolhido, o campo do endereço do protótipo aparece sem texto acima. O nome 'Endereço do protótipo' existe só no nome acessível. Já 'Nome da revisão' tem rótulo visível. Quem preenche não vê o que o campo pede depois de digitar. Alternativa fácil: pôr rótulo visível como nos outros campos. Evidência: captura formulario-preenchido.
- [x] **C04 Localizar os itens da trilha sem depender do mouse**: passou (prioridade média)
  - [x] Abra o Dev Workstation.
  - [x] Use Tab até o foco chegar aos itens da trilha.
  - [x] Avance o foco por Ferramentas, Ambiente e Configurações, observando cada nome anunciado pelo leitor de tela ou pela dica de foco.
  - [x] Pressione Enter em Ambiente e depois em Configurações.
  - Esperado: Cada item da trilha recebe foco, expõe seu nome e pode ser ativado com Enter; a tela correspondente abre e o item atual fica marcado.
  - Observado: O Dev Workstation abriu. Tab levou o foco a Ferramentas, depois Ambiente e Configurações; a árvore expôs os nomes dos três itens. Enter em Ambiente abriu a tela Ambiente; Enter em Configurações abriu Configurações. A captura final mostra Configurações selecionada e sua dica com o nome.

## Achados no código

### A01 · média · 'Git do projeto' abre a pasta anterior depois de escolher outra pasta na nova conversa

`tools/ia-desktop/src/renderer/IaDesktop.tsx:80` · confirmado · Lógica

- **Como acontece:** 1) O app já foi usado com a pasta A: loadChoices().cwd é A e a trilha mostra 'Git do projeto' apontando para A. 2) O usuário abre 'Nova conversa' (view 'new') e clica em 'Escolher pasta' escolhendo a pasta B. NewSessionScreen.update() grava B no estado local e no localStorage. 3) IaDesktop não re-renderiza, porque não assina esse estado nem o localStorage. 4) O usuário clica em 'Git do projeto' na trilha. O clique usa o cwd capturado no último render (A) e abre o Git de A, enquanto a conversa nova aponta para B. Se não havia pasta antes, o item só aparece depois de outra navegação ou do início de uma conversa. Como a tela Git permite alterar o repositório, o usuário pode agir no repositório errado.
- **Correção:** Tirar o cwd das escolhas de um store zustand que IaDesktop assina, e NewSessionScreen atualizar esse store no lugar de só salvar no localStorage. Assim a trilha re-renderiza e o clique usa a pasta atual. Alternativa: fazer \`run\` ler o cwd atual do store no momento do clique, e não da closure do render.
- **Verificação (Codex):** \`cwd\` é lido durante o render de \`IaDesktop\` e fica capturado pela ação da trilha. Ao escolher outra pasta, \`NewSessionScreen\` atualiza apenas o próprio estado e o localStorage; \`IaDesktop\` não assina essa mudança. Assim, enquanto a tela continua em “Nova conversa”, “Git do projeto” pode abrir a pasta anterior. Gravidade média: pode levar o usuário a trabalhar no repositório errado.

### A02 · baixa · Mesmo nível de esforço tem nomes diferentes entre as ferramentas

`tools/ai-compare/src/shared/comparison.ts:126` · confirmado · Testes e integração

- **Como acontece:** Quem usa IA Desktop, Designer Review, AI Test Generator ou SVG vê 'Esforço leve' e 'Modelo padrão'. No AI Compare, o mesmo nível aparece como 'Leve', e o padrão como 'Padrão' ou 'Padrão do CLI'. Dentro do próprio select de esforço do AI Compare, 'Esforço padrão' fica ao lado de 'Leve' e 'Alto'. O PR trocou os rótulos em quatro das cinco cópias da tabela de esforço e deixou a quinta como estava.
- **Correção:** Ou trocar EFFORTS e a palavra 'Padrão' em effortName (comparison.ts) e 'Padrão do CLI' (participants.ts:13) pelos mesmos textos, atualizando draft.test.ts:35 e os asserts de compare.mjs:76 e 116-117; ou, se a diferença é intencional, dizer isso na descrição do PR. Em qualquer caso, ParticipantFields.tsx:46 precisa acompanhar.
- **Verificação (Codex):** O AI Compare mantém \`Leve\`, \`Médio\` e \`Alto\` em \`effortName\`, enquanto as outras telas alteradas exibem nomes como \`Esforço leve\` e \`Esforço alto\`. O seletor do AI Compare também combina esses nomes com \`Esforço padrão\`. A diferença é visível e veio da atualização dos rótulos nas outras ferramentas; o AI Compare não recebeu a mesma atualização.

### A03 · baixa · Teste da rolagem passa mesmo sem rolagem

`tools/ai-test-generator/e2e/scenarios.mjs:46` · confirmado · Testes e integração

- **Como acontece:** A asserção só lê overflow-y do main. Se o formulário deixar de chegar ao fim porque a altura do .shell ou do .app-body deixou de ser limitada pela janela, o main continua com overflow-y 'auto' e o roteiro passa. A correção de rolagem que o último commit do PR faz ('rolagem com a barra lateral') pode voltar sem que nenhum teste acuse.
- **Correção:** Trocar por uma medida de comportamento: com o projeto aberto, levar o main até o fim (scrollTop = scrollHeight) e conferir que o último campo do formulário fica dentro da janela (getBoundingClientRect). Se o harness permitir redimensionar a janela, rodar nessa janela pequena, que é o caso que o comentário descreve. Se não der para medir isso, manter a asserção de CSS e corrigir o comentário para dizer o que ela de fato prova.
- **Verificação (Codex):** A asserção verifica apenas se o estilo calculado de \`main\` é \`overflow-y: auto\`. Isso não confirma que o conteúdo ultrapassa a área visível nem que o usuário consegue chegar ao fim rolando. O roteiro também não reduz o tamanho da janela. A verificação pode passar mesmo se a rolagem esperada deixar de funcionar; impacto limitado à detecção de regressões.

## Visual, UX e acessibilidade

- [x] **Alinhamento e espaçamento regulares; elementos do mesmo tipo com o mesmo tamanho** (visual): ok. Na central, os cartões têm a mesma largura e altura, ícones e botões Abrir alinhados. A trilha tem 52 px e botões de 38x38 em todas as telas vistas.
- [x] **Nada cortado, sobreposto ou fora da janela, em nenhum tamanho** (visual): ok. O app não aceita menos que 922x601 (pedidos de 400x300 e 900x600 foram limitados). Nesse tamanho, central, IA Desktop e Vídeo não cortam conteúdo. A barra lateral da IA ocupa 264 px e a grade de sugestões passa a 3+1 cartões. Em 1386x893 também não há corte.
- [ ] **Elementos do mesmo tipo com o mesmo estilo na mesma tela** (visual): problema. Em Configurações, o seletor 'Tema' tem borda e fundo. Os seletores de 'Novas conversas' (Modelo padrão, Perguntar antes) não têm borda, só o chevron. São dois estilos de seletor na mesma tela. O mesmo acontece na IA Desktop. Correção: Usar o mesmo estilo de seletor em todas as linhas da tela, com borda ou sem borda.
- [ ] **Estado vazio alinhado ao restante da tela** (visual): problema. No Placar do AI Compare, o título e a legenda começam em x≈350. O texto 'Nada para contar ainda' começa em x≈374, sem motivo visível para o recuo. Correção: Alinhar o texto do estado vazio à mesma margem do título.
- [x] **O que o PR trouxe combina com o que já existia** (visual): ok. Nas oito janelas vistas (central, IA Desktop, Designer Review, Vídeo, Imagem, SVG e ícones, AI Compare, AI Test Generator), a trilha, a folha sobre a barra de título, a paleta neutra e o índigo só no foco e na seleção aparecem de forma igual.
- [ ] **Campo sem rótulo ou dica sobre o que preencher** (visual): problema. Em AI Compare > Nova comparação, 'Participantes' tem uma barra vazia e sem texto de exemplo. O botão 'Adicionar participante' fica cinza. A linha 'Escolha pelo menos 2 participantes.' explica o que falta, mas a barra em si não diz o que colocar. Correção: Colocar um texto de exemplo na barra, como 'Escolha os modelos', ou um controle com rótulo visível.
- [x] **O app responde a cada ação e mostra o que está acontecendo** (ux): ok. Cliques abrem telas e diálogos sem atraso visível. Dicas aparecem ao passar o mouse nos ícones da trilha, com atalho (Editar Alt+2, Converter Ctrl+1, Importar Ctrl+O). O badge de pendências do Ambiente mostra '2 pendências' ao passar o mouse.
- [x] **Mensagem diz o que houve e o que fazer** (ux): ok. SVG e ícones: 'Nenhuma IA está pronta. Importar, editar e exportar funcionam sem ela. Ver o que falta' explica o bloqueio e leva ao diagnóstico. AI Compare: 'Escolha pelo menos 2 participantes.' diz o que falta.
- [ ] **Ação impossível aparece desabilitada, não falha depois do clique** (ux): problema. Em Designer Review > Nova revisão, 'Criar revisão' fica ativo sem protótipo escolhido. Ao clicar, aparece 'Escolha o protótipo.' em vermelho, abaixo do formulário. A mensagem é clara, mas só aparece depois do clique. Correção: Desabilitar 'Criar revisão' até o protótipo estar escolhido, ou mostrar a pendência antes do clique.
- [ ] **Botão desabilitado diz por que está parado** (ux): problema. 'Iniciar' (IA Desktop, nova conversa) e 'Converter' (Vídeo) ficam cinza sem texto explicando o motivo. Em SVG e no AI Compare, o motivo aparece ao lado do botão. Correção: Usar a mesma linha de apoio ao lado do botão desabilitado: 'Escolha uma pasta ou escreva o pedido', 'Escolha um vídeo'.
- [ ] **A função nova é fácil de achar e de entender sem explicação** (ux): problema. A trilha só tem ícones. O nome aparece na dica ao passar o mouse ou ao focar. Ícones sem significado óbvio: 'Placar' (gráfico de barras), 'Editar' (varinha) em Imagem, 'Visão do projeto' (pasta), 'Importar' (seta para dentro de pasta, que abre diálogo de arquivo em vez de uma tela). Para descobrir o que cada um faz é preciso passar o mouse em cada um. Correção: Mostrar o nome abaixo do ícone, ou oferecer uma trilha expandida com rótulos. Ícones de ação, como Importar, podem ter um estilo diferente dos de tela.
- [ ] **Navegação disponível nas telas de início** (ux): problema. Na tela de boas-vindas da IA Desktop, a trilha não aparece. Ambiente e Configurações não ficam acessíveis ali. Na central e nas outras ferramentas, esses ícones aparecem. Pelo código, a trilha fica oculta enquanto o usuário não passa pelas boas-vindas (plain={!welcomed}). Correção: Mostrar pelo menos Configurações na tela de boas-vindas, ou registrar a exceção na documentação da aparência.
- [ ] **Ação destrutiva pede confirmação ou pode ser desfeita; dá para cancelar** (ux): não verificado. Não encontrei ação destrutiva que eu pudesse testar sem alterar dados. Cancelar funciona em Nova revisão (volta à tela inicial) e nos diálogos nativos de Importar e de escolher pasta, que voltam à tela sem alterações.
- [ ] **Telas com dados (conversa, revisão, projeto, edição)** (ux): não verificado. Sem CLI de IA pronta, sem pasta e sem arquivo, não consegui abrir: conversa e painel do projeto, Git do projeto, Revisão (Telas, Cobertura, Protótipo), editor de vídeo com projeto, editor de imagem com arquivo, conjunto de cenários e visão do projeto do AI Test Generator, comparação em andamento e desenho aberto no SVG. Também não vi o rascunho de 'Nova revisão' ao voltar.
- [ ] **Formulário ou tela de trabalho preserva o que foi digitado** (ux): não verificado. Não testei sair e voltar em 'Nova revisão' com dados preenchidos. Só testei o cancelamento e a validação vazia.
- [x] **Todo controle tem nome** (acessibilidade): ok. A árvore mostra nomes em todos os itens da trilha, nos botões de tamanho do texto ('Diminuir tamanho do texto'), nos seletores 'Modelo' e 'Permissão', nos botões 'Copiar comando' e 'Anexar arquivos', e nos rádios do IA Desktop. Não vi SEM-NOME nas telas abertas.
- [ ] **Contraste de 4,5:1 em texto** (acessibilidade): problema. O texto de exemplo (placeholder) 'Buscar no histórico' do AI Compare e 'localhost:3000' do Designer Review tem cor #7C7A76 sobre branco: 4,28:1. Abaixo de 4,5:1. Correção: Escurecer o placeholder para pelo menos 4,5:1, mantendo a diferença para o texto digitado.
- [x] **Contraste em texto secundário, ícones e textos coloridos** (acessibilidade): ok. Subtítulos e textos secundários: 6,0:1 e 5,55:1. Ícones da trilha: 5,55:1 e 12,7:1 (ativo). 'Sem login' em marrom: 5,9:1. Mensagem de erro em vermelho: 6,21:1. Cartões de tema: 5,07:1 sobre o fundo índigo.
- [ ] **Controles desabilitados e informação importante com contraste** (acessibilidade): problema. Em IA Desktop, o rádio 'Codex' desabilitado tem 2,05:1 e o botão 'Iniciar' desabilitado tem texto branco sobre cinza (2,82:1). WCAG isenta controles desabilitados, mas o 'Codex' é a única alternativa à IA pronta e fica difícil de ler. Correção: Subir o texto dos controles desabilitados para pelo menos 3:1, ou manter o texto e acrescentar o motivo (ver ux acima).
- [ ] **Alvo de clique com pelo menos 24x24** (acessibilidade): problema. 'Ver pendências' tem 95x22 px. 'Verificar de novo' (link) tem 105x21 px. Os demais alvos vistos (trilha 38x38, passos dos números 31x31, 'Copiar comando' 29x28) passam de 24x24. Correção: Aumentar a área clicável desses dois links para pelo menos 24 px de altura, por padding ou área de toque.
- [x] **Tudo alcançável pelo teclado, em ordem lógica e com foco visível** (acessibilidade): ok. Tab na IA Desktop: Anexar arquivos, Escolher pasta, Modelo padrão, Perguntar antes; 'Iniciar' desabilitado é pulado. Foco visível em 'Modelo padrão' (anel índigo), em 'Diminuir tamanho do código' e em 'Perguntar antes' dos seletores sem borda.
- [ ] **Estado atual da trilha exposto ao leitor de tela** (acessibilidade): problema. Na árvore de elementos, os itens da trilha (Editar em Imagem, Conversas e Ferramentas) não mostram estado de selecionado. A única indicação do lugar atual é a barra à esquerda e o fundo cinza. A árvore mostra estado em outros controles (ex.: 'Barra lateral' ligado, 'Outro' selecionado). Correção: Marcar o item atual da trilha com aria-current='page' (ou aria-pressed), para que o leitor de tela anuncie a tela ativa.
- [x] **Nenhuma informação só por cor** (acessibilidade): ok. 'Sem login' tem ícone e texto. Erros têm texto. O cartão escolhido em 'Nova revisão' muda a borda além da cor. A opção escolhida em Destino (Vídeo) tem o rádio preenchido.
- [ ] **Leitor de tela e alto contraste** (acessibilidade): não verificado. Não rodei leitor de tela nem o modo de alto contraste do Windows. Avaliei nomes e estados pela árvore de elementos e por contraste medido.

## Compilação e testes

- [x] Preparação: `npm ci --no-audit --no-fund && node scripts/install-tools.mjs` (39,4 s)
- [x] Compilação: `npm run build` (4,1 s)
- [x] Testes: `npm run check` (34,8 s)

Revisor de PR · Claude e Codex · 24/12/2026 18:51 · commit `b99c4eac`
