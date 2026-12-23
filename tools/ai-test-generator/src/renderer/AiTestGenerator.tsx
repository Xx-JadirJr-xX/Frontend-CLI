import { ToolFrame } from '@platform/renderer/shell/ToolFrame';

export function AiTestGenerator() {
  return (
    <ToolFrame name="AI Test Generator" commands={[]} searchLabel="Buscar comandos">
      <main className="ai-test-generator">
        <h1>AI Test Generator</h1>
        <p>Cenários de teste gerados a partir do seu projeto.</p>
      </main>
    </ToolFrame>
  );
}
