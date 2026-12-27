import { z } from 'zod';
// By their places: this is also read while the tool is built, when the short names do not exist yet.
import { CODE_ACTIONS, type CodeAction } from '../../../../../platform/main/pull/actions';
import type { AgentOffer } from '../../../../../platform/shared/agent';

interface Definition<T extends z.ZodType> {
  title: string;
  description: string;
  readOnly?: boolean;
  input: T;
}
const define = <T extends z.ZodType>(definition: Definition<T>) => definition;

const ref = z.string().max(20).optional().describe('Referência da última `ui_tree`, como e12.');
const x = z.number().optional().describe('Coluna na última imagem, quando não há `ref`.');
const y = z.number().optional().describe('Linha na última imagem, quando não há `ref`.');
const caminho = z.string().min(1).max(500).describe('Exemplo: Roaming/App/dados.json');

/** What the conversation that tests the application of a pull request can do with it. */
export const APP_ACTIONS = {
  app_launch: define({ title: 'Abrir o aplicativo', description: 'Abre o aplicativo da PR e espera a janela.', input: z.strictObject({}) }),
  app_status: define({ title: 'Ver o estado do aplicativo', description: 'Mostra as janelas abertas, se o app travou ou fechou, e as últimas linhas que ele escreveu.', readOnly: true, input: z.strictObject({}) }),
  app_close: define({ title: 'Fechar o aplicativo', description: 'Fecha o app. Sem `forcar`, é o mesmo que clicar no X da janela.', input: z.strictObject({ forcar: z.boolean().optional().describe('Encerra o processo à força.') }) }),
  ui_tree: define({ title: 'Listar a interface', description: 'Lista os elementos da interface, com referência, estado e posição. SEM-NOME indica um controle sem nome acessível.', readOnly: true, input: z.strictObject({ filtro: z.string().min(1).max(200).optional().describe('Só os elementos que têm este texto.') }) }),
  ui_screenshot: define({ title: 'Fotografar o aplicativo', description: 'Fotografa o app, guarda como evidência e mostra a imagem.', readOnly: true, input: z.strictObject({ nome: z.string().min(1).max(100).describe('Um nome curto do que a imagem prova.') }) }),
  ui_click: define({ title: 'Clicar', description: 'Clica de verdade em um elemento ou ponto.', input: z.strictObject({ ref, x, y, botao: z.enum(['esquerdo', 'direito']).optional(), duplo: z.boolean().optional() }) }),
  ui_hover: define({ title: 'Parar o mouse', description: 'Para o mouse sobre um elemento, para ver a dica ou o destaque.', input: z.strictObject({ ref, x, y }) }),
  ui_type: define({ title: 'Digitar', description: 'Digita como no teclado. Com `ref`, clica no campo antes.', input: z.strictObject({ ref, texto: z.string().max(5000), limpar: z.boolean().optional().describe('Apaga o conteúdo antes.') }) }),
  ui_keys: define({ title: 'Pressionar teclas', description: 'Pressiona teclas, como tab, enter, ctrl+s ou f5. Diz onde ficou o foco.', input: z.strictObject({ teclas: z.string().min(1).max(50), vezes: z.number().int().min(1).max(100).optional() }) }),
  ui_scroll: define({ title: 'Rolar', description: 'Gira a roda do mouse sobre um elemento ou ponto.', input: z.strictObject({ ref, x, y, direcao: z.enum(['cima', 'baixo', 'esquerda', 'direita']), passos: z.number().int().min(1).max(50).optional() }) }),
  ui_contrast: define({ title: 'Medir o contraste', description: 'Mede o contraste de cor de um elemento, ou de uma região da última imagem.', readOnly: true, input: z.strictObject({ ref, x, y, largura: z.number().positive().optional(), altura: z.number().positive().optional() }) }),
  ui_wait: define({ title: 'Esperar um texto', description: 'Espera um texto aparecer ou sumir. Sem texto, só espera.', readOnly: true, input: z.strictObject({ texto: z.string().min(1).max(200).optional(), sumir: z.boolean().optional(), ms: z.number().int().min(100).max(30_000).describe('O limite, em milissegundos.') }) }),
  ui_resize: define({ title: 'Mudar o tamanho da janela', description: 'Muda o tamanho da janela principal, em pixels efetivos.', input: z.strictObject({ largura: z.number().int().min(100).max(4000), altura: z.number().int().min(100).max(4000) }) }),
  data_list: define({ title: 'Listar os dados do aplicativo', description: 'Lista o que o app gravou na pasta de dados deste cenário, que tem Roaming, Local e Usuario.', readOnly: true, input: z.strictObject({}) }),
  data_read: define({ title: 'Ler um dado do aplicativo', description: 'Lê um arquivo de texto da pasta de dados, para conferir o que foi salvo ou exportado.', readOnly: true, input: z.strictObject({ caminho }) }),
  data_write: define({ title: 'Preparar um dado do aplicativo', description: 'Cria ou troca um arquivo da pasta de dados, para simular dados antigos, vazios ou corrompidos. Faça isso com o app fechado.', input: z.strictObject({ caminho, conteudo: z.string().max(1_000_000) }) }),
  read_log: define({ title: 'Ler um registro', description: 'Lê os registros da compilação, dos testes e do app. Sem nome, lista os arquivos.', readOnly: true, input: z.strictObject({ nome: z.string().min(1).max(100).optional(), filtro: z.string().min(1).max(200).optional().describe('Só as linhas que têm este texto.') }) }),
  scenario_step: define({ title: 'Marcar um passo', description: 'Registra o resultado de um passo do cenário assim que ele é observado.', input: z.strictObject({ passo: z.number().int().min(1).max(100).describe('Começa em 1.'), status: z.enum(['passed', 'failed', 'blocked', 'untested']), observado: z.string().max(2000).describe('O que aconteceu de fato.') }) }),
};
export type AppAction = keyof typeof APP_ACTIONS;
export type AppInput<N extends AppAction> = z.output<(typeof APP_ACTIONS)[N]['input']>;

export const ACTIONS: Record<CodeAction | AppAction, Definition<z.ZodType>> = { ...CODE_ACTIONS, ...APP_ACTIONS };

export const offer: AgentOffer = {
  v: 1,
  instructions: 'Revisa um pull request: lê a mudança, compila e testa o aplicativo na tela. As ações só valem na conversa que a própria ferramenta começou para uma revisão. Fora dela, peça ao usuário para abrir o Revisor de PR.',
  actions: Object.entries(ACTIONS).map(([name, { title, description, readOnly = false, input }]) => {
    const { $schema: _, ...schema } = z.toJSONSchema(input, { io: 'input' });
    return { name, title, description, input: schema, readOnly };
  }),
};
