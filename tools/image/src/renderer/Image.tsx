import { ToolFrame } from '@platform/renderer/shell/ToolFrame';

export function Image() {
  return (
    <ToolFrame name="Imagem" commands={[]} searchLabel="Buscar comandos">
      <main className="image">
        <h1>Imagem</h1>
        <p>Edição e conversão de imagens.</p>
      </main>
    </ToolFrame>
  );
}
