# Roadmap

Atualizado em 27/12/2026. A situação de hoje está em [Situação do projeto](situacao.md), e o roteiro da mudança de Git, em [Transferência](transferencia.md).

O roadmap tem etapas, e não datas. Uma etapa só começa quando a anterior cumpre o **pronto quando**. A ordem das ideias dentro das etapas 4 e 5 é uma proposta, a confirmar com quem usa.

## Onde estamos

A versão 0.5.0 está publicada, com sete ferramentas em um programa, para Windows e Ubuntu. Na `main` há mais uma, o Revisor de PR. O IA Desktop está pronto. As outras sete estão na primeira versão, ainda sem uso no dia a dia.

## Etapa 1: fechar o que está aberto

- [x] Integrar ou fechar as PRs em andamento
- [x] Manter os resultados do exemplo Cinevia (3,1 MB) no Git
- [x] Atualizar a [situação do projeto](situacao.md)

**Pronto quando:** não há PR aberta e a `main` passa em todos os testes.

## Etapa 2: transferir para o Git corporativo

Um agente de IA da empresa executa o roteiro da [Transferência](transferencia.md), onde fica o andamento detalhado.

- [ ] Ter as [respostas e autorizações](transferencia.md#respostas)
- [ ] Copiar o repositório e trocar o que aponta para a conta pessoal
- [ ] Fazer o CI passar no servidor novo
- [ ] Publicar por lá uma versão com o mesmo conteúdo da atual

**Pronto quando:** uma pessoa que nunca viu o projeto consegue clonar, testar e gerar o programa só com a documentação e os acessos da empresa.

Nenhuma função nova entra durante esta etapa. Assim, um erro que aparecer veio da mudança.

## Etapa 3: 0.6, confiável para um grupo pequeno

O que hoje só foi testado com simulação ou pela metade:

- [ ] Claude Code real no AI Compare, no AI Test Generator, no SVG e ícones e na ligação pelo terminal. No IA Desktop e na Designer Review já passou
- [ ] Comentário publicado em uma PR pela Designer Review
- [ ] Instalador do Windows: instalar, atualizar uma versão anterior e remover
- [ ] Windows 10, e telas com escala de 125% e 150%
- [ ] Ubuntu com uma pessoa usando: Wayland, bandeja, avisos e CLIs reais
- [ ] Git com um servidor que pede login, de preferência o corporativo
- [ ] Rede da empresa: proxy, certificado próprio e antivírus
- [ ] Designer Review com uma aplicação real, um ZIP do Claude Design e um programa como administrador
- [ ] Imagem, Vídeo e SVG com arquivos de verdade, e os ícones no Xcode e no Android Studio
- [ ] Assinar o programa do Windows, com a chave da empresa

**Pronto quando:** de 3 a 5 pessoas usam por duas semanas sem perder trabalho, e cada defeito que impede o uso foi corrigido e ganhou um teste.

## Etapa 4: 1.0, distribuição na empresa

- [ ] Definir onde se baixa e quem pode publicar
- [ ] Definir como se atualiza. Hoje cada pessoa baixa a versão nova à mão
- [ ] Definir para onde vão as dúvidas e os defeitos
- [ ] Escrever um guia de início para quem só vai usar
- [ ] Revisar a segurança com o time responsável: o que vai para as IAs, o que fica no computador e a ligação dos agentes
- [ ] Ter pelo menos duas pessoas capazes de corrigir e publicar

**Pronto quando:** o TI aprovou a distribuição, e alguém que não é o autor publicou uma versão.

## Etapa 5: evolução das ferramentas

Vem das listas já registradas no plano de cada uma, e de limites conhecidos. O uso nas etapas 3 e 4 decide a ordem.

| Ferramenta | Próximos passos |
|---|---|
| [AI Compare](../tools/ai-compare/PLANO.md) | Comparar trabalho em código, conjuntos de pedidos, voto sem ver os nomes, repetir um participante |
| [AI Test Generator](../tools/ai-test-generator/README.md) | Branch inteiro como alvo, requisitos em PDF e Word, repositórios com vários projetos |
| [Designer Review](../tools/designer-review/PLANO.md) | Partes de um site dentro de `iframe`. |
| [Revisor de PR](../tools/pr-reviewer/PLANO.md) | Conferir em outra IA os problemas visuais, editar e repetir cenários, revisar só o que mudou |
| [Imagem](../tools/image/PLANO.md) | HEIC, receitas para várias imagens, remover o fundo, camadas, saída em GIF |
| [SVG e ícones](../tools/svg-icons/PLANO.md) | Mexer nos pontos com o mouse, ícones monocromático do Android e escuro do iOS |
| [Vídeo](../tools/video/PLANO.md) | Transições, várias trilhas, legendas automáticas, gravação de tela, forma de onda, AV1 |
| [IA Desktop](../tools/ia-desktop/README.md) | Sem lista definida. Sai do uso |

**Pronto quando:** cada item vira uma issue, com o problema de quem pediu, e segue [Pronta de verdade](nova-ferramenta.md#pronta-de-verdade).

## Fora do plano

- **Login do Google para o Gemini.** Só entraria com chave de API. Veja [Decisões](decisoes.md)
- **AppImage no Ubuntu.** Exigiria desligar uma proteção
- **macOS.** Ninguém pediu ainda

## Como manter

- Este arquivo guarda etapas e critérios. As tarefas do dia a dia ficam nas issues, cada uma ligada a uma etapa (milestone).
- Quem conclui um item o marca na mesma PR.
- Mudar a ordem ou o critério de uma etapa é uma PR própria, com o motivo.
