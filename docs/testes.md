# Testes

| Comando | O que cobre | Quando rodar |
|---|---|---|
| `npm run check` | Tipos, testes unitários e build | Sempre |
| `npm run e2e` | Os programas compilados, com CLIs simulados | Antes de cada entrega. No GitHub, a cada build, uma máquina com Windows e uma com Ubuntu por aplicativo |
| `npm run test:live` | O Claude Code e o Codex reais, nos modelos mais baratos | Quando muda a conversa com as IAs |
| `node workstation/e2e/package.mjs` | As oito ferramentas como vão no programa, e o IA Desktop em uso | Depois de `npm run pack`. No GitHub, a cada build, com o programa pronto |
| `node tools/image/e2e/package.mjs` e `node tools/video/e2e/package.mjs` | As duas em uso, com as partes nativas que vão no programa | Os mesmos momentos |
| `node testing/portable.mjs` | A versão portátil real: aberta duas vezes, abre uma ferramenta e fecha, e a ferramenta continua | Depois de `npm run dist`. No GitHub, a cada build |

Os dois primeiros aceitam nomes: `npm run check -- video image`.

## Onde fica cada teste

- `tests/architecture.test.ts`: as regras entre os aplicativos
- `platform/tests`, `workstation/tests`, `tools/<ferramenta>/tests`: unitários
- `workstation/e2e/tools.mjs`: mostrar as oito, abrir uma e acompanhar o que acontece nela
- `tools/<ferramenta>/e2e`: um roteiro por assunto
- `tools/ia-desktop/tests/live`: com os CLIs reais
- `testing`: o que os roteiros têm em comum, como os CLIs simulados

## Ubuntu

O GitHub faz o `.deb` no Ubuntu 22.04 e o instala com o `apt` nessa versão e na mais nova. Ali ele abre as oito ferramentas e usa o IA Desktop, a Imagem e a Vídeo.

Em um Linux sem tela, os roteiros rodam em uma que ninguém vê: `bash testing/tela.sh npm run e2e -- ai-compare`. Os que são sobre programas do Windows ficam de fora.

## Bom saber

- `windows-driver`, do Revisor de PR, e `windows-record` e `windows-steps`, da Designer Review, usam o mouse de verdade e rodam sozinhos. Não mexa nele enquanto rodam, e deixe a tela ligada.
- Os roteiros abrem janelas de verdade. Eles usam um perfil temporário e não tocam nos dados do usuário.
- `npm run test:live` usa o Claude e o Codex reais, e pula o que estiver sem login. AI Compare, AI Test Generator e SVG e ícones têm testes próprios, só com o Codex: `npx vitest run --config tools/<ferramenta>/vitest.live.config.ts`.
- A ferramenta que controla o Electron às vezes segura o processo depois que o programa saiu. `background` separa as duas coisas, e `shutdown` mede a saída sem ela.
