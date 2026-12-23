import { attempt } from '@platform/renderer/notices';
import { useEffect, useState } from 'react';
import { PROVIDERS } from '@platform/shared/provider';
import type { ConversationHit } from '@tools/ia-desktop/shared/workspace';
import { useApp } from '../store';
import { folderName, formatAgo } from '@platform/renderer/ui/format';
import { Palette } from '@platform/renderer/palette/Palette';

/** Finds conversations by what was said in them, in every project. */
export function ConversationSearch() {
  const { openHistory } = useApp();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; hits: ConversationHit[]; unread: number } | null>(null);

  useEffect(() => {
    if (!query.trim()) {
      setFound(null);
      return;
    }
    let current = true;
    const search = async () => {
      const result = await window.app.searchConversations(query);
      if (!current) return;
      setFound({ query, ...result });
      // The first search reads the conversations as it goes, and shows more as they come.
      if (result.unread) await search();
    };
    const timer = setTimeout(() => attempt(search()), 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  /** Only what answers the text in the field now: Enter must never open an earlier result. */
  const current = found?.query === query ? found : null;
  return (
    <Palette
      label="Buscar nas conversas"
      placeholder="Procure por algo que foi dito em uma conversa"
      query={query}
      onQuery={setQuery}
      items={(current?.hits ?? []).map(({ entry, snippet }) => ({
        id: `${entry.provider}-${entry.nativeId}`,
        content: (
          <span className="palette-hit">
            <span className="palette-title">{entry.title}</span>
            <small>
              <Snippet text={snippet} />
            </small>
            <small>
              <b data-provider={entry.provider}>{PROVIDERS[entry.provider].name}</b> {folderName(entry.cwd)}, {formatAgo(entry.updatedAt)}
              {entry.archived && ', arquivada'}
            </small>
          </span>
        ),
        run: () => attempt(openHistory(entry)),
      }))}
      empty={!query.trim() ? 'A busca lê o que você e as IAs escreveram.' : !current || current.unread ? 'Procurando…' : 'Nada encontrado.'}
      note={current?.unread ? `Lendo mais ${current.unread} ${current.unread === 1 ? 'conversa' : 'conversas'}…` : undefined}
    />
  );
}

function Snippet({ text }: { text: string }) {
  return text.split(/(\u0001[^\u0002]*\u0002)/).map((part, index) => (part.startsWith('\u0001') ? <mark key={index}>{part.slice(1, -1)}</mark> : part));
}
