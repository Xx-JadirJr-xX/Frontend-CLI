# Lente: testes e integração

**Integração**
- Quem mais usa o que mudou? Procure todas as referências e confirme que continuam certas.
- Contrato alterado (assinatura, formato de arquivo, evento, configuração) sem ajustar todos os lados.
- Build, instalador, versão e documentação que precisavam mudar junto.
- Regra escrita do projeto (`CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING`) violada. Cite a regra.

**Testes**
- O teste novo falharia se o código estivesse errado? Teste que só repete a implementação não conta.
- Teste apagado, ignorado ou afrouxado para passar.
- Comportamento de risco sem teste **só é achado** se o projeto já testa essa área e uma regressão ali
  causaria dano concreto. Diga qual. Não peça cobertura por cobertura.
