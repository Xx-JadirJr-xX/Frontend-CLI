# Lente: segurança e dados

**Dados do usuário**
- Dados gravados pela versão anterior continuam abrindo? Campo novo ausente vira nulo?
- Existe caminho em que se perde, duplica ou sobrescreve dado sem aviso?
- O que é exportado pode ser lido de volta? Separador, aspas, quebra de linha e codificação estão tratados?

**Segurança**
- entrada externa usada em comando, caminho de arquivo, SQL, HTML ou desserialização;
- caminho que escapa da pasta esperada;
- senha, chave ou dado pessoal no código, no log ou em arquivo aberto;
- atualização, download ou execução sem conferir a origem;
- em Electron: `nodeIntegration`, `contextIsolation`, `webSecurity`, `openExternal` e canais IPC sem validação;
- dependência nova: é necessária, conhecida e com versão fixa?

Só relate brecha com caminho de exploração descrito. "Poderia ser mais seguro" não é achado.
