import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fuzzyFilter } from '@platform/shared/fuzzy';
import type { Command } from './commands';
import { usePalette } from './usePalette';

const MAX_RESULTS = 50;

export function CommandPalette({ commands }: { commands: Command[] }) {
  const [query, setQuery] = useState('');
  const results = useMemo(() => fuzzyFilter(query, commands, ({ title }) => title).slice(0, MAX_RESULTS), [query, commands]);
  return (
    <Palette
      label="Comandos"
      placeholder="Digite um comando ou o nome de uma conversa"
      query={query}
      onQuery={setQuery}
      items={results.map(({ item, match }) => ({
        id: item.id,
        content: (
          <>
            <span className="palette-title">
              <Marked text={item.title} positions={match.positions} />
            </span>
            {item.shortcut && <kbd>{item.shortcut}</kbd>}
          </>
        ),
        run: item.run,
      }))}
      empty="Nenhum comando com esse nome."
    />
  );
}

export function Marked({ text, positions }: { text: string; positions: number[] }) {
  const marked = new Set(positions);
  return Array.from(text, (char, index) => (marked.has(index) ? <b key={index}>{char}</b> : char));
}

export interface PaletteItem {
  id: string;
  content: ReactNode;
  run: () => void;
}

interface Props {
  label: string;
  placeholder: string;
  query: string;
  onQuery: (query: string) => void;
  items: PaletteItem[];
  empty: string;
  /** Said under the list. */
  note?: string | undefined;
}

/** A field with a list under it. The arrows move, Enter chooses, Escape gives up. */
export function Palette({ label, placeholder, query, onQuery, items, empty, note }: Props) {
  const close = usePalette((state) => state.close);
  const dialog = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState(0);
  const selected = Math.min(active, Math.max(0, items.length - 1));

  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    setActive(0);
  }, [query]);
  useEffect(() => {
    // Returns a promise in recent Chromium, which React would take for a cleanup function.
    void document.getElementById(`palette-${selected}`)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const choose = (item: PaletteItem | undefined) => {
    if (!item) return;
    // Closed first, so the focus the command asks for is not taken back.
    dialog.current?.close();
    // The event that the dialog closed comes later, when a command may already have changed the whole screen.
    close();
    item.run();
  };
  return (
    <dialog ref={dialog} className="palette" aria-label={label} onClose={close} onClick={(event) => event.target === dialog.current && dialog.current?.close()}>
      <input
        autoFocus
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={items.length ? `palette-${selected}` : undefined}
        aria-label={label}
        placeholder={placeholder}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') setActive((selected + 1) % Math.max(1, items.length));
          else if (event.key === 'ArrowUp') setActive((selected - 1 + items.length) % Math.max(1, items.length));
          else if (event.key === 'Enter' && !event.nativeEvent.isComposing) choose(items[selected]);
          else return;
          event.preventDefault();
        }}
      />
      <ul id="palette-list" role="listbox" aria-label={label}>
        {items.map((item, index) => (
          <li
            key={item.id}
            id={`palette-${index}`}
            role="option"
            aria-selected={index === selected}
            onPointerMove={() => index !== selected && setActive(index)}
            onClick={() => choose(item)}
          >
            {item.content}
          </li>
        ))}
      </ul>
      {items.length === 0 && <p className="panel-note">{empty}</p>}
      {note && (
        <p className="palette-note" role="status">
          {note}
        </p>
      )}
    </dialog>
  );
}
