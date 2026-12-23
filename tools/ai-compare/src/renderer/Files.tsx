import { File, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Attachment } from '@platform/shared/session';

/** The files that go with a request. */
export function Files({ attachments, onRemove }: { attachments: Attachment[]; onRemove?: (id: string) => void }) {
  if (!attachments.length) return null;
  return (
    <ul className="files" aria-label="Anexos">
      {attachments.map(({ id, name, kind }) => (
        <li key={id}>
          {kind === 'image' ? <Picture id={id} name={name} /> : <File size={14} aria-hidden />}
          <span>{name}</span>
          {onRemove && (
            <button type="button" className="icon-button" aria-label={`Tirar ${name}`} onClick={() => onRemove(id)}>
              <X size={13} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Picture({ id, name }: { id: string; name: string }) {
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    window.app.previewAttachment(id).then(
      (data) => current && setSource(data),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [id]);
  return source && <img src={source} alt={name} />;
}
