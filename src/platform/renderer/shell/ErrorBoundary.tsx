import { Component, type ReactNode } from 'react';

/** Keeps a mistake in one tool from leaving an empty window. What runs in the main process goes on. `onLeave` is the way out to the others. */
export class ErrorBoundary extends Component<{ children: ReactNode; onLeave?: () => void }, { error: Error | null }> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="crash" role="alert">
        <h1>A tela parou de funcionar</h1>
        <p>O que estava em andamento continua. Se tentar de novo não resolver, recarregue: isso fecha os terminais e descarta arquivos não salvos.</p>
        <button className="button" data-kind="primary" onClick={() => this.setState({ error: null })}>
          Tentar de novo
        </button>
        {this.props.onLeave && (
          <button
            className="button"
            onClick={() => {
              this.props.onLeave?.();
              // Coming back is another try.
              this.setState({ error: null });
            }}
          >
            Ir para o início
          </button>
        )}
        <button className="button" onClick={() => location.reload()}>
          Recarregar a tela
        </button>
        <pre>{error.message}</pre>
      </main>
    );
  }
}
