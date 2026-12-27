# Lente: lógica

Tente provar que a mudança dá resultado errado. Para cada trecho alterado, percorra com valores concretos:

- vazio, nulo, zero, um, muitos, repetido, negativo, muito grande, acento e emoji;
- índice, seleção e ordenação: a posição na lista exibida é a mesma da lista real? E com filtro ativo?
- condição invertida, `&&`/`||` trocados, limite incluído ou não;
- estado que não é atualizado, é atualizado na ordem errada ou fica velho depois de editar e remover;
- operação repetida: clicar duas vezes, reabrir, cancelar no meio;
- `async` sem espera, corrida, atualização da interface fora da thread dela;
- datas, fuso, vírgula decimal e cultura `pt-BR`;
- texto na tela que não corresponde ao que o código calcula;
- o que o PR promete e o código não faz, ou faz pela metade.
