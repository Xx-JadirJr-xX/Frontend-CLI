# Testes

| Comando | O que cobre | Quando rodar |
|---|---|---|
| `npm run check` | Tipos, testes unitários e build | Sempre |
| `npm run e2e` | O programa compilado, com CLIs simulados | Antes de cada entrega |
| `npm run test:live` | O Claude Code e o Codex reais, nos modelos mais baratos | Quando muda a conexão com as IAs |
| `node e2e/packaged.mjs` | O programa empacotado em `release` | No GitHub, a cada build |

## Onde fica cada teste

- `tests/architecture.test.ts`: as regras entre plataforma, ferramentas e app
- `tests/platform`, `tests/app`, `tests/ia-desktop`: unitários, com as mesmas divisões do código
- `tests/live`: com os CLIs reais
- `e2e`: um roteiro por assunto

| Roteiro | Assunto |
|---|---|
| `home` | Tela inicial, ir e voltar de uma ferramenta |
| `background` | Atalho global e bandeja |
| `environment` | Diagnóstico dos CLIs |
| `shell` | Boas-vindas, configurações, painéis, paleta e extensões |
| `chat` | Conversas, aprovações, perguntas e anexos |
| `workspace` | Editor, buscas, terminal e histórico |
| `preview` | Prévia do site e isolamento do disco |
| `parallel` | Duas IAs, tela dividida e cópias do projeto |
| `git`, `git-advanced` | Git do dia a dia, conflitos e desfazer |
| `unsaved` | O que foi escrito e não enviado ou salvo |
| `shutdown` | O programa fecha e não deixa processos |

## Bom saber

- Os roteiros abrem janelas de verdade. Eles usam um perfil temporário e não tocam nos dados do usuário.
- Só o Codex real foi testado até agora. O CLI do Claude da máquina de desenvolvimento está sem login, e os testes dele são pulados.
- A ferramenta que controla o Electron às vezes segura o processo depois que o programa saiu. `background` separa as duas coisas, e `shutdown` mede a saída sem ela.
