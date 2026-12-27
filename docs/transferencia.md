# Transferência para o GitHub corporativo

Roteiro para um agente de IA levar este projeto da conta pessoal para o GitHub da empresa. Ele traz tudo o que o agente precisa saber. As respostas e o andamento ficam aqui, para uma conversa nova continuar de onde a anterior parou.

## Para a pessoa

1. No computador da empresa, baixe com o Git, e não em ZIP, que vem sem histórico:

   ```
   git clone https://github.com/Xx-JadirJr-xX/Frontend-CLI.git dev-workstation
   ```

2. Abra o agente dentro da pasta `dev-workstation` e cole:

   > Leia o AGENTS.md e o docs/transferencia.md inteiros e execute a transferência a partir da primeira etapa não concluída. Siga as regras do roteiro, pergunte o que faltar em Respostas e pare onde ele manda parar.

3. Em outra conversa, na mesma pasta, cole o mesmo texto.

## Regras para o agente

1. **Leia antes de agir.** Leia também a [arquitetura](arquitetura.md) e os [testes](testes.md). Se o que encontrar for diferente do que está aqui, diga e pergunte.
2. **Nada vai para a conta pessoal.** `Xx-JadirJr-xX/Frontend-CLI` é público. Dele só se lê: nenhum push, issue, comentário ou versão.
3. **Peça um sim** antes de criar repositório, enviar para o remoto, publicar versão, mudar regras ou integrar uma PR. Diga exatamente o que será feito e onde.
4. **Não decida pela empresa.** O que está em Respostas é da pessoa. Sem resposta, pergunte. Não suponha.
5. **Só transfira.** Nenhuma função nova, atualização de biblioteca ou arrumação. O que achar de errado, liste no fim.
6. **Não contorne.** Um teste que falha não é pulado nem apagado, e nenhuma proteção é desligada. Mostre o erro e a causa provável.
7. **Nenhum segredo** em arquivo, commit ou conversa. O login do `gh` e do npm é feito pela pessoa.
8. **Não rode `npm run test:live`**: ele gasta a conta da pessoa nas IAs.
9. **Não mude** o `appId` `br.iadesktop.app`, o nome Dev Workstation, nem os nomes das pastas em `tools`. Deles dependem as atualizações e os dados de quem já usa.
10. **Registre.** Ao concluir uma etapa, marque-a em Andamento com a data e o que foi conferido. Só marque o que rodou de verdade.

## Respostas

O agente pergunta o que estiver vazio, de uma vez só, e preenche. Só preencha na cópia corporativa: a pessoal é pública.

| Pergunta | Resposta |
|---|---|
| A empresa autorizou receber este código? Quem? O projeto nasceu em uma conta pessoal e não tem licença | |
| Endereço do repositório novo (`dono/nome`) e, se não for github.com, o do servidor | |
| Ele já existe, vazio, ou o agente pode criá-lo, privado? | |
| O histórico pode ir? Ele traz o nome do autor e um e-mail pessoal em alguns commits | |
| Nome e e-mail para os commits novos | |
| E-mail do time, que aparece no pacote do Ubuntu | |
| Pessoa ou grupo que aprova as PRs | |
| O CI usa as máquinas do GitHub ou da empresa? Quais nomes, para Windows, Ubuntu 22.04 e o Ubuntu mais novo? | |
| Há espelho do npm? Os computadores e o CI alcançam github.com? | |
| A distribuição do FFmpeg (GPL 3) foi aceita? | |
| A empresa permite revisar as PRs com IA? Qual? | |

Sem a primeira resposta, o agente não passa da etapa 1.

## Andamento

- [ ] Etapa 1: conferir o ponto de partida
- [ ] Etapa 2: copiar para o repositório novo
- [ ] Etapa 3: trocar o que aponta para a conta pessoal
- [ ] Etapa 4: fazer o CI passar
- [ ] Etapa 5: proteger a `main`
- [ ] Etapa 6: publicar e virar a chave

Anotações:

## Etapa 1: conferir o ponto de partida

1. Rode `git status`, `git remote -v`, `git log -1` e `gh auth status`. A pasta precisa estar limpa, na `main` e com histórico.
2. Confira os requisitos: Windows 10 ou 11 ou Ubuntu 22.04 ou mais novo, Node 24 e Git. No Ubuntu, também os pacotes do [README](../README.md#desenvolvimento).
3. Preencha Respostas com a pessoa.
4. Procure segredos no histórico com a ferramenta da empresa, como o `gitleaks`. Uma busca simples, em 26/12/2026, não achou nada. Se achar algo, **pare**, sem mostrar o valor.
5. Rode `npm install`, `npm run check` e `npm run e2e`. O último abre janelas. Guarde o resultado: é com ele que as próximas etapas se comparam.

**Se a rede bloquear:** o npm vem de `registry.npmjs.org`, e o Electron e o FFmpeg (119 MB), do GitHub. Use os espelhos da empresa. O endereço do FFmpeg está em `SOURCE.url`, em `tools/video/scripts/ffmpeg.mjs`: pode mudar, mas o SHA-256 não.

**Pronta quando:** as respostas estão completas e os testes passam, ou a pessoa aceitou seguir com uma falha conhecida e anotada.

## Etapa 2: copiar para o repositório novo

O repositório novo precisa estar privado e vazio, sem README.

1. Configure a identidade, só nesta pasta: `git config user.name` e `git config user.email`.
2. Troque os remotos. O pessoal fica sem endereço de envio:

   ```
   git remote rename origin pessoal
   git remote set-url --push pessoal bloqueado
   git remote add origin <endereço-novo>
   ```

3. Se Respostas ou Andamento já tiverem mudanças sem commit, guarde-as com `git stash -u`. Elas entram na etapa 3.
4. Com o sim da pessoa, envie a `main` e as tags que continuam:

   ```
   git push -u origin main
   git push origin "refs/tags/v0.*:refs/tags/v0.*" refs/tags/ffmpeg-9.1-codigo-fonte
   ```

   Os outros branches são de entregas anteriores. As tags `catalogo` e `<ferramenta>-v…` só servem às workstations 0.3 e 0.4, que as buscam na conta pessoal.

**Se o histórico não puder ir:** em vez do passo 4, crie um commit único com `git switch --orphan inicial` e `git restore --source main --staged --worktree .`, anotando o commit de origem na mensagem. Envie-o com `git push origin inicial:main`, sem as tags. Depois renomeie os branches locais, para `main` ser o novo.

**Pronta quando:** `git ls-remote origin refs/heads/main` mostra o mesmo commit que a `main` local.

## Etapa 3: trocar o que aponta para a conta pessoal

Trabalhe no branch `chore/transferencia`. Recupere com `git stash pop` o que guardou.

| Onde | O que fazer |
|---|---|
| `README.md` | Trocar os endereços das versões e dos builds. Rever "Não é preciso ter conta no GitHub", que deixa de valer em um repositório privado |
| `workstation/package.json` | Trocar `homepage` |
| `electron-builder.yml` | Pôr em `maintainer` o e-mail do time |
| `tools/video/scripts/ffmpeg.mjs`, `tools/video/README.md` e `tools/video/PLANO.md` | Trocar o endereço da cópia do código-fonte do FFmpeg, depois do passo abaixo |
| `docs/situacao.md` | Trocar o link da versão pública. Tirar os links das PRs, mantendo os números: elas não vão para o repositório novo |
| `docs/decisoes.md` | Ajustar a revisão por IA ao que está em Respostas. A aprovação de uma pessoa passa a ser obrigatória |
| `docs/nova-ferramenta.md`, parte Publicar | Dizer que as versões `catalogo` e `<ferramenta>-v…` ficaram na conta pessoal |
| `.github/CODEOWNERS` | Criar, com quem aprova para `*` |
| `.npmrc` | Só se houver espelho, e sem token |

**Código-fonte do FFmpeg.** O FFmpeg vai no programa do Windows, e a licença pede que quem o recebe consiga o código-fonte. Copie a versão, com o sim da pessoa, em uma pasta temporária fora do projeto:

```
gh release download ffmpeg-9.1-codigo-fonte --repo Xx-JadirJr-xX/Frontend-CLI --dir <pasta-temporária>
gh release create ffmpeg-9.1-codigo-fonte --repo <dono/nome> --prerelease --title "Código-fonte do FFmpeg 9.1" --notes "Cópia do código-fonte do FFmpeg que vai no programa" <arquivos>
```

Quem receber o programa precisa ter acesso a esse endereço. Se ele for também para fora da empresa, pare e pergunte.

Para achar o que faltou:

```
git grep -nIi "JadirJr\|@gmail"
```

**Pronta quando:** essa busca só acha este arquivo, e `npm run check` e `npm run e2e` dão o mesmo resultado da etapa 1.

## Etapa 4: fazer o CI passar

O `.github/workflows/build.yml` não usa nenhum segredo e deve servir quase como está.

1. Confira se o Actions está ligado e se a empresa permite as `actions/*` que ele usa.
2. Com máquinas da empresa, troque os nomes em `runs-on` e na `matrix`. As de Windows precisam de uma sessão com área de trabalho, porque os roteiros abrem janelas. As de Ubuntu precisam de `sudo` e devem ser descartáveis, porque `.github/actions/ubuntu` relaxa uma proteção do sistema.
3. Com o sim da pessoa, envie o branch e abra a PR. Diga nela o que mudou, o que foi testado e o que não foi.
4. Se algo falhar, leia o log e corrija a causa. Um roteiro que falha às vezes pode ser rodado de novo uma vez, e isso é anotado.
5. Diga quantos minutos a execução gastou: em um repositório privado eles são cobrados, e os de Windows custam mais.

**Pronta quando:** todos os jobs passaram e a PR foi aprovada e integrada por uma pessoa.

## Etapa 5: proteger a `main`

Com o sim da pessoa, e permissão de administrador, crie uma regra para a `main`:

- Mudanças só por PR, com uma aprovação e a do `CODEOWNERS`
- Todos os jobs do `build.yml` obrigatórios, com os nomes que aparecem na PR
- Sem `push --force` e sem apagar o branch

Ligue também a busca de segredos e os alertas de dependências, se a empresa os tiver. Se faltar permissão, entregue esta lista pronta para o administrador.

**Pronta quando:** a regra aparece ativa na página do repositório, e uma PR sem aprovação não pode ser integrada.

## Etapa 6: publicar e virar a chave

1. Em uma PR, suba a versão em `workstation/package.json` para a próxima correção, como 0.5.1.
2. Depois de integrada, baixe do build da `main` os arquivos `Dev-Workstation`, calcule o SHA-256 deles em `SHA256.txt` e, com o sim da pessoa, publique a versão `v0.5.1`. Nunca publique um arquivo feito no computador de alguém.
3. Peça à pessoa que instale essa versão sobre uma 0.5.0 e confira se as conversas e configurações continuam. O agente não marca isso por ela.
4. Em uma última PR, marque a etapa 2 do [roadmap](roadmap.md), tire do `AGENTS.md` a linha sobre a transferência e atualize a [situação](situacao.md).
5. Rode `git remote remove pessoal`.
6. Lembre a pessoa de arquivar o repositório pessoal. Arquivado, ele continua público. Torná-lo privado ou apagá-lo derruba os downloads das workstations 0.3 e 0.4.

**Pronta quando:** a versão nova está publicada, foi instalada por uma pessoa, e só o repositório corporativo recebe mudanças.

## Relatório final

O agente termina com: endereço do repositório, da versão e da última execução do CI, o que foi mudado, o que não foi testado, o que ficou para a pessoa ou o administrador e os problemas achados que não eram da transferência.

## Regras do dia a dia, depois da mudança

- **Branches** curtos, um por assunto: `feat/…`, `fix/…`, `docs/…`. Apagados depois de integrados.
- **PRs** de um assunto só, dizendo o que não foi testado. Quem envia o código responde por ele, mesmo escrito por uma IA.
- **Mudanças em `platform`** afetam todas as ferramentas e pedem mais cuidado na revisão.
- **Versões** no formato `MAIOR.MENOR.CORREÇÃO`, uma para o programa todo, com a tag `vX.Y.Z` e só com arquivos do CI da `main`.
- **Dependências** novas entram com o motivo e a licença. Atualizações vão em PR separada.
- **Acessos** pelo grupo do time. Publicar é permissão de poucos.
