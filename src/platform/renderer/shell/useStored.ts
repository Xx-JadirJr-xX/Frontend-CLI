import { useCallback, useState } from 'react';

/** A width that is still there when the app opens again. */
export function useStored(key: string, initial: number): [number, (value: number) => void] {
  const name = `ia-desktop.layout.${key}`;
  const [value, setValue] = useState(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(name) ?? 'null');
      return typeof saved === 'number' ? saved : initial;
    } catch {
      return initial;
    }
  });
  const store = useCallback(
    (next: number) => {
      setValue(next);
      localStorage.setItem(name, JSON.stringify(next));
    },
    [name],
  );
  return [value, store];
}
