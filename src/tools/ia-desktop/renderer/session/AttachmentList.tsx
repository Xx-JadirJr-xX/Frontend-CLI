import { File, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Attachment } from '@platform/shared/session';

export function AttachmentList({ attachments, onRemove }: { attachments: Attachment[]; onRemove?: (id: string) => void }) {
  if (!attachments.length) return null;
  return (
    <ul className="attachments" aria-label="Anexos">
      {attachments.map((attachment) => (
        <li key={attachment.id} data-kind={attachment.kind} title={attachment.kind === 'file' ? attachment.path : attachment.name}>
          {attachment.kind === 'image' ? (
            <Picture attachment={attachment} />
          ) : (
            <span className="attachment-file">
              <File size={14} aria-hidden /> {attachment.name}
            </span>
          )}
          {onRemove && (
            <button type="button" className="icon-button" aria-label={`Tirar ${attachment.name}`} onClick={() => onRemove(attachment.id)}>
              <X size={13} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Picture({ attachment: { id, name } }: { attachment: Attachment }) {
  /** undefined while loading, null when it is gone. */
  const [source, setSource] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let current = true;
    window.app.previewAttachment(id).then(
      (data) => current && setSource(data),
      () => current && setSource(null),
    );
    return () => {
      current = false;
    };
  }, [id]);
  if (source === undefined) return <span className="attachment-file">…</span>;
  return source ? <img src={source} alt={name} /> : <span className="attachment-file">{name}</span>;
}
