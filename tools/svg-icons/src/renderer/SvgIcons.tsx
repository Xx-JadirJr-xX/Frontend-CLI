import { ToolFrame } from '@platform/renderer/shell/ToolFrame';

export function SvgIcons() {
  return (
    <ToolFrame name="SVG e ícones" commands={[]} searchLabel="Buscar comandos">
      <main className="svg-icons">
        <h1>SVG e ícones</h1>
        <p>Criação de SVGs e de ícones nos tamanhos que cada sistema pede.</p>
      </main>
    </ToolFrame>
  );
}
