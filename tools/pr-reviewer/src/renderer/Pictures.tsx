import { useEffect, useRef, useState } from 'react';
import { attempt } from '@platform/renderer/notices';

/** The proofs of a scenario. Each one opens in full size. */
export function Pictures({ id, names }: { id: string; names: string[] }) {
  const [shown, setShown] = useState<{ name: string; data: string } | null>(null);
  if (!names.length) return null;
  return (
    <div className="pictures">
      {names.map((name) => (
        <Picture key={name} id={id} name={name} onOpen={(data) => setShown({ name, data })} />
      ))}
      {shown && <Large {...shown} onClose={() => setShown(null)} />}
    </div>
  );
}

function Picture({ id, name, onOpen }: { id: string; name: string; onOpen: (data: string) => void }) {
  const [data, setData] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    attempt(window.app.picture(id, name).then((next) => current && setData(next)));
    return () => {
      current = false;
    };
  }, [id, name]);
  return (
    <button type="button" disabled={!data} onClick={() => data && onOpen(data)}>
      {data && <img src={data} alt="" />}
      <span>{name.replace(/\.png$/, '')}</span>
    </button>
  );
}

function Large({ name, data, onClose }: { name: string; data: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="large-picture" aria-label={name} onClose={onClose}>
      <img src={data} alt={name} />
      <button className="button" autoFocus onClick={() => dialog.current?.close()}>
        Fechar
      </button>
    </dialog>
  );
}
