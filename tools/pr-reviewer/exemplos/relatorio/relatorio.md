# Revisão: tarefas-demo (prioridade-e-exportacao)

**Prioridade, filtro e exportação para CSV**

## Veredito: Reprovar

- A01 (crítica): Remover pode apagar outra tarefa sem aviso
- A28 (alta): Clicar em Remover sem seleção lança uma exceção
- C02 falhou: Remover a tarefa selecionada no filtro Pendentes
- ux: Proteção, cancelamento ou desfazer em ações destrutivas
- Há mais 18 pontos de menor gravidade no relatório.

## O que o PR faz

O PR adiciona prioridades, filtros e exportação para CSV à lista de tarefas. O contador passa a exibir a quantidade de itens visíveis. Com um filtro ativo, o botão Remover pode excluir outra tarefa e gravar a exclusão no arquivo de dados.

## Cenários de teste (1 de 3 passaram)

- [x] **C01 Abrir a janela principal e adicionar a primeira tarefa**: passou (prioridade alta)
  - [x] Abra o aplicativo Tarefas.
  - [x] Confira o filtro selecionado, a prioridade inicial e o contador no rodapé.
  - [x] Digite Comprar pão no campo Nova tarefa e clique em Adicionar.
  - Esperado: A janela Tarefas abre com o filtro Todas selecionado, a prioridade Normal e o contador em “0 pendente(s)”. Após adicionar, a lista mostra “\[NORMAL\] Comprar pão” com a caixa desmarcada, e o rodapé mostra “1 pendente(s)”.
  - Observado: O aplicativo abriu com a lista vazia, o filtro Todas selecionado, a prioridade Normal e o rodapé em “0 pendente(s)”. Após adicionar a tarefa, a captura c01-02-primeira-tarefa-adicionada.png mostrou “\[NORMAL\] Comprar pão” com a caixa desmarcada e o rodapé em “1 pendente(s)”.
- [ ] **C02 Remover a tarefa selecionada no filtro Pendentes**: falhou (prioridade crítica)
  - [x] Abra Tarefas. Escolha Alta, digite A e clique em Adicionar.
  - [x] Escolha Baixa, digite B e clique em Adicionar.
  - [x] No filtro Todas, marque a caixa da tarefa A como concluída.
  - [x] Clique no filtro Pendentes. Clique na linha de B fora da caixa de conclusão e confira se a linha ficou selecionada.
  - [ ] Clique em Remover e confira a lista e o contador. → \[BAIXA\] B permaneceu desmarcada e o rodapé mostrou 1 pendente(s).
  - [ ] Feche e reabra o aplicativo. Clique em Todas e confira qual tarefa restou. → Após reabrir, Todas mostrou apenas \[BAIXA\] B desmarcada e 1 pendente(s).
  - Esperado: Antes da remoção, Pendentes mostra apenas “\[BAIXA\] B” desmarcada. Após remover B, a lista fica vazia e o rodapé mostra “0 pendente(s)”. Ao reabrir, Todas mostra apenas “\[ALTA\] A” com a caixa marcada e o rodapé mostra “0 pendente(s)”.
  - Observado: Nas duas tentativas, clicar em Remover com B selecionada no filtro Pendentes manteve B na lista e o rodapé mostrou “1 pendente(s)”. Ao reabrir e clicar em Todas, só B apareceu, desmarcada. A tarefa concluída A desapareceu. As capturas c02-04-repeticao-apos-remover.png e c02-05-repeticao-apos-reabrir.png mostram o resultado da repetição.
- [ ] **C03 Informar falha ao gravar o CSV em um destino ocupado**: falhou (prioridade média)
  - [x] Abra Tarefas, digite Comprar pão e clique em Adicionar.
  - [x] Clique no botão de seta ao lado de Concluídas.
  - [ ] Leia e feche a mensagem exibida. Confira a lista e o conteúdo de %APPDATA%\\Tarefas\\tarefas.csv\\bloqueio.txt. → Nas duas tentativas, a caixa informou sucesso. Após fechá-la, \[NORMAL\] Comprar pão continuou na lista e tarefas.csv continuou sendo uma pasta com bloqueio.txt contendo exatamente bloqueio (8 bytes).
  - Esperado: Uma caixa de mensagem informa que não foi possível gravar %APPDATA%\\Tarefas\\tarefas.csv. Após fechar a mensagem, a lista ainda mostra “\[NORMAL\] Comprar pão”. O destino continua sendo uma pasta e bloqueio.txt contém exatamente bloqueio, sem quebra de linha.
  - Observado: Nas duas tentativas, a caixa informou “Exportado com sucesso” para o caminho ocupado pela pasta tarefas.csv. Depois de fechar a caixa, a lista ainda mostrava “\[NORMAL\] Comprar pão”. A pasta continuava no lugar e bloqueio.txt continha exatamente “bloqueio”, com 8 bytes e sem quebra de linha. As capturas c03-02-mensagem-exportacao.png e c03-04-mensagem-exportacao-repetida.png mostram a mensagem.

## Achados no código

### A01 · crítica · Remover pode apagar outra tarefa sem aviso

`Tarefas/MainWindow.xaml.cs:43` · confirmado · Falhas silenciosas, Lógica, Segurança e dados, Interface, Testes e integração

- **Como acontece:** Crie as tarefas A e B, nessa ordem, e conclua A. No filtro Pendentes, selecione B e clique em Remover. A é apagada do arquivo de tarefas. B continua visível e o app não avisa que apagou a tarefa oculta.
- **Correção:** Confira se \`Lista.SelectedItem\` é uma \`Linha\` e remova da lista completa a tarefa referenciada por \`Linha.Tarefa\`.
- **Verificação (Codex (outra sessão)):** Com A concluída antes de B, o filtro Pendentes mostra B na posição 0. O novo manipulador usa essa posição na lista completa, remove A e grava a exclusão no JSON. B continua visível e a janela não avisa que apagou A.

### A28 · alta · Clicar em Remover sem seleção lança uma exceção

`Tarefas/MainWindow.xaml.cs:43` · confirmado · Testes e integração, Falhas silenciosas, Lógica, Interface

- **Como acontece:** Abra o aplicativo e clique em Remover sem selecionar uma tarefa. O botão chama o manipulador com SelectedIndex igual a -1, o que pode encerrar o aplicativo.
- **Correção:** Restaure a verificação de seleção no manipulador. Retorne quando Lista.SelectedItem não for uma Linha.
- **Verificação (Codex (outra sessão)):** O código anterior retornava sem seleção. Agora, Remover permanece habilitado e chama \`RemoveAt(-1)\`, que lança \`ArgumentOutOfRangeException\`. O manipulador e a classe \`App\` não registram tratamento para essa falha. O encerramento não foi testado em execução.

### A03 · média · A exportação informa sucesso mesmo quando a gravação falha

`Tarefas/Repositorio.cs:29` · confirmado · Falhas silenciosas, Lógica, Segurança e dados, Interface, Testes e integração

- **Como acontece:** Se outro programa bloquear a gravação de \`tarefas.csv\`, clique na seta de exportação. A janela informa sucesso e aponta para o CSV antigo. Se a primeira exportação falhar por falta de permissão, o caminho anunciado pode nem conter um arquivo.
- **Correção:** Faça a falha chegar ao manipulador e exiba uma mensagem com o destino e a causa. Grave em um arquivo temporário na mesma pasta e substitua o destino após concluir a escrita. Só então confirme o sucesso.
- **Verificação (Codex (outra sessão)):** O novo exportador ignora a exceção de escrita e devolve o caminho. A janela anuncia sucesso mesmo se o CSV estiver ausente ou ainda contiver dados antigos. Como a escrita ocorre no próprio destino, uma falha após o truncamento também pode deixar o CSV incompleto.

### A04 · média · Tarefas antigas podem aparecer sem texto e sem aviso

`Tarefas/MainWindow.xaml.cs:6` · confirmado · Falhas silenciosas, Lógica, Segurança e dados, Interface, Testes e integração

- **Como acontece:** Abra o app com um arquivo de tarefas criado antes do PR, cujos registros não têm o campo \`Prioridade\`. Ao tentar montar o rótulo desses itens, o binding encontra uma exceção e o texto pode ficar em branco, sem uma mensagem da janela.
- **Correção:** Inicialize \`Prioridade\` com \`Normal\` e normalize valores nulos na leitura, para que tarefas antigas exibam o rótulo completo.
- **Verificação (Codex (outra sessão)):** O JSON antigo deixa a nova propriedade \`Prioridade\` nula. Quando o binding lê \`Rotulo\`, \`ToUpper()\` lança \`NullReferenceException\` antes de devolver o texto. A caixa de seleção pode ficar sem rótulo e a janela não mostra um aviso. A apresentação exata não foi verificada em execução.

### A05 · média · Trocar o filtro pode causar um erro de gravação sem mensagem

`Tarefas/MainWindow.xaml.cs:49` · confirmado · Falhas silenciosas

- **Como acontece:** Com o app aberto, se outro processo bloquear a escrita em \`tarefas.json\`, selecione Pendentes. Mesmo sem editar nenhuma tarefa, a troca de filtro tenta regravar o arquivo e pode lançar uma exceção sem explicar o problema na janela.
- **Correção:** Separe a atualização da lista da gravação. Use apenas a atualização visual ao trocar de filtro e informe falhas de gravação nas ações que alteram tarefas.
- **Verificação (Codex (outra sessão)):** Com a janela carregada, o novo evento do filtro chama \`Atualizar\`, que regrava \`tarefas.json\` mesmo sem edição. Se outro processo impedir a escrita, a exceção sai do manipulador sem uma mensagem específica na janela.

### A16 · média · Ponto e vírgula no nome desloca as colunas do CSV

`Tarefas/Repositorio.cs:32` · confirmado · Segurança e dados, Falhas silenciosas, Lógica, Testes e integração

- **Como acontece:** Crie a tarefa \`Comprar pão; leite\` com prioridade Normal e exporte. Ao importar com \`;\` como separador, a linha tem quatro campos. \` leite\` ocupa a coluna de prioridade.
- **Correção:** Escreva os campos com regras de CSV para o separador \`;\`. Coloque entre aspas os campos com separador, aspas ou quebras de linha e duplique as aspas internas.
- **Verificação (Codex (outra sessão)):** O novo exportador grava o título sem delimitar nem escapar o campo. Um ponto e vírgula cria uma coluna extra. Aspas e quebras de linha presentes no texto também seguem sem tratamento.

### A17 · média · Planilhas podem interpretar o nome da tarefa como fórmula

`Tarefas/Repositorio.cs:33` · confirmado · Segurança e dados

- **Como acontece:** Cadastre uma tarefa com o texto \`=1+1\`, exporte e abra o CSV em uma planilha que avalie fórmulas durante a importação. A célula pode mostrar \`2\` em vez do texto da tarefa.
- **Correção:** Neutralize os prefixos reconhecidos como fórmula nos campos de texto antes de aplicar o escape de CSV e valide o resultado nos importadores que o app pretende suportar.
- **Verificação (Codex (outra sessão)):** O novo exportador grava o início do título sem neutralizar fórmulas. Se o importador avaliar fórmulas nessa coluna, a célula pode exibir o resultado do cálculo em vez do título. Nenhuma planilha específica foi testada.

### A24 · média · O leitor de tela não recebe o nome da ação de exportar

`Tarefas/MainWindow.xaml:17` · confirmado · Interface

- **Como acontece:** Navegue até o botão de seta com Tab e um leitor de tela. O controle não fornece um rótulo que identifique a ação de exportar para CSV.
- **Correção:** Use o texto visível “Exportar CSV”. Se o botão mantiver só o ícone, defina AutomationProperties.Name e ToolTip com esse rótulo.
- **Verificação (Codex (outra sessão)):** O novo botão contém apenas um desenho e não declara um nome de automação. O \`x:Name\` pode servir de identificador de automação, mas não fornece o nome acessível da ação. O anúncio de um leitor de tela específico não foi testado.

### A25 · média · O contador fica difícil de ler sobre fundo claro

`Tarefas/MainWindow.xaml:23` · confirmado · Interface

- **Como acontece:** Leia o total de pendências com a janela sobre fundo branco. O texto pequeno fica com contraste insuficiente.
- **Correção:** Use a cor de texto do tema e mantenha contraste de pelo menos 4,5:1 com o fundo.
- **Verificação (Codex (outra sessão)):** O PR fixa o contador em tamanho 11 e cinza \`#C4C4C4\`. Sobre branco, a razão de contraste é cerca de 1,74 para 1, abaixo de 4,5 para 1 para texto pequeno.

### A32 · média · O contador inclui tarefas concluídas entre as pendentes

`Tarefas/MainWindow.xaml.cs:28` · confirmado · Testes e integração, Lógica, Interface

- **Como acontece:** Com uma tarefa pendente e uma concluída, o filtro Todas mostra 2 pendente(s). O filtro Concluídas mostra 1 pendente(s), mesmo exibindo só a tarefa concluída.
- **Correção:** Calcule o total de pendentes a partir de \_tarefas, sem depender do filtro ativo.
- **Verificação (Codex (outra sessão)):** O PR substitui a contagem de tarefas abertas pela quantidade de linhas visíveis e mantém o rótulo de pendentes. Com uma aberta e uma concluída, Todas informa duas pendentes e Concluídas apresenta a tarefa concluída como uma pendente.

### A18 · baixa · Nova exportação sobrescreve a anterior sem aviso

`Tarefas/Repositorio.cs:27` · confirmado · Segurança e dados

- **Como acontece:** Exporte Todas e depois exporte Pendentes. A segunda exportação substitui o CSV completo pelo subconjunto pendente sem pedir confirmação.
- **Correção:** Permita escolher o destino e peça confirmação antes de substituir um arquivo existente.
- **Verificação (Codex (outra sessão)):** O novo botão escreve sempre no mesmo CSV e substitui seu conteúdo sem aviso prévio. Exportar Pendentes depois de Todas deixa apenas as pendentes no CSV. A lista original continua disponível para gerar outra exportação.

### A23 · baixa · O botão de exportação fica cortado em janela estreita

`Tarefas/MainWindow.xaml:13` · confirmado · Interface

- **Como acontece:** Reduza a janela à largura mínima de 420 unidades. A margem depois de Concluídas empurra o botão de exportação para além da largura disponível.
- **Correção:** Remova a margem fixa de 200 e use um layout que permita mover a exportação para outra linha quando faltar espaço.
- **Verificação (Codex (outra sessão)):** Na largura mínima de 420 unidades, sobram no máximo 388 dentro das margens externas. As margens da faixa e o botão reservam 260 unidades, deixando apenas 128 para os três controles com seus rótulos. A faixa horizontal não quebra linha nem oferece rolagem, o que corta o botão em uma janela estreita. O grau de corte não foi medido em execução.

## Visual, UX e acessibilidade

- [ ] **Alinhamento, espaçamento e tamanho de elementos equivalentes** (visual): problema. Os dois primeiros filtros têm margem de 16 px. Depois de Concluídas, a margem fixa de 200 px deixa o botão de exportação isolado na mesma linha. A distância se mantém na janela larga. Correção: Use espaçamento regular entre filtros e alinhe a exportação em uma coluna própria.
- [x] **Hierarquia entre ações principais e secundárias** (visual): ok. Adicionar tem rótulo e fica junto do campo de entrada. Remover fica no rodapé e o botão de exportação tem menos destaque.
- [ ] **Conteúdo visível sem cortes ou sobreposições nos tamanhos testados** (visual): problema. Ao pedir 400×300, a janela ficou no menor tamanho efetivo de 406×313. O botão Exportar desapareceu por completo, impedindo o acionamento pelo mouse nesse tamanho. Ele aparece no tamanho padrão e no largo. Correção: Use um layout que mantenha a exportação visível na largura mínima. Permita mover o botão para outra linha quando faltar espaço.
- [x] **Coerência com o visual existente** (visual): ok. O seletor de prioridade e os filtros usam os controles padrão do WPF, com a mesma tipografia da janela. A comparação com o XAML de main confirma a continuidade desse estilo.
- [ ] **Resposta às ações e indicação do estado atual** (ux): problema. Em Todas, o contador mostrou 2 pendentes com apenas uma tarefa desmarcada. Em Concluídas, mostrou 1 pendente para a única tarefa exibida, que estava marcada. Tarefas/MainWindow.xaml.cs:31 conta os itens visíveis. Correção: Calcule o total de tarefas pendentes pelo estado de conclusão em toda a lista.
- [ ] **Idioma dos textos e orientação em caso de erro** (ux): problema. A mensagem de exportação aparece em português. A leitura de Tarefas/Repositorio.cs:35 e Tarefas/MainWindow.xaml.cs:57 mostra que uma falha de gravação também leva à mensagem de sucesso. O estado de falha não foi reproduzido. Correção: Mostre sucesso só após gravar o CSV. Em caso de falha, explique o motivo e indique como tentar de novo ou escolher outro destino.
- [ ] **Proteção, cancelamento ou desfazer em ações destrutivas** (ux): problema. Selecionei Enviar relatório em Concluídas e acionei Remover. O app apagou Revisar orçamento, que estava oculta pelo filtro. A exclusão ocorreu sem confirmação nem opção de desfazer. Ao reabrir o app, a tarefa continuou ausente. Correção: Exclua a tarefa associada ao item selecionado. Mostre o nome da tarefa em uma confirmação com opção de cancelar ou ofereça desfazer.
- [ ] **Ações indisponíveis ficam desabilitadas** (ux): problema. Remover ficou habilitado com a lista vazia. Ao clicar, o app fechou. O status registrou uma ArgumentOutOfRangeException, compatível com a tentativa de remover pelo índice de uma seleção inexistente em Tarefas/MainWindow.xaml.cs:45. Correção: Desabilite Remover sem seleção e valide o item selecionado no manipulador.
- [ ] **Descoberta e compreensão da função nova** (ux): problema. A exportação aparece como uma seta sem texto. Antes de acionar o botão, a tela não indica que ele gera um CSV com as tarefas do filtro atual. Correção: Use o rótulo visível Exportar CSV e indique que o arquivo inclui as tarefas visíveis.
- [ ] **Nome acessível dos controles** (acessibilidade): problema. A árvore mostrou o botão de exportação como SEM-NOME. O ícone é o único conteúdo declarado no botão em Tarefas/MainWindow.xaml:17. Correção: Dê ao botão o nome acessível Exportar CSV, de preferência com um rótulo visível correspondente.
- [ ] **Contraste de textos, ícones e bordas** (acessibilidade): problema. O contador mede 1,74:1, abaixo do mínimo de 4,5:1 para seu texto. O ícone de exportação mede 3,65:1, acima do mínimo de 3:1. Bordas, controles desabilitados e modo de alto contraste não foram verificados. Correção: Escureça o texto do contador até atingir pelo menos 4,5:1 sobre o fundo.
- [ ] **Acesso por teclado, ordem lógica e foco visível** (acessibilidade): problema. No tamanho padrão, criei tarefas, marquei uma como concluída, filtrei e abri a mensagem de exportação só pelo teclado. A ordem inicial de Tab começa em Adicionar, passa por Prioridade e chega por último ao campo Nova tarefa, invertendo o fluxo visual do formulário. A lista e o filtro exibiram indicação de foco. Correção: Ordene o foco em Nova tarefa, Prioridade e Adicionar. Preserve a indicação visível de foco.
- [ ] **Alvos de clique de pelo menos 24×24** (acessibilidade): problema. Na escala de 100%, a árvore mostrou o botão Exportar com 28×22 px, os filtros com 17 px de altura e as caixas de seleção das tarefas com 17 a 18 px de altura. Correção: Amplie a área clicável desses controles para pelo menos 24×24 px.
- [x] **Informações identificáveis sem depender de cor** (acessibilidade): ok. A prioridade aparece escrita no rótulo da tarefa. A conclusão é indicada por uma marca na caixa de seleção e o filtro ativo por um ponto no botão de opção.

## Compilação e testes

- [x] Compilação: `dotnet build Tarefas\Tarefas.csproj -c Release` (2,7 s)

Revisor de PR · Codex · 24/12/2026 17:01 · commit `f2475f4b`
