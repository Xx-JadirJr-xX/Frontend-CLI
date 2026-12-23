import { ToolFrame } from '@platform/renderer/shell/ToolFrame';

export function DesignerReview() {
  return (
    <ToolFrame name="Designer Review" commands={[]} searchLabel="Buscar comandos">
      <main className="designer-review">
        <h1>Designer Review</h1>
        <p>Compara a aplicação de verdade com o protótipo e aponta o que ficou diferente.</p>
      </main>
    </ToolFrame>
  );
}
