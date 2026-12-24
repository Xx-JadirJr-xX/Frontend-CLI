import { useEffect, useRef, type ReactNode } from 'react';
import { useCommonCommands, type Command } from '../palette/commands';
import { CommandPalette } from '../palette/Palette';
import { usePalette } from '../palette/usePalette';
import { Rail, type Place } from './Rail';
import { matchesShortcut } from './shortcuts';
import { TitleBar } from './TitleBar';

interface Props {
  /** What the title bar calls this place. */
  name: ReactNode;
  commands: Command[];
  /** What the search in the title bar finds. */
  searchLabel: string;
  /** What the icons at the left lead to. */
  places?: Place[];
  /** Under everything, the state of things at a glance: a `footer` with the class `statusbar`. */
  status?: ReactNode;
  /** Buttons of the tool in the title bar. */
  actions?: ReactNode;
  /** Before there is anything to search or to do, only the name is left. */
  plain?: boolean;
  /** Only in the workstation itself, which has no way back to itself. */
  home?: boolean;
  children: ReactNode;
}

/** What is around every tool: the title bar, the palette and the shortcuts. */
export function ToolFrame({ name, commands, searchLabel, places, status, actions, plain = false, home = false, children }: Props) {
  const common = useCommonCommands(home);
  const all = plain ? common : [...commands, ...common];
  const palette = usePalette((state) => state.mode);
  const latest = useRef(all);
  latest.current = all;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const command = latest.current.find(({ shortcut }) => shortcut && matchesShortcut(event, shortcut));
      if (!command) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('.xterm') && !command.everywhere) return;
      // The user is choosing a key combination in the settings.
      if (target?.closest('[data-recording]')) return;
      // A question on the screen comes first.
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      event.stopPropagation();
      command.run();
    };
    // Before the fields and the terminal, which would type the key.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
  return (
    <div className="app">
      <TitleBar name={name} searchLabel={searchLabel} actions={plain ? null : actions} plain={plain} home={home} />
      {palette === 'commands' && <CommandPalette commands={all} />}
      {!plain && places && <Rail places={places} />}
      <div className="app-body">{children}</div>
      {!plain && status}
    </div>
  );
}
