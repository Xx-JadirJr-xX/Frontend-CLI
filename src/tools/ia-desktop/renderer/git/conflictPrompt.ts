import { sideNames, type GitProgress } from '@tools/ia-desktop/shared/git';

/** Asks an agent to settle the conflicts and to leave the Git operation to the user. */
export function conflictPrompt({ operation, conflicts }: GitProgress): string {
  const { ours, theirs } = sideNames(operation);
  const cause = operation ? `Um ${operation} parou por conflitos` : 'Alterações guardadas voltaram com conflitos';
  return [
    `${cause} nesta pasta. Resolva os conflitos destes arquivos:\n${conflicts.map(({ path }) => `- ${path}`).join('\n')}`,
    `Nas marcas do Git, o trecho de cima (<<<<<<<) é "${ours}" e o de baixo (>>>>>>>) é "${theirs}".`,
    'Entenda o objetivo de cada lado, lendo o histórico se precisar (`git log --merge -p`), e escreva uma versão que preserve os dois. Remova todas as marcas. Se os dois lados forem incompatíveis, não escolha sozinho: pergunte.',
    'Edite só os arquivos. Não rode git add, commit, continue, abort nem checkout: eu confiro o resultado e concluo a operação. No fim, explique em uma frase o que decidiu em cada arquivo.',
  ].join('\n\n');
}
