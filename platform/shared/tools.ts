export const TOOL_IDS = ['ia-desktop', 'designer-review', 'video', 'image', 'ai-compare', 'ai-test-generator', 'svg-icons'] as const;
/** Also the name of its folder in `tools`, and of the one with its data. */
export type ToolId = (typeof TOOL_IDS)[number];

export interface ToolInfo {
  name: string;
  summary: string;
}

/** Every tool of the workstation, in the order they are shown. Which ones can be downloaded is in the catalogue. */
export const TOOLS: Record<ToolId, ToolInfo> = {
  'ia-desktop': { name: 'IA Desktop', summary: 'Claude Code e Codex trabalhando nos seus projetos, com editor, terminal e Git.' },
  'designer-review': { name: 'Designer Review', summary: 'Compara a aplicação de verdade com o protótipo e aponta o que ficou diferente.' },
  video: { name: 'Vídeo', summary: 'Corte, edição e conversão de vídeos.' },
  image: { name: 'Imagem', summary: 'Edição e conversão de imagens.' },
  'ai-compare': { name: 'AI Compare', summary: 'O mesmo pedido em vários modelos, com os resultados lado a lado.' },
  'ai-test-generator': { name: 'AI Test Generator', summary: 'Cenários de teste gerados a partir do seu projeto.' },
  'svg-icons': { name: 'SVG e ícones', summary: 'Criação de SVGs e de ícones nos tamanhos que cada sistema pede.' },
};
