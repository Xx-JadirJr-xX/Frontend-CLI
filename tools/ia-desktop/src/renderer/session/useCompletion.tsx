import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { fuzzyFilter } from '@platform/shared/fuzzy';
import type { ProviderId } from '@platform/shared/provider';
import { complete, findTrigger, mention, type Trigger } from './completion';

export interface Suggestion {
  /** What goes into the text. */
  insert: string;
  title: string;
  detail: string;
}

const LIMIT = 12;

interface Context {
  /** null before a folder is chosen. */
  cwd: string | null;
  provider: ProviderId;
  /** The agent will work on a new copy, which has nothing that is not in a commit. */
  committedOnly: boolean;
}

async function suggest({ kind, query }: Trigger, { provider, cwd, committedOnly }: Context & { cwd: string }): Promise<Suggestion[]> {
  if (kind === 'command') {
    const commands = await window.app.listCommands(provider, cwd);
    return fuzzyFilter(query, commands, ({ name }) => name)
      .slice(0, LIMIT)
      .map(({ item: { name, description } }) => ({ insert: `/${name}`, title: `/${name}`, detail: description }));
  }
  const paths = await window.app.searchFiles(cwd, query, LIMIT, committedOnly);
  return paths.map((path) => {
    const slash = path.lastIndexOf('/');
    return { insert: mention(path), title: path.slice(slash + 1), detail: path.slice(0, Math.max(0, slash)) };
  });
}

/** Suggestions for what is being typed at the caret, and the keys that choose one. */
export function useCompletion(field: RefObject<HTMLTextAreaElement | null>, text: string, { cwd, provider, committedOnly }: Context, onChange: (text: string) => void) {
  /** Two conversations on the screen each have their own list. */
  const id = useId();
  const [caret, setCaret] = useState(0);
  const [found, setFound] = useState<{ for: string; list: Suggestion[] } | null>(null);
  const [active, setActive] = useState(0);
  /** Escape hides the list until something else is typed. */
  const [dismissed, setDismissed] = useState<string | null>(null);
  /** What was completed and is not in the field yet. */
  const chosen = useRef<{ text: string; caret: number } | null>(null);
  const trigger: Trigger | null = findTrigger(text, caret);
  const key = trigger && cwd ? JSON.stringify([provider, cwd, committedOnly, trigger.kind, trigger.start, trigger.query]) : null;
  /** Only while they answer what is in the field now: Enter must never insert an earlier result. */
  const suggestions = found?.for === key ? found!.list : [];

  useEffect(() => {
    if (!trigger || !cwd || !key) return;
    let current = true;
    suggest(trigger, { provider, cwd, committedOnly }).then(
      (list) => {
        if (!current) return;
        setActive(0);
        setFound({ for: key, list });
      },
      // Writing goes on without suggestions.
      () => {},
    );
    return () => {
      current = false;
    };
    // `key` says everything that matters here.
  }, [key]);

  const open = key !== null && key !== dismissed && suggestions.length > 0;
  const choose = (suggestion: Suggestion) => {
    if (!trigger) return;
    const next = complete(text, caret, trigger, suggestion.insert);
    onChange(next.text);
    setCaret(next.caret);
    chosen.current = next;
  };
  // As soon as the new text is in the field. Any later, and it would move the caret back from what was typed since.
  useLayoutEffect(() => {
    if (chosen.current?.text !== text) return;
    const { caret: at } = chosen.current;
    chosen.current = null;
    field.current?.focus();
    field.current?.setSelectionRange(at, at);
  });
  /** Returns whether the key was for the list. */
  const onKeyDown = (event: KeyboardEvent): boolean => {
    if (!open || event.nativeEvent.isComposing) return false;
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step) setActive((active + step + suggestions.length) % suggestions.length);
    else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') choose(suggestions[active]!);
    else if (event.key === 'Escape') setDismissed(key);
    else return false;
    event.preventDefault();
    return true;
  };
  return {
    id,
    open,
    active,
    onKeyDown,
    onSelect: () => setCaret(field.current?.selectionStart ?? 0),
    list: open && (
      <ul className="completions" id={id} role="listbox" aria-label="Sugestões para completar">
        {suggestions.map((suggestion, index) => (
          <li
            key={suggestion.insert}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            onPointerMove={() => index !== active && setActive(index)}
            // Keeps the focus in the field.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => choose(suggestion)}
          >
            <span>{suggestion.title}</span>
            <small>{suggestion.detail}</small>
          </li>
        ))}
      </ul>
    ),
  };
}
