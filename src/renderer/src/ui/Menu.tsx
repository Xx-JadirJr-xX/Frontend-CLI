import { Ellipsis } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

export interface MenuItem {
  label: string;
  run: () => void;
}

/** A button with three dots and the actions behind it. */
export function Menu({ label, items }: { label: string; items: MenuItem[] }) {
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const close = (refocus: boolean) => {
    setPlace(null);
    if (refocus) button.current?.focus();
  };

  useEffect(() => {
    if (!place) return;
    list.current?.querySelector('button')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!list.current?.contains(event.target as Node) && !button.current?.contains(event.target as Node)) setPlace(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [place]);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step) {
      const options = [...list.current!.querySelectorAll('button')];
      options[(options.indexOf(document.activeElement as HTMLButtonElement) + step + options.length) % options.length]?.focus();
    } else if (event.key === 'Escape') close(true);
    else if (event.key === 'Tab') return close(false);
    else return;
    event.preventDefault();
  };
  const toggle = () => {
    if (place) return close(true);
    const box = button.current!.getBoundingClientRect();
    const height = items.length * 32 + 12;
    // Above the button when there is no room under it.
    setPlace({ top: box.bottom + height > window.innerHeight ? box.top - height : box.bottom + 2, left: box.left });
  };
  return (
    <>
      <button ref={button} className="icon-button" aria-label={label} aria-haspopup="menu" aria-expanded={place !== null} onClick={toggle}>
        <Ellipsis size={15} />
      </button>
      {place && (
        <div ref={list} className="menu" role="menu" aria-label={label} style={place} onKeyDown={onKeyDown}>
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              onClick={() => {
                close(true);
                item.run();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
