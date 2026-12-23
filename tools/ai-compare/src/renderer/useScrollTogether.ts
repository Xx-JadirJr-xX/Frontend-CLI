import { useRef, type UIEvent } from 'react';

/**
 * Columns that scroll as one, each by the same share of its own height, so that they all reach the
 * end together. Goes on the element around them.
 */
export function useScrollTogether(enabled: boolean) {
  const box = useRef<HTMLDivElement>(null);
  /** Where each column was put from here, to tell that apart from the user moving it. */
  const put = useRef(new WeakMap<Element, number>());
  const onScroll = ({ currentTarget: source }: UIEvent<HTMLElement>) => {
    const expected = put.current.get(source);
    put.current.delete(source);
    if (!enabled || (expected !== undefined && Math.abs(expected - source.scrollTop) < 2)) return;
    const room = source.scrollHeight - source.clientHeight;
    const share = room > 0 ? source.scrollTop / room : 0;
    for (const column of box.current?.querySelectorAll('[data-column]') ?? []) {
      if (column === source) continue;
      const top = share * (column.scrollHeight - column.clientHeight);
      if (Math.abs(column.scrollTop - top) < 1) continue;
      column.scrollTop = top;
      put.current.set(column, column.scrollTop);
    }
  };
  return { box, onScroll };
}
