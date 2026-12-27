# Criar cenários de teste

Escreva cenários que outra pessoa conseguiria executar no app sem ter lido o código.

## Cobertura

Monte a lista nesta ordem, parando no limite pedido:

1. `smoke`: o app abre e a tela principal funciona.
2. `function`: um cenário para cada comportamento que o PR muda ou promete.
3. `error`: entrada inválida, ação sem seleção, falha de gravação, cancelamento.
4. `edge`: vazio, muitos itens, texto longo, acento, símbolo, repetição, combinação de recursos novos.
5. `data`: persistência ao reabrir e dados criados pela versão anterior.
6. `regression`: o que já existia ao redor da mudança e pode ter quebrado.
7. `interface`: janela pequena, teclado, estados e mensagens.

Transforme cada risco do entendimento e cada achado que dê para observar na tela em um cenário, mas **não
escreva no cenário que se espera um defeito**. O resultado esperado é sempre o comportamento correto.

## Forma

- Um objetivo por cenário. Independente dos outros: cada um começa com o app fechado e sem dados.
- Passos concretos: o que clicar, que texto digitar.
- Quem executa só alcança o app testado e a pasta de dados dele (`%APPDATA%` e `%LOCALAPPDATA%`), onde pode
  ler, criar e trocar arquivos. Não use PowerShell, Explorador, planilha, navegador nem outro programa.
- O app abre em um perfil vazio: sem contas, sem login e sem as ferramentas externas do usuário configuradas
  (Claude, Codex, Git com senha, nuvem). Não crie cenário que dependa disso, nem espere controle que só aparece
  depois disso. Leia no código a condição que mostra cada controle antes de escrever o esperado.
- Se o cenário precisa de dados prontos (projeto, documento, lista), leia no código onde e como o app grava e
  escreva em `before` o caminho e o conteúdo exatos. "Prepare um projeto que falhe" não serve: sem uma
  receita concreta, troque o cenário por outro.
- Confira se cada passo é possível com as pré-condições escritas.
- Arquivo exportado se confere pelo conteúdo exato, não abrindo em outro programa.
- Para simular gravação que falha, crie uma pasta com o nome do arquivo de destino: grave
  `Roaming/App/saida.csv/bloqueio.txt` antes de exportar para `saida.csv`.
- `expected` observável: o que aparece, onde, com que valor. "Funciona corretamente" não serve.
- `before`: dados que precisam existir antes. Quem executa pode criar arquivos na pasta de dados do
  app com ele fechado; informe caminho e conteúdo exatos.
- `priority`: `high` ou `critical` só quando a falha impede o uso ou perde dados.
- `kind`: `ui` para o que se executa no app; `tests` para o que só os testes automatizados do projeto cobrem.
