# Lente: falhas silenciosas

Para cada operação que pode falhar (arquivo, rede, processo, conversão, banco), responda: se falhar, quem
fica sabendo?

- `catch` vazio, ou que só registra e segue como se tivesse dado certo;
- mensagem de sucesso exibida sem conferir o resultado;
- `catch` amplo que esconde erros sem relação;
- valor padrão no lugar do erro, sem aviso;
- exceção em construtor, evento, `async void` ou conversor de binding: fecha o app ou some sem rastro?
- mensagem que não diz o que houve nem o que fazer;
- arquivo, conexão, evento ou processo que não é liberado quando há erro;
- escrita interrompida no meio que deixa o arquivo corrompido.

Diga sempre qual erro concreto ficaria escondido e o que o usuário veria.
