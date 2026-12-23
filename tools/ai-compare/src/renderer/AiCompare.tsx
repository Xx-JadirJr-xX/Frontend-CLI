import { ToolFrame } from '@platform/renderer/shell/ToolFrame';

export function AiCompare() {
  return (
    <ToolFrame name="AI Compare" commands={[]} searchLabel="Buscar comandos">
      <main className="ai-compare">
        <h1>AI Compare</h1>
        <p>O mesmo pedido em vários modelos, com os resultados lado a lado.</p>
      </main>
    </ToolFrame>
  );
}
