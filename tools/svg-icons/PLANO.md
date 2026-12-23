# SVG e ícones: plano

SVGs criados a partir de uma descrição ou de uma imagem, e conjuntos de ícones prontos para cada sistema.

## Para quem e por quê

Quem desenvolve e precisa de um ícone ou de uma ilustração simples no estilo do projeto, sem abrir um programa de desenho, e do ícone do aplicativo em todos os tamanhos.

## Primeira versão

1. **Criar:** descrição, estilo (traço, preenchido, duas cores), tamanho da grade e cores. A IA devolve de 1 a 4 variações.
2. **Ajustar:** pedir mudanças em palavras ("mais fino", "sem a sombra"), editar o código com destaque de erros e mudar cores e espessura por controles. Desfazer e refazer.
3. **Importar:** abrir um SVG existente ou uma imagem de referência para a IA redesenhar.
4. **Limpar:** tirar o que não serve, arredondar números e mostrar quanto diminuiu.
5. **Exportar:** SVG, componente React, PNG em qualquer tamanho e conjuntos de ícone:
   - Windows: `.ico` com 16, 24, 32, 48, 64, 128 e 256
   - Web: `favicon.ico`, PNG de 180, 192 e 512, versão mascarável e o trecho do `manifest`
   - Android: `mipmap` de cada densidade, com o ícone adaptável
   - iOS: 1024 sem transparência
6. **Biblioteca:** os desenhos guardados, com busca.

## Como fazer

- `ask`, em `@platform/main/ask`, com `agents: createAgents`. Pedir só o SVG e conferir a resposta antes de mostrar.
- O PNG sai do próprio Chromium, em uma janela escondida, como em `scripts/icon.mjs`. O `.ico` é um cabeçalho simples em volta de PNGs e pode ser escrito aqui, com testes.
- O editor de código usa o CodeMirror, que já está nas dependências comuns.

## Cuidados

- **Um SVG pode carregar scripts e endereços de fora.** Nenhum desenho entra na página como veio. Limpar por uma lista do que é permitido e mostrar dentro de `<img>` ou de um quadro isolado. Testar com `<script>`, `onload`, `<foreignObject>`, `javascript:` e imagens externas.
- Mostrar o ícone nos tamanhos reais, em fundo claro e escuro. Um desenho bonito em 512 pode sumir em 16.

## Pronta quando

- Um SVG com script é limpo e nada dele roda
- O `.ico` gerado abre no Windows com todos os tamanhos
- Os conjuntos exportados têm os arquivos e tamanhos certos, conferidos em teste
- O Codex real cria e ajusta um ícone, no modelo mais barato
