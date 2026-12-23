# Testes

| Comando | O que cobre | Quando rodar |
|---|---|---|
| `npm run check` | Tipos, testes unitários e build | Sempre |
| `npm run e2e` | Os programas compilados, com CLIs simulados | Antes de cada entrega. No GitHub, a cada build, uma máquina por aplicativo |
| `npm run test:live` | O Claude Code e o Codex reais, nos modelos mais baratos | Quando muda a conversa com as IAs |
| `node workstation/e2e/package.mjs` | O pacote real do IA Desktop, instalado e aberto pela workstation | Depois de `npm run pack`. No GitHub, a cada build |
| `node testing/portable.mjs` | A versão portátil real: abre uma ferramenta, fecha a workstation, e a ferramenta continua | À mão, depois de `npm run dist`, quando mudar como as ferramentas são abertas |

Os dois primeiros aceitam nomes: `npm run check -- video image`.

## Onde fica cada teste

- `tests/architecture.test.ts`: as regras entre os aplicativos
- `platform/tests`, `workstation/tests`, `tools/<ferramenta>/tests`: unitários
- `workstation/e2e/tools.mjs`: baixar, cancelar, recusar um arquivo alterado, abrir, atualizar e desinstalar
- `tools/<ferramenta>/e2e`: um roteiro por assunto
- `tools/ia-desktop/tests/live`: com os CLIs reais
- `testing`: o que os roteiros têm em comum, como os CLIs simulados

## Bom saber

- Os roteiros abrem janelas de verdade. Eles usam um perfil temporário e não tocam nos dados do usuário.
- Só o Codex real foi testado até agora. O CLI do Claude da máquina de desenvolvimento está sem login, e os testes dele são pulados.
- A ferramenta que controla o Electron às vezes segura o processo depois que o programa saiu. `background` separa as duas coisas, e `shutdown` mede a saída sem ela.
