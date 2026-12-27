# Cinevia

Um streaming fictício para Windows, inspirado nos que existem, para ver o Designer Review achar erros de propósito. Tudo é de mentira: nomes, títulos e botões.

- `prototipo`: o design, no formato de canvas do Claude Design, com cinco telas de 1280 × 800. Foi escrito à mão, e não exportado do Claude Design.
- `aplicacao`: a versão "em desenvolvimento", em HTML e CSS. Os erros plantados e como cada um deve aparecer estão em `aplicacao/erros.mjs`.
- `revisar.mjs`: roda a revisão e confere o que foi achado contra essa lista.

## Como usar

Na raiz do repositório:

| Comando | O que faz |
|---|---|
| `node tools/designer-review/exemplos/cinevia/aplicacao/servidor.mjs` | Abre a aplicação com erros em `http://127.0.0.1:4173`. Com `--certa`, sem erros |
| `npx electron tools/designer-review/exemplos/cinevia/aplicacao/janela.mjs` | A mesma aplicação em uma janela do Windows |
| `node tools/designer-review/exemplos/cinevia/revisar.mjs --medir` | Só mede, sem IA: a aplicação certa e depois a com erros |
| `node tools/designer-review/exemplos/cinevia/revisar.mjs` | A revisão completa, conduzida pelo Haiku em `low`, ou por outro com `--modelo=claude-sonnet-5-6`. Usa a sua conta do Claude, e grava em `resultado/<modelo>` |

Os dois últimos precisam de `npm run build -- designer-review workstation` antes. Eles respondem "sim" sozinhos às perguntas da ferramenta, porque a aplicação não envia nada a lugar nenhum.

A comparação é feita pelo endereço, e não pela janela: assim entram as medidas exatas e o teste das ligações, que não existem em programas do Windows.
