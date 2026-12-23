import { X } from 'lucide-react';
import { useApp } from '../store';

/** What the user has to know but that belongs to no screen in particular. Stays until read. */
export function Toast() {
  const { message, dismiss } = useApp();
  if (!message) return null;
  return (
    <div className="toast" data-tone={message.tone} role={message.tone === 'error' ? 'alert' : 'status'}>
      <p>{message.text}</p>
      <button className="icon-button" aria-label="Fechar aviso" onClick={dismiss}>
        <X size={14} />
      </button>
    </div>
  );
}
