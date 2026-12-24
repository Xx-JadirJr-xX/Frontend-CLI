import type { LucideIcon } from 'lucide-react';

/** Somewhere to go in the app, or the few things done from everywhere in it. */
export interface Place {
  id: string;
  label: string;
  icon: LucideIcon;
  isCurrent?: boolean;
  /** Only told to the user. The key itself belongs to the command. */
  shortcut?: string;
  /** Something there is waiting: how many, and what to call it. */
  waiting?: { count: number; text: string } | null;
  /** What is going on there by itself, for a dot that says so. */
  working?: string | null;
  /** At the foot, with what is about the app and not about the work. */
  atEnd?: boolean;
  run: () => void;
}

/** The column of icons at the left of every app. */
export function Rail({ places }: { places: Place[] }) {
  const button = ({ id, label, icon: Icon, isCurrent, shortcut, waiting, working, run }: Place) => (
    <button key={id} aria-label={waiting || working ? `${label} (${waiting?.text ?? working})` : label} aria-current={isCurrent ? 'page' : undefined} onClick={run}>
      <Icon size={20} strokeWidth={1.7} aria-hidden />
      {waiting ? <b aria-hidden>{waiting.count}</b> : working && <i aria-hidden />}
      <span className="rail-tip" aria-hidden>
        {label}
        {shortcut && <kbd>{shortcut}</kbd>}
        {(waiting ?? working) && <small>{waiting?.text ?? working}</small>}
      </span>
    </button>
  );
  return (
    <nav className="rail" aria-label="Partes do programa">
      {places.filter(({ atEnd }) => !atEnd).map(button)}
      <span className="rail-gap" />
      {places.filter(({ atEnd }) => atEnd).map(button)}
    </nav>
  );
}

/** How many of the AIs still need something, for the icon that leads there. */
export const pendingPlace = (count: number): Place['waiting'] => (count > 0 ? { count, text: count === 1 ? '1 pendência' : `${count} pendências` } : null);
