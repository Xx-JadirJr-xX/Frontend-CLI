import { useEffect } from 'react';
import { attempt } from '@platform/renderer/notices';
import { shifted, clampRect } from '@tool/shared/edits';
import { openCopied } from './Home';
import { changeMark, changeShape, commit, currentEdits, currentSize, pickTool, redoStep, removeMark, undoStep, useEditor, type Tool } from './store';

export const TOOL_KEYS: Record<Tool, string> = { select: 'V', crop: 'C', size: 'S', adjust: 'J', arrow: 'A', box: 'R', text: 'T', number: 'N', hide: 'E' };

const STEPS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

interface Actions {
  copy: () => Promise<void>;
  zoomBy: (factor: number) => void;
}

/** Shortcuts that would be in the way of a text field, so they are not in the list of commands. */
export function useEditorKeys(active: boolean, { copy, zoomBy }: Actions): void {
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.defaultPrevented || document.querySelector('dialog[open]') || target?.closest('input:not([type=range], [type=checkbox], [type=radio]), textarea, select, [role=menu]')) return;
      const { editing, selected, tool, crop } = useEditor.getState();
      const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
      const run = (action: () => void) => {
        event.preventDefault();
        action();
      };
      if (event.ctrlKey && !event.altKey) {
        if (key === 'V' && !event.shiftKey) return run(openCopied);
        if (!editing) return;
        if (key === 'Z') return run(event.shiftKey ? redoStep : undoStep);
        if (key === 'Y') return run(redoStep);
        // Text of the page that is selected comes first.
        if (key === 'C' && !event.shiftKey && !getSelection()?.toString()) return run(() => attempt(copy()));
        return;
      }
      if (!editing || event.altKey || event.metaKey) return;
      const step = STEPS[event.key];
      if (step && target?.matches('input')) return;
      if (step && selected) {
        const [dx, dy] = step.map((value) => value * (event.shiftKey ? 10 : 1)) as [number, number];
        return run(() => commit(changeMark(currentEdits(), selected, (mark) => shifted(mark, dx, dy)), `move:${selected}`));
      }
      if (step && tool === 'crop' && crop) {
        const [dx, dy] = step.map((value) => value * (event.shiftKey ? 10 : 1)) as [number, number];
        const size = currentSize();
        return run(() => useEditor.setState({ crop: clampRect({ ...crop, x: Math.min(size.width - crop.width, crop.x + dx), y: Math.min(size.height - crop.height, crop.y + dy) }, size) }));
      }
      if (key === 'Delete' || key === 'Backspace') return selected ? run(() => removeMark(selected)) : undefined;
      if (key === 'Enter' && tool === 'crop' && crop && !target?.closest('button')) return run(() => changeShape({ type: 'crop', rect: crop }));
      if (key === 'Escape') {
        if (crop) return run(() => useEditor.setState({ crop: null }));
        if (selected) return run(() => useEditor.setState({ selected: null }));
        return run(() => pickTool('select'));
      }
      if (key === '+' || key === '=') return run(() => zoomBy(1.25));
      if (key === '-') return run(() => zoomBy(0.8));
      if (key === '0') return run(() => useEditor.setState({ zoom: 'fit' }));
      if (key === '1') return run(() => useEditor.setState({ zoom: 1 }));
      const chosen = (Object.keys(TOOL_KEYS) as Tool[]).find((tool) => TOOL_KEYS[tool] === key);
      if (chosen && !event.shiftKey) run(() => pickTool(chosen));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, copy, zoomBy]);
}
