# Testes

| Comando | O que cobre | Quando rodar |
|---|---|---|
| `npm run check` | Tipos, testes unitários e build | Sempre |
| `npm run e2e` | Os programas compilados, com CLIs simulados | Antes de cada entrega. No GitHub, a cada build, uma máquina com Windows e uma com Ubuntu por aplicativo |
| `npm run test:live` | O Claude Code e o Codex reais, nos modelos mais baratos | Quando muda a conversa com as IAs |
| `node workstation/e2e/package.mjs` | O pacote real do IA Desktop, instalado e aberto pela workstation | Depois de `npm run pack`. No GitHub, a cada build |
| `node testing/portable.mjs` | A versão portátil real: aberta duas vezes, abre uma ferramenta e fecha, e a ferramenta continua | Depois de `npm run pack` e `npm run dist`. No GitHub, a cada build |

Os dois primeiros aceitam nomes: `npm run check -- video image`.

## Onde fica cada teste

- `tests/architecture.test.ts`: as regras entre os aplicativos
- `platform/tests`, `workstation/tests`, `tools/<ferramenta>/tests`: unitários
- `workstation/e2e/tools.mjs`: baixar, cancelar, recusar um arquivo alterado, abrir, atualizar e desinstalar
- `tools/<ferramenta>/e2e`: um roteiro por assunto
- `tools/ia-desktop/tests/live`: com os CLIs reais
- `testing`: o que os roteiros têm em comum, como os CLIs simulados

## Ubuntu

O GitHub faz o `.deb` no Ubuntu 22.04 e o instala com o `apt` nessa versão e na mais nova. Ali ele abre a central, baixa o IA Desktop, a Imagem e a Vídeo e usa cada uma.

Em um Linux sem tela, os roteiros rodam em uma que ninguém vê: `bash testing/tela.sh npm run e2e -- ai-compare`. Os que são sobre programas do Windows ficam de fora.

## Bom saber

- Os roteiros abrem janelas de verdade. Eles usam um perfil temporário e não tocam nos dados do usuário.
- Só o Codex real foi testado até agora. O CLI do Claude da máquina de desenvolvimento está sem login, e os testes dele são pulados.
- A ferramenta que controla o Electron às vezes segura o processo depois que o programa saiu. `background` separa as duas coisas, e `shutdown` mede a saída sem ela.
