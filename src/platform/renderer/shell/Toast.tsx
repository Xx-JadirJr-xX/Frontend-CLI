import { X } from 'lucide-react';
import { useNotice } from '../notices';

/** Stays until read. */
export function Toast() {
  const notice = useNotice((state) => state.notice);
  if (!notice) return null;
  return (
    <div className="toast" data-tone={notice.tone} role={notice.tone === 'error' ? 'alert' : 'status'}>
      <p>{notice.text}</p>
      <button className="icon-button" aria-label="Fechar aviso" onClick={() => useNotice.setState({ notice: null })}>
        <X size={14} />
      </button>
    </div>
  );
}
