# Revisão: tarefas-demo (prioridade-e-exportacao)

**Prioridade, filtro e exportação para CSV**

## Veredito: Reprovar

- A12 (crítica): Remover apaga a tarefa errada quando há filtro Pendentes ou Concluídas
- A13 (alta): Botão Remover sem item selecionado fecha o aplicativo
- C01 falhou: Remover uma tarefa com filtro ativo
- C02 falhou: Remover sem selecionar uma tarefa
- Há mais 14 pontos de menor gravidade no relatório.

## O que o PR faz

PR adiciona prioridade às tarefas, filtro (Todas/Pendentes/Concluídas) e exportação para CSV. Não deve ser mergeado como está: o botão Remover apaga a tarefa errada quando há filtro ativo, e Remover sem seleção fecha o app. Também há tarefas antigas que podem aparecer sem rótulo, e o contador mostra número errado. Análise feita só por leitura do código; não compilei nem executei.

## Cenários de teste (1 de 4 passaram)

- [ ] **C01 Remover uma tarefa com filtro ativo**: falhou (prioridade alta)
  - [x] Abra o app e selecione o filtro Pendentes.
  - [ ] Selecione a tarefa B e clique em Remover. → Selecionei B (linha clicada, checkbox desmarcado) com filtro Pendentes e cliquei Remover. Os cliques no botão foram interrompidos por outra janela 3 vezes (aviso de interferência; repeti). Ao confirmar com Espaço no botão Remover, B saiu da lista. Mas depois a lista em Todas ficou vazia e tarefas.json ficou \[\]: A (concluída, que não era a selecionada) também foi apagada. Contador mostra "0 pendente(s)" em Todas. Como as tentativas com clique ficaram sem efeito visível, não sei com certeza em qual tentativa A foi apagada; o efeito final é perda de A.
  - [ ] Feche e reabra o app com o filtro Todas. → Fechei o app sem forçar e reabri. tarefas.json continua \[\]. Com filtro Todas a lista está vazia e o contador mostra "0 pendente(s)". A não existe mais; o esperado era A permanecer.
  - Esperado: A continua concluída e B não aparece mais na lista. O arquivo \`tarefas.json\` contém somente A.
  - Observado: Cenário executado com o app compilado do PR. Estado inicial: tarefas.json com A (concluída) e B (pendente); Todas mostrava \[NORMAL\] A e \[NORMAL\] B, contador "2 pendente(s)". Com filtro Pendentes, a lista mostrou só B. Selecionei B e cliquei Remover. Os cliques no botão foram interrompidos por outra janela (aviso de interferência) e tentei de novo. Ao final, Espaço no botão Remover (foco pelo teclado) tirou B da lista. Porém A também foi apagada: tarefas.json ficou \[\], Todas ficou vazia e, após fechar e reabrir o app, o resultado continuou o mesmo. Não consegui separar em qual tentativa A foi apagada, porque as tentativas com clique não mostraram efeito visível. O resultado esperado (só A permanece) não aconteceu.
- [ ] **C02 Remover sem selecionar uma tarefa**: falhou (prioridade alta)
  - [ ] Abra o app e clique em Remover sem selecionar uma tarefa. → Repeti o clique com o app recém-aberto e lista vazia. O app fechou novamente com ArgumentOutOfRangeException; o contador inicial era 0 pendente(s).
  - Esperado: O app continua aberto, a lista permanece vazia e o contador mostra \`0 pendente(s)\`.
  - Observado: Com a lista vazia, cliquei em Remover duas vezes em execuções separadas. Nas duas, o app fechou com ArgumentOutOfRangeException. Antes do clique, a tela mostrava 0 pendente(s).
- [x] **C03 Exportar tarefas visíveis para CSV**: passou (prioridade média)
  - [x] Abra o app e selecione o filtro Pendentes.
  - [x] Clique no botão com a seta.
  - [x] Leia o conteúdo de \`%APPDATA%\\Tarefas\\tarefas.csv\` na pasta de dados do app.
  - Esperado: A caixa de mensagem informa o caminho \`%APPDATA%\\Tarefas\\tarefas.csv\`. O arquivo contém exatamente \`tarefa;prioridade;concluida\` seguido de uma quebra de linha e \`Ação;Alta;False\` seguido de uma quebra de linha.
  - Observado: Pré-condição gravada com o app fechado. App abriu em 2,6 s. Com filtro Pendentes, a lista mostrou só "\[ALTA\] Ação" e o contador "1 pendente(s)". Ao clicar na seta, apareceu a caixa "Exportado com sucesso para C:\\...\\Roaming\\Tarefas\\tarefas.csv". Esse é o caminho completo de %APPDATA%\\Tarefas\\tarefas.csv no ambiente isolado, então é equivalente ao esperado. O arquivo tarefas.csv lido em Roaming/Tarefas contém exatamente: "tarefa;prioridade;concluida" + quebra de linha + "Ação;Alta;False" + quebra de linha. Só a tarefa visível (pendente) foi exportada, como esperado.
  - Problema (média): **Contador mostra 2 pendentes com a tarefa Pão concluída**. Na tela inicial, com filtro Todas, o rótulo mostrava "2 pendente(s)" enquanto só há 1 tarefa pendente (Ação) e 1 concluída (Pão). Com Pendentes, passou a mostrar 1. Isso confirma o erro já registrado sobre o contador ser a quantidade visível, então não é um problema novo.
- [ ] **C04 Contador com filtros e estados mistos**: falhou (prioridade média)
  - [ ] Abra o app e observe o contador no filtro Todas. → No filtro Todas, a tela mostra “3 pendente(s)”; os dados têm 2 tarefas pendentes e 1 concluída.
  - [x] Selecione Pendentes e observe o contador.
  - [ ] Selecione Concluídas e observe o contador. → No filtro Concluídas, a tela mostra “1 pendente(s)”; há 2 tarefas pendentes no total.
  - Esperado: O contador mostra \`2 pendente(s)\` em Todos, \`2 pendente(s)\` em Pendentes e \`2 pendente(s)\` em Concluídas.
  - Observado: Com os dados informados, o contador mostrou “3 pendente(s)” em Todas, “2 pendente(s)” em Pendentes e “1 pendente(s)” em Concluídas. O esperado era “2 pendente(s)” nos três filtros.

## Achados no código

### A12 · crítica · Remover apaga a tarefa errada quando há filtro Pendentes ou Concluídas

`Tarefas/MainWindow.xaml.cs:43` · confirmado · Segurança e dados, Lógica, Testes e integração

- **Como acontece:** 1) \_tarefas = \[A (concluída), B (pendente)\]. 2) Usuário marca o filtro Pendentes; a lista mostra só B, no índice 0. 3) Usuário seleciona B e clica em Remover. 4) Remover\_Click chama \_tarefas.RemoveAt(0), que remove A. 5) Atualizar() chama Repositorio.Salvar, que regrava o tarefas.json sem A. A tarefa concluída some do disco e B continua na lista.
- **Correção:** Remover pelo objeto, não pelo índice: obter a Linha selecionada (Lista.SelectedItem as Linha) e chamar \_tarefas.Remove(linha.Tarefa), com guarda para null. Isso também resolve o caso de seleção -1.
- **Verificação (Codex):** Com filtro ativo, SelectedIndex é relativo à lista filtrada e não necessariamente corresponde ao índice em \_tarefas. A remoção errada é seguida por Salvar(\_tarefas), persistindo a perda.

### A13 · alta · Botão Remover sem item selecionado fecha o aplicativo

`Tarefas/MainWindow.xaml.cs:43` · confirmado · Segurança e dados, Lógica, Testes e integração

- **Como acontece:** 1) Usuário clica em Remover sem selecionar nenhum item. 2) Lista.SelectedIndex é -1. 3) \_tarefas.RemoveAt(-1) lança ArgumentOutOfRangeException no manipulador de clique. 4) Não há tratamento de exceção não tratada no App, então o app encerra. Antes do PR, o código tinha 'is not Tarefa t) return;' e ignorava o clique.
- **Correção:** Guardar antes de remover: if (Lista.SelectedItem is not Linha l) return; e depois \_tarefas.Remove(l.Tarefa). Ver também o achado de remoção pelo objeto.
- **Verificação (Codex):** RemoveAt recebe -1 quando não há seleção e lança ArgumentOutOfRangeException. Não há guarda no handler, ao contrário da versão anterior.

### A09 · média · O contador fica difícil de ler

`Tarefas/MainWindow.xaml:21` · confirmado · Interface

- **Como acontece:** Na janela com fundo branco, o texto do contador usa #C4C4C4, que tem contraste aproximado de 1,7:1. Com fonte 11, pessoas com baixa visão podem não conseguir ler quantas tarefas estão pendentes.
- **Correção:** Use uma cor de texto com contraste de pelo menos 4,5:1 no fundo da janela.
- **Verificação (Claude):** Contraste calculado de #C4C4C4 sobre branco: cerca de 1,74:1. WCAG pede 4,5:1 para texto comum. O XAML não define fundo da janela; assumi branco do tema padrão. Barreira de leitura para baixa visão, fica em media.

### A10 · média · O botão de exportação não tem nome acessível

`Tarefas/MainWindow.xaml:16` · confirmado · Interface

- **Como acontece:** Quem navega com leitor de tela chega ao botão que exporta o CSV, mas o conteúdo é apenas um Path; o controle não declara nome acessível nem dica que explique a ação.
- **Correção:** Defina um AutomationProperties.Name descritivo, como "Exportar tarefas visíveis para CSV", e uma dica equivalente.
- **Verificação (Claude):** MainWindow.xaml:17-19: o Button Exportar contém só um Path, sem AutomationProperties.Name nem ToolTip. Sem texto, o nome automático fica vazio e o leitor de tela anuncia um botão sem nome. A tabela classifica barreira de acessibilidade como media; subi de baixa para media.

### A14 · média · Tarefas antigas somem da lista após a atualização

`Tarefas/MainWindow.xaml.cs:6` · confirmado · Segurança e dados, Lógica, Testes e integração, Falhas silenciosas

- **Como acontece:** 1) Usuário tem tarefas salvas pela versão anterior, sem campo Prioridade no JSON. 2) Carregar() deixa Prioridade como null, porque a propriedade é 'null!' sem valor inicial. 3) Atualizar() cria Linha para cada tarefa. O binding de Content lê Rotulo, que chama Tarefa.Prioridade.ToUpper(), e isso lança NullReferenceException. 4) O texto dessas tarefas fica vazio na lista. Os dados continuam no arquivo, mas o usuário não os vê.
- **Correção:** Dar valor padrão na propriedade (public string Prioridade { get; set; } = "Normal";) e tratar null no Rotulo (Tarefa.Prioridade ?? "Normal").
- **Verificação (Codex):** Prioridade ausente no JSON antigo desserializa como null; Rotulo chama ToUpper() sem proteção. A exceção ocorre ao ler o getter, mas o efeito específico no binding WPF não foi executado.

### A15 · média · Falha ao exportar é escondida e o app mostra sucesso

`Tarefas/Repositorio.cs:27` · confirmado · Segurança e dados, Lógica, Testes e integração, Falhas silenciosas

- **Como acontece:** 1) tarefas.csv está aberto no Excel, o disco está cheio ou não há permissão. 2) File.WriteAllText lança IOException. 3) O catch vazio engole o erro e Exportar retorna o caminho normalmente. 4) Exportar\_Click mostra 'Exportado com sucesso para ...'. O usuário acha que o arquivo novo foi gerado, mas pode estar lendo o CSV antigo.
- **Correção:** Deixar a exceção subir ou retornar bool/resultado. Em Exportar\_Click, mostrar mensagem de erro com o motivo quando a gravação falhar, e só mostrar sucesso após WriteAllText concluir.
- **Verificação (Codex):** O catch vazio oculta falhas de gravação e Exportar\_Click sempre informa sucesso após receber o caminho.

### A21 · média · Contador mostra quantidade visível, não pendentes, contrariando a descrição do PR

`Tarefas/MainWindow.xaml.cs:28` · confirmado · Testes e integração, Lógica

- **Como acontece:** 1) Tenha 2 tarefas pendentes e 3 concluídas. 2) Marque o filtro 'Todas'. 3) O contador mostra '5 pendente(s)', porque Lista.Items.Count conta todas as linhas visíveis. Com 'Concluídas' mostra '3 pendente(s)'. O texto diz 'pendente(s)' e o número está errado.
- **Correção:** Voltar a contar pendentes sobre a lista completa: Contador.Text = $"{\_tarefas.Count(t => !t.Concluida)} pendente(s)";.
- **Verificação (Codex):** O contador mostra a quantidade de itens visíveis, embora o texto diga pendentes. Isso diverge do cálculo anterior e da descrição do PR.

### A11 · baixa · O botão de exportação pode sair da janela na largura mínima

`Tarefas/MainWindow.xaml:14` · confirmado · Interface

- **Como acontece:** Ao reduzir a janela até a largura mínima de 420 px, o grupo horizontal precisa acomodar os três filtros, suas margens, 200 px de margem fixa e o botão de exportação. O conteúdo ultrapassa a largura interna disponível, deixando o botão fora da área visível e impedindo a exportação nessa largura.
- **Correção:** Remova a margem fixa de 200 px e organize o botão sem depender de espaço reservado, permitindo que os controles caibam ou se reorganizem na largura mínima.
- **Verificação (Claude):** MainWindow.xaml:16 põe Margin=0,0,200,0 no último RadioButton, e o StackPanel horizontal (linha 13) não quebra linha. Com MinWidth=420 a largura útil é cerca de 388 px (420 menos 2x16 de margem). Somando rádios, 200 px de margem e botão de 28 px, o conteúdo passa dessa largura e o botão sai da área visível. Estimativa sem medição real: o problema aparece abaixo de cerca de 520 px de janela, não só em 420. Mantida baixa: basta alargar a janela.

### A16 · baixa · CSV exportado quebra as colunas quando a tarefa tem ';' ou quebra de linha

`Tarefas/Repositorio.cs:32` · confirmado · Segurança e dados, Lógica

- **Como acontece:** 1) Usuário cria a tarefa 'Comprar pão; leite'. 2) Exportar gera a linha 'Comprar pão; leite;Normal;False'. 3) Ao abrir o CSV, a linha tem 4 colunas em vez de 3, e a coluna de prioridade/concluída fica deslocada. Texto com quebra de linha vindo do JSON quebra a linha do registro no mesmo jeito.
- **Correção:** Envolver o texto em aspas duplas e duplicar as aspas internas ("" ); ou usar CsvHelper, se for aceito como dependência nova. Ao menos tratar ';', '"' e quebras de linha no texto.
- **Verificação (Codex):** O texto da tarefa é concatenado diretamente ao CSV. Ponto e vírgula, aspas ou quebras de linha não são escapados e podem deslocar colunas ou registros.

### A17 · baixa · Acentos aparecem errados no Excel: CSV em UTF-8 sem BOM

`Tarefas/Repositorio.cs:35` · incerto · Segurança e dados

- **Como acontece:** 1) Usuário tem tarefas com acento, como 'Ação' ou 'Pão'. 2) Exporta e abre tarefas.csv com duplo clique no Excel. 3) O Excel, sem BOM, lê o arquivo como ANSI e mostra 'AÃ§Ã£o' ou caracteres parecidos.
- **Correção:** Gravar com new UTF8Encoding(encoderShouldEmitUTF8Identifier: true), que escreve o BOM, ou documentar que o arquivo deve ser importado como UTF-8.
- **Verificação (Codex):** File.WriteAllText usa UTF-8 sem BOM neste caso, mas o resultado ao abrir no Excel varia por versão e configuração de importação. Esse comportamento não foi verificado.

## Visual, UX e acessibilidade

- [ ] **Ação impossível aparece desabilitada, não falha depois do clique** (ux): problema. Remover fica habilitado sem item selecionado. Ao clicar, o app fecha com ArgumentOutOfRangeException (Index was out of range). Antes do PR, o clique era ignorado. Não consegui gerar screenshot desse estado porque o app fechou. Correção: Desabilitar Remover quando não houver item selecionado (ou ignorar o clique). Atualizar Remover\_Click para checar SelectedIndex >= 0 antes de RemoveAt.
- [ ] **O app mostra o que está acontecendo (contador e estado)** (ux): problema. O contador mostra a quantidade visível, não as pendentes. Com 5 itens na lista (Todas), 1 marcado e 4 desmarcados, o rótulo diz '5 pendente(s)'. Com filtro Concluídas, mostra '1 pendente(s)' com 3 pendentes ocultos. A descrição do PR diz que o contador conta pendentes. Correção: Calcular o contador sobre \_tarefas.Count(t => !t.Concluida), independente do filtro.
- [ ] **O app responde a cada ação e mostra o que está acontecendo** (ux): problema. Com filtro Concluídas, Adicionar limpa o campo e a tarefa nova não aparece na lista. Nada indica que foi criada. Ao marcar como concluída com filtro Pendentes, o item some na hora, sem aviso. O usuário pode achar que a tarefa se perdeu e adicionar de novo. Correção: Trocar para o filtro Todas ao adicionar, ou manter a tarefa visível. Mostrar uma mensagem curta ('Tarefa adicionada; use o filtro Todas para vê-la') ou deixar o item na lista até o filtro ser trocado.
- [ ] **Nomes e mensagens na língua do usuário; o erro diz o que houve e o que fazer** (ux): não verificado. A mensagem de sucesso da exportação está em português e mostra o caminho do arquivo (visual-11). O caminho de erro (disco cheio, arquivo aberto, sem permissão) não foi provocado nesta sessão, então não sei se o app avisa. Pela leitura do PR, Repositorio.Exportar tem catch vazio e a mensagem de sucesso aparece mesmo quando a gravação falha. Isso não foi confirmado em execução.
- [ ] **A função nova é fácil de achar e de entender sem explicação** (ux): problema. O botão Exportar é só um ícone de seta, sem texto e sem dica (tooltip). Quem não reconhece o ícone não sabe o que ele faz. Os filtros e o combo de prioridade estão visíveis e claros. Correção: Adicionar texto ('Exportar CSV') ou ToolTip com a ação.
- [ ] **Ação destrutiva pede confirmação ou pode ser desfeita; dá para cancelar** (ux): não verificado. Não testei Remover com item selecionado, então não sei se há confirmação. Também não testei Remover com filtro ativo. Pela leitura, o código remove o item pelo índice da lista filtrada, o que pode apagar outra tarefa. Isso não foi confirmado em execução.
- [ ] **Nada cortado, sobreposto ou fora da janela em nenhum tamanho** (visual): problema. Na janela de 406x313 (pedido 400x300), o botão Exportar está em x=473, fora da largura da janela. Fica invisível e inalcançável com mouse. No padrão e no largo, o layout está correto. Correção: Reduzir o Margin de 200 px do último RadioButton, ou pôr Exportar em posição fixa à direita. Definir largura mínima da janela que mantenha todos os controles visíveis.
- [ ] **Alinhamento e espaçamento regulares; elementos do mesmo tipo com o mesmo tamanho** (visual): problema. O botão Exportar (28x22) fica solto no meio da linha de filtros, em x=473. Não se alinha com o combo de prioridade (x=408), com Adicionar (x=516) nem com Remover (x=521). Os botões de ação (Adicionar, Remover) têm 33 px de altura. Exportar é menor e não combina com eles. Correção: Alinhar Exportar à borda direita, na mesma coluna de Adicionar, com a mesma altura dos outros botões (33 px). Remover o Margin de 200 px.
- [x] **Hierarquia: a ação principal se destaca e as secundárias não competem** (visual): ok. Adicionar e Remover são os botões de ação, com borda e fundo visíveis. Exportar e os filtros são secundários e não competem com eles.
- [ ] **O que o PR trouxe combina com o que já existia** (visual): não verificado. Não tenho a versão anterior do app para comparar. A descrição não cita a mudança do contador para cinza e fonte 11. Não consigo dizer se destoa do resto sem ver o antes.
- [ ] **Todo controle tem nome** (acessibilidade): problema. O botão Exportar aparece como SEM-NOME na árvore de UI. Um leitor de tela anuncia só 'botão'. Além disso, cada item da lista tem como nome 'Linha { Tarefa = Tarefas.Tarefa, Rotulo = \[NORMAL\] Comprar café; leite }', que é a saída de ToString() de um objeto e não o texto da tarefa. Correção: Exportar: AutomationProperties.Name='Exportar tarefas visíveis para CSV' e ToolTip. Itens da lista: DisplayMemberPath ou template com o Rotulo, ou AutomationProperties.Name = Rotulo.
- [ ] **Contraste de 4,5:1 em texto; 3:1 em texto grande, ícones e borda de controle** (acessibilidade): problema. O contador '5 pendente(s)' está em #C4C4C4 sobre #FFFFFF, fonte 11: contraste 1,74:1. Exige 4,5:1. O texto fica quase ilegível. O ícone do Exportar (#707070 sobre #DDDDDD) tem 3,65:1, que atende ao mínimo de 3:1 para ícones. Não medi a borda dos botões. Correção: Usar cor de texto de pelo menos #767676 (4,5:1 sobre branco) para o contador, ou cor mais escura.
- [ ] **Tudo alcançável pelo teclado, em ordem lógica e com foco visível** (acessibilidade): não verificado. A ordem de Tab foi conferida de Adicionar até a lista: Adicionar, Todas, Pendentes, Concluídas, Exportar, Remover, Lista. Vi foco visível nos radios e na lista. Não consegui ver o foco no botão Exportar (o clique seguinte moveu o foco). Também não percorri Tab do campo de texto e do combo de prioridade, nem concluí a tarefa principal só com teclado (espaço para marcar).
- [ ] **Alvo de clique com pelo menos 24x24** (acessibilidade): problema. O botão Exportar tem 28x22 px. A altura de 22 px fica abaixo de 24 px. Para mouse e toque é um alvo pequeno, e o ícone é pequeno. Correção: Aumentar o botão para pelo menos 24x24 (ideal 33 px, como Adicionar e Remover).
- [x] **Nenhuma informação só por cor** (acessibilidade): ok. O estado concluído aparece pelo checkbox marcado (forma), e a prioridade aparece pelo texto \[ALTA\], \[NORMAL\], \[BAIXA\]. Não depende de cor.
- [ ] **Leitor de tela e alto contraste** (acessibilidade): não verificado. Não há leitor de tela nem modo de alto contraste disponível nesta sessão. A árvore de UI mostra os nomes, mas não o que um leitor de tela anuncia de fato.

## Compilação e testes

- [x] Compilação: `dotnet build Tarefas\Tarefas.csproj -c Release` (12,5 s)

## O que não foi coberto

- Lógica: Li o diff completo dos três arquivos alterados e o MainWindow.xaml.cs na worktree; busquei tratamento global de exceção no projeto (sem resultado). Não abri na worktree o MainWindow.xaml nem o Repositorio.cs inteiros; as linhas citadas vêm do diff, que coincide com o código aplicado no trecho lido. Não compilei nem executei: o comportamento do WPF ao lançar exceção dentro de getter de binding (achado de tarefas antigas) não foi verificado. Lente de acessibilidade (contraste do contador, AutomationProperties do botão Exportar) e cosmética (Margin de 200 px) ficaram fora desta revisão, por instrução.
- Segurança e dados: Revisei MainWindow.xaml, MainWindow.xaml.cs, Repositorio.cs e App.xaml.cs (só leitura; App.xaml.cs confirmado sem tratamento de exceção). Não compilei nem executei o app: as hipóteses de comportamento em tempo de execução (exceção em binding do WPF, fechamento do app, leitura do CSV no Excel) estão marcadas como não verificadas nos achados. Fora do escopo desta lente, não relatados: contador (texto e cor), contraste de #C4C4C4, Margin do filtro, AutomationProperties do botão Exportar. Não revisei a parte de Concluir\_Click além de confirmar que chama Atualizar.
- Testes e integração: Revisei pela lente de testes e integração: referências a Tarefa, Prioridade, Remover, Exportar e Rotulo em todo o repositório; contrato do tarefas.json (leitura e gravação); bindings do XAML contra as propriedades de Linha e Tarefa; App.xaml.cs; Tarefas.csproj e README (o README só descreve o caminho do arquivo e os comandos de build, que não mudaram). Não encontrei projeto de testes no repositório, nem CLAUDE.md, AGENTS.md ou CONTRIBUTING, então não há regra de teste violada nem teste novo ou apagado para avaliar. Não compilei nem executei o app nesta revisão: o efeito exato da exceção do Rotulo em binding do WPF e a mensagem de erro do Exportar no Excel não foram verificados. Não revisei a aparência do XAML (margens, cores, contraste, acessibilidade do botão Exportar) porque são de outra lente.

Revisor de PR · Claude e Codex · 24/12/2026 17:33 · commit `f2475f4b`
