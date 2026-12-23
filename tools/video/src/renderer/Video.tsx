import { ToolFrame } from '@platform/renderer/shell/ToolFrame';

export function Video() {
  return (
    <ToolFrame name="Vídeo" commands={[]} searchLabel="Buscar comandos">
      <main className="video">
        <h1>Vídeo</h1>
        <p>Corte, edição e conversão de vídeos.</p>
      </main>
    </ToolFrame>
  );
}
