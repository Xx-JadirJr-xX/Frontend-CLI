import { Component, type ReactNode } from 'react';

/** Keeps a mistake in the interface from leaving an empty window. The conversations live in the main process and go on. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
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
        <p>Suas conversas continuam abertas, e nada do que você escreveu se perdeu. Se tentar de novo não resolver, recarregue: isso fecha os terminais e descarta arquivos não salvos.</p>
        <button className="button" data-kind="primary" onClick={() => this.setState({ error: null })}>
          Tentar de novo
        </button>
        <button className="button" onClick={() => location.reload()}>
          Recarregar a tela
        </button>
        <pre>{error.message}</pre>
      </main>
    );
  }
}
