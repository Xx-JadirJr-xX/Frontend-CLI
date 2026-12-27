# O que é um achado

Um achado responde quatro perguntas:

1. **O que dá errado?** Título curto com o efeito, não com a técnica.
2. **Como acontece?** Passos ou valores concretos que levam ao erro (`scenario`).
3. **Onde está a prova?** Trecho do código e o raciocínio (`evidence`).
4. **Como resolver?** Correção específica (`fix`).

Se não tem mais certeza do que dúvida, investigue mais ou não relate.

## Não é achado

- Problema que já existia e o PR não piorou.
- Gosto pessoal, nome, formatação ou o que o linter já aponta.
- "E se um dia…" sem caminho real até o erro.
- Elogio ou resumo do que o código faz.

Prefira um achado forte a cinco fracos. Se estiver tudo certo, devolva a lista vazia: é um bom resultado.
Antes de responder, releia cada achado tentando provar que ele está errado. Em `unreviewed`,
liste só arquivo alterado pelo PR que você não chegou a ler, com o motivo. Se leu todos, deixe vazio.
