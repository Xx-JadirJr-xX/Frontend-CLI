import { attempt } from '@platform/renderer/notices';
import { Paperclip } from 'lucide-react';
import { useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import type { ProviderId } from '@platform/shared/provider';
import { useApp } from '../store';
import { AttachmentList } from './AttachmentList';
import { attach } from './attachments';
import { useCompletion } from './useCompletion';

interface Props {
  /** Which message is being written: a conversation's id, or `new`. */
  draft: string;
  /** The project, for completing file names. */
  cwd: string | null;
  provider: ProviderId;
  committedOnly?: boolean;
  label: string;
  placeholder: string;
  rows: number;
  disabled?: boolean;
  /** False for the one of two conversations that the user is not in. */
  autoFocus?: boolean;
  field?: RefObject<HTMLTextAreaElement | null>;
  onSubmit: () => void;
  onEscape?: () => void;
  /** Controls under the text. */
  children: ReactNode;
}

const NONE: never[] = [];

/** Where messages are written, in a new conversation and in one under way. */
export function PromptField({ draft, cwd, provider, committedOnly = false, label, placeholder, rows, disabled, autoFocus = true, field: given, onSubmit, onEscape, children }: Props) {
  const text = useApp((state) => state.drafts[draft] ?? '');
  const attachments = useApp((state) => state.attachments[draft] ?? NONE);
  const { setDraft, addAttachments, removeAttachment } = useApp.getState();
  const [dragging, setDragging] = useState(false);
  const own = useRef<HTMLTextAreaElement>(null);
  const field = given ?? own;
  const completion = useCompletion(field, text, { cwd, provider, committedOnly }, (next) => setDraft(draft, next));

  const onPaste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files];
    // Copying from a page or a spreadsheet brings a picture of the text along. The text is what was meant.
    if (!files.length || event.clipboardData.types.includes('text/plain')) return;
    event.preventDefault();
    void attach(draft, files);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (!disabled) void attach(draft, event.dataTransfer.files);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (completion.onKeyDown(event)) return;
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onSubmit();
    } else if (event.key === 'Escape') onEscape?.();
  };
  return (
    <div
      className="composer-box"
      data-dragging={dragging || undefined}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setDragging(false)}
      onDrop={onDrop}
    >
      {completion.list}
      <AttachmentList attachments={attachments} onRemove={(id) => removeAttachment(draft, id)} />
      <textarea
        ref={field}
        autoFocus={autoFocus}
        rows={rows}
        aria-label={label}
        placeholder={placeholder}
        disabled={disabled}
        value={text}
        onChange={(event) => setDraft(draft, event.target.value)}
        role="combobox"
        aria-expanded={completion.open}
        aria-controls={completion.id}
        aria-autocomplete="list"
        aria-activedescendant={completion.open ? `${completion.id}-${completion.active}` : undefined}
        onSelect={completion.onSelect}
        onPaste={onPaste}
        onKeyDown={onKeyDown}
      />
      <div className="composer-row">
        <button
          type="button"
          className="icon-button"
          aria-label="Anexar arquivos"
          title="Anexar arquivos. Você também pode colar ou arrastar."
          disabled={disabled}
          onClick={() => attempt(window.app.pickAttachments().then((added) => addAttachments(draft, added)))}
        >
          <Paperclip size={16} />
        </button>
        {children}
      </div>
    </div>
  );
}
