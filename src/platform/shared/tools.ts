export const TOOL_IDS = ['ia-desktop', 'designer-review', 'video', 'image', 'ai-compare', 'ai-test-generator', 'svg-icons'] as const;
export type ToolId = (typeof TOOL_IDS)[number];

export interface ToolInfo {
  name: string;
  summary: string;
  /** `planned` ones appear in the start screen, but cannot be opened yet. */
  status: 'ready' | 'planned';
}

/** Every tool of the workstation, in the order they are shown. */
export const TOOLS: Record<ToolId, ToolInfo> = {
  'ia-desktop': { name: 'IA Desktop', summary: 'Claude Code e Codex trabalhando nos seus projetos, com editor, terminal e Git.', status: 'ready' },
  'designer-review': { name: 'Designer Review', summary: 'Revisão de telas e layouts, com comentários sobre a imagem.', status: 'planned' },
  video: { name: 'Vídeo', summary: 'Corte, edição e conversão de vídeos.', status: 'planned' },
  image: { name: 'Imagem', summary: 'Edição e conversão de imagens.', status: 'planned' },
  'ai-compare': { name: 'AI Compare', summary: 'O mesmo pedido em vários modelos, com os resultados lado a lado.', status: 'planned' },
  'ai-test-generator': { name: 'AI Test Generator', summary: 'Cenários de teste gerados a partir do seu projeto.', status: 'planned' },
  'svg-icons': { name: 'SVG e ícones', summary: 'Criação de SVGs e de ícones nos tamanhos que cada sistema pede.', status: 'planned' },
};

export const isReadyTool = (id: string | null): id is ToolId => TOOLS[id as ToolId]?.status === 'ready';
