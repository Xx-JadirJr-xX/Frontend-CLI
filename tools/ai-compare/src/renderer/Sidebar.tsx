import { ChartColumn, LoaderCircle, Plus, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { attempt } from '@platform/renderer/notices';
import { formatAgo } from '@platform/renderer/ui/format';
import { PROVIDER_IDS, isReady } from '@platform/shared/provider';
import { TIE, type Summary } from '@tool/shared/comparison';
import { show, useApp } from './store';

function resultOf({ answers, winner }: Summary): string {
  if (winner === TIE) return 'Empate';
  return answers.find(({ id }) => id === winner)?.modelName ?? `${answers.length} modelos`;
}

/** Ids of the comparisons with the text. null while nothing is searched. */
function useFound(text: string, history: Summary[]): Set<string> | null {
  const [found, setFound] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!text.trim()) return setFound(null);
    let current = true;
    const timer = setTimeout(() => attempt(window.app.searchComparisons(text).then((ids) => current && setFound(new Set(ids)))), 150);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text, history]);
  return found;
}

export function Sidebar() {
  const { view, history, work, statuses } = useApp(useShallow(({ view, history, work, statuses }) => ({ view, history, work, statuses })));
  const [text, setText] = useState('');
  const found = useFound(text, history);
  const listed = found ? history.filter(({ id }) => found.has(id)) : history;
  const missing = PROVIDER_IDS.filter((id) => statuses[id] && !isReady(statuses[id])).length;
  return (
    <nav className="history" aria-label="Comparações">
      <button className="button" title="Nova comparação (Ctrl+N)" aria-current={view.screen === 'new'} onClick={() => show({ screen: 'new' })}>
        <Plus size={15} aria-hidden /> Nova comparação
      </button>
      <input type="search" aria-label="Buscar no histórico" placeholder="Buscar no histórico" maxLength={500} value={text} onChange={(event) => setText(event.target.value)} />
      <ul>
        {listed.map((summary) => (
          <li key={summary.id}>
            <button aria-current={view.screen === 'comparison' && view.id === summary.id} onClick={() => show({ screen: 'comparison', id: summary.id })}>
              <span>{summary.title}</span>
              <small>
                {work?.comparison === summary.id && <LoaderCircle size={11} className="spin" aria-label="Em andamento" />} {resultOf(summary)} · {formatAgo(summary.createdAt)}
              </small>
            </button>
          </li>
        ))}
        {!listed.length && <li className="hint">{found ? 'Nada encontrado.' : 'As comparações ficam guardadas aqui.'}</li>}
      </ul>
      <button className="history-link" aria-current={view.screen === 'scoreboard'} onClick={() => show({ screen: 'scoreboard' })}>
        <ChartColumn size={15} aria-hidden /> Placar
      </button>
      <button className="history-link" aria-current={view.screen === 'environment'} onClick={() => show({ screen: 'environment' })}>
        <Settings2 size={15} aria-hidden /> Ambiente {missing > 0 && <small>{missing === 1 ? '1 IA não está pronta' : 'Nenhuma IA pronta'}</small>}
      </button>
    </nav>
  );
}
