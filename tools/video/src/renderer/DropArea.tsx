import { useState, type DragEvent, type ReactNode } from 'react';
import { attempt } from '@platform/renderer/notices';
import type { AddedMedia } from '@tool/shared/media';

/** A place that takes the files the user drags from the Explorer. */
export function DropArea({ className, onAdd, children }: { className: string; onAdd: (result: AddedMedia) => void; children: ReactNode }) {
  const [over, setOver] = useState(false);
  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  return (
    <div
      className={className}
      data-over={over || undefined}
      onDragOver={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        setOver(false);
        if (!hasFiles(event)) return;
        event.preventDefault();
        attempt(window.app.addDropped([...event.dataTransfer.files]).then(onAdd));
      }}
    >
      {children}
    </div>
  );
}
