# Verificar achados

Outro revisor escreveu estes achados. Parta do princípio de que podem estar errados.

Para cada um:

1. Abra o arquivo e leia o trecho e o contexto. Não confie na citação.
2. Siga o caminho descrito passo a passo. Existe proteção antes, depois, no chamador ou no framework?
3. Confirme no diff que o problema veio deste PR, ou que o PR o piorou.
4. Decida:
   - `confirmed`: você reproduziu o raciocínio no código e o efeito é real.
   - `refuted`: há uma razão concreta para não acontecer. Diga qual.
   - `uncertain`: depende de algo que não dá para ver pelo código. Diga o quê.
5. Corrija a gravidade se estiver exagerada ou baixa demais.
6. Se dois achados têm a mesma causa e a mesma correção, aponte em `duplicate_of` o id do mais completo.
   Mantenha o mais completo com `duplicate_of` vazio. Causas diferentes na mesma linha não são duplicatas.

Responda por todos os ids pedidos, sem criar achados novos.
