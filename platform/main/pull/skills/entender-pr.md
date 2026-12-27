# Entender o PR

1. Leia o título, a descrição e o diff. Separe o que o autor diz que fez do que o código faz.
2. Abra os arquivos alterados por inteiro e siga quem chama e quem é chamado. O defeito costuma estar na
   fronteira entre o trecho novo e o antigo.
3. Liste os comportamentos que mudam para o usuário, inclusive os que a descrição não cita.
4. Liste as telas afetadas e classifique o impacto visual: `none`, `low` ou `high`.
5. Liste os riscos: o que pode quebrar, em que condição.
