import { errorText } from '@platform/renderer/ui/format';
import { useEffect, useRef, useState } from 'react';
import type { Board } from '@tool/shared/model';

/** How a board of the prototype looks. Drawn only when it comes into view, because each one opens a page. */
export function BoardPicture({ projectId, board }: { projectId: string; board: Board }) {
  const frame = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [picture, setPicture] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => entries.some(({ isIntersecting }) => isIntersecting) && setNear(true), { rootMargin: '200px' });
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    let current = true;
    window.app.boardPicture(projectId, board.id).then(
      (data) => current && setPicture(data),
      (reason: unknown) => current && setError(errorText(reason)),
    );
    return () => {
      current = false;
    };
  }, [near, projectId, board.id]);
  return (
    <div ref={frame} className="board-picture">
      {picture ? <img src={picture} alt={`Tela ${board.title}`} /> : error ? <p className="error">{error}</p> : <span className="muted">Abrindo…</span>}
    </div>
  );
}
