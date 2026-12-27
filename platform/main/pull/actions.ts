// Nothing else of the platform is used here: this is also read while a tool is built, when the short names do not exist yet.
import { z } from 'zod';

const pull = z.string().max(60).describe('O id da PR, que vem no pedido.');
const file = z.string().min(1).max(1000).describe('O caminho a partir da raiz do repositório.');
const folder = z.string().max(1000).optional().describe('Só nesta pasta.');

/** What an agent that reviews a pull request can ask of its code. */
export const CODE_ACTIONS = {
  code_diff: { title: 'Ler o diff da PR', description: 'Mostra o que a PR muda. Só na revisão de uma PR começada pela própria ferramenta.', readOnly: true, input: z.strictObject({ pull, file: file.optional().describe('Só deste arquivo.') }) },
  code_read: {
    title: 'Ler um arquivo da PR',
    description: 'Mostra um arquivo do repositório, com o número de cada linha, já com a PR aplicada. Só na revisão de uma PR começada pela própria ferramenta.',
    readOnly: true,
    input: z.strictObject({ pull, file, from: z.number().int().min(1).optional().describe('A primeira linha a mostrar.'), before: z.boolean().optional().describe('true mostra como era antes da PR.') }),
  },
  code_search: { title: 'Procurar no código da PR', description: 'Acha as linhas do repositório que têm este texto, sem diferenciar maiúsculas. Só na revisão de uma PR começada pela própria ferramenta.', readOnly: true, input: z.strictObject({ pull, text: z.string().min(2).max(300), folder }) },
  code_files: { title: 'Listar os arquivos da PR', description: 'Lista os arquivos do repositório. Só na revisão de uma PR começada pela própria ferramenta.', readOnly: true, input: z.strictObject({ pull, folder }) },
};
export type CodeAction = keyof typeof CODE_ACTIONS;
export type CodeInput<N extends CodeAction> = z.output<(typeof CODE_ACTIONS)[N]['input']>;
