import { attempt } from '@platform/renderer/notices';
import { ConfirmDialog } from '@platform/renderer/ui/ConfirmDialog';
import { formatAgo } from '@platform/renderer/ui/format';
import { Menu } from '@platform/renderer/ui/Menu';
import { nameOfSource, PULL_VERDICTS } from '@platform/shared/pull';
import { GitPullRequest, Plus } from 'lucide-react';
import { useState } from 'react';
import type { ReviewSummary } from '@tool/shared/ipc';
import { load, openReview, startCreating, useReviews } from './store';

export function HomeScreen() {
  const reviews = useReviews((state) => state.reviews);
  const [deleting, setDeleting] = useState<ReviewSummary | null>(null);
  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Revisor de PR</h1>
          <p>Lê a mudança, compila e testa o aplicativo na tela, e diz se a PR pode entrar.</p>
        </div>
        <button className="button" data-kind="primary" onClick={startCreating}>
          <Plus size={16} aria-hidden /> Nova revisão
        </button>
      </header>
      {reviews?.length === 0 && (
        <div className="blank">
          <GitPullRequest size={32} aria-hidden />
          <h2>Nenhuma revisão ainda</h2>
          <p>Comece pelo endereço de uma PR do GitHub, ou por dois branches de uma pasta deste computador.</p>
        </div>
      )}
      {!!reviews?.length && (
        <ul className="review-list">
          {reviews.map((review) => (
            <li key={review.id}>
              <button onClick={() => attempt(openReview(review.id))}>
                <strong>{review.title || nameOfSource(review.source)}</strong>
                <span className="muted">
                  {review.title && `${nameOfSource(review.source)}, `}
                  {formatAgo(review.startedAt)}
                </span>
                <span className="verdict" data-pull={review.verdict ?? undefined}>
                  {review.running ? 'Em andamento' : review.verdict && PULL_VERDICTS[review.verdict]}
                </span>
              </button>
              <Menu label={`Mais ações para ${review.title || nameOfSource(review.source)}`} items={[{ label: 'Excluir', run: () => setDeleting(review) }]} />
            </li>
          ))}
        </ul>
      )}
      {deleting && (
        <ConfirmDialog title="Excluir esta revisão?" action="Excluir" onClose={() => setDeleting(null)} onConfirm={() => attempt(window.app.deleteReview(deleting.id).then(load))}>
          <p>O resultado, as imagens e os registros vão para a Lixeira. O pull request não muda.</p>
        </ConfirmDialog>
      )}
    </main>
  );
}
