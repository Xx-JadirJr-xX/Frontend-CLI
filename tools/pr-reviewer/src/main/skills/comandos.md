# Os comandos do projeto

Descubra pelos arquivos do projeto (README, `.sln`, `.csproj`, `package.json`, `Cargo.toml`,
`pubspec.yaml`, scripts, CI) como preparar, compilar, testar e abrir o app no Windows.

- Siga o que o CI do projeto faz (`.github/workflows`): ele mostra a preparação completa. Subprojetos com
  arquivo de dependências próprio precisam ser instalados também.
- Cada comando roda no `cmd.exe`, a partir de `folder`, que é relativo à raiz (`.` para a raiz).
- `run` abre o aplicativo que saiu da compilação. Prefira o executável direto a comandos que recompilam
  ou observam arquivos. Confira configuração, framework e pasta de saída no projeto.
- Se `run` depende de servidor de desenvolvimento, use o comando que sobe os dois e explique em `notes`.
- As variáveis `APPDATA`, `LOCALAPPDATA`, `USERPROFILE` e `HOME` já chegam ao app apontando para uma pasta isolada.
  Não as troque com `set`: um app que lê a variável já está protegido, e a troca separa os dados dos que o teste prepara.
- **Proteja os dados reais do usuário.** Electron, .NET e outros ignoram essas variáveis e perguntam ao Windows. Procure no código
  uma opção que mude a pasta de dados e use nela o marcador `{dados}`, que a ferramenta troca por uma pasta
  isolada: `App.exe --data-dir="{dados}"`. Em Electron sem opção própria, use `--user-data-dir="{dados}"`. Se não
  houver como isolar, avise em `notes`.
- Em Electron, chame `electron.exe` direto (`node_modules\electron\dist\electron.exe pasta`) e acrescente
  `--force-renderer-accessibility --disable-features=CalculateNativeWinOcclusion`.
- Só escreva comando que tenha base nos arquivos. Sem base, deixe vazio e explique em `notes`.
- Não proponha comandos que publiquem, instalem no sistema ou apaguem algo fora do projeto.
