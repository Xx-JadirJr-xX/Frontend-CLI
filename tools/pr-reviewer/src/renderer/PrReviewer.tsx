import type { Command } from '@platform/renderer/palette/commands';
import type { Place } from '@platform/renderer/shell/Rail';
import { ToolFrame } from '@platform/renderer/shell/ToolFrame';
import { attempt } from '@platform/renderer/notices';
import { useActivity } from '@platform/renderer/useActivity';
import { nameOfSource } from '@platform/shared/pull';
import { House, Plus } from 'lucide-react';
import { HomeScreen } from './HomeScreen';
import { NewReview } from './NewReview';
import { useAiStatuses } from './options';
import { ReviewScreen } from './ReviewScreen';
import { goHome, openReview, startCreating, useReviews } from './store';

export function PrReviewer() {
  const { review, reviews, creating } = useReviews();
  useAiStatuses();
  const running = review && !review.endedAt ? nameOfSource(review.source) : (reviews ?? []).filter(({ running: goes }) => goes).map(({ source }) => nameOfSource(source))[0];
  const asks = Boolean(review && !review.endedAt && review.asking);
  useActivity(running ? { text: asks ? 'Esperando você aprovar os comandos' : `Revisando ${running}`.slice(0, 200), tone: asks ? 'warn' : 'info' } : null);
  const commands: Command[] = [
    { id: 'new', title: 'Nova revisão', shortcut: 'Ctrl+N', run: startCreating },
    { id: 'home', title: 'Todas as revisões', shortcut: 'Alt+Home', run: goHome },
    ...(reviews ?? []).slice(0, 20).map(({ id, title, source }) => ({ id: `review-${id}`, title: `Abrir a revisão ${title || nameOfSource(source)}`, run: () => attempt(openReview(id)) })),
  ];
  const places: Place[] = [
    { id: 'home', label: 'Todas as revisões', icon: House, isCurrent: !review && !creating, shortcut: 'Alt+Home', run: goHome },
    { id: 'new', label: 'Nova revisão', icon: Plus, isCurrent: creating, shortcut: 'Ctrl+N', run: startCreating },
  ];
  return (
    <ToolFrame name={review ? review.info?.title || nameOfSource(review.source) : 'Revisor de PR'} commands={commands} searchLabel="Buscar revisões e comandos" places={places}>
      <div className="shell">{review ? <ReviewScreen key={review.id} review={review} /> : creating ? <NewReview /> : <HomeScreen />}</div>
    </ToolFrame>
  );
}
