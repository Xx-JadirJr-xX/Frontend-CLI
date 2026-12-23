import { attempt } from '@platform/renderer/notices';
import { ArrowLeft, Camera, CircleAlert, ExternalLink, RotateCw } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PREVIEW_PARTITION, toUrl } from '@tools/ia-desktop/shared/preview';
import type { SessionSnapshot } from '@platform/shared/session';
import { focusComposer } from '../session/focus';
import { useApp } from '../store';
import { previewKey, setPreviewUrl, usePreviews, watchOutput } from './previews';

/** What is used of Electron's element, which has no types for the page. */
interface WebviewElement extends HTMLElement {
  reload(): void;
  goBack(): void;
  canGoBack(): boolean;
  loadURL(url: string): Promise<void>;
  capturePage(): Promise<{ toDataURL(): string }>;
}

const WIDTHS = { full: 'Largura toda', tablet: 'Tablet (768)', phone: 'Celular (375)' };
const PIXELS: Record<keyof typeof WIDTHS, string> = { full: '100%', tablet: '768px', phone: '375px' };
const MAX_ERRORS = 30;
const NONE: string[] = [];

/** The site being worked on, next to the conversation about it. */
export function PreviewTab({ session }: { session: SessionSnapshot }) {
  const { cwd, items, id } = session;
  const url = usePreviews((state) => state.urls[previewKey(cwd)]);
  const suggested = usePreviews((state) => state.suggested[previewKey(cwd)] ?? NONE);

  useEffect(() => {
    for (const item of items.slice(-30)) if (item.kind === 'tool' && item.tool === 'command') watchOutput(cwd, item.output);
  }, [cwd, items]);

  if (url) return <Site key={cwd} cwd={cwd} url={url} sessionId={id} />;
  return (
    <>
      <Address key="empty" current="" onGo={(next) => setPreviewUrl(cwd, next)} />
      <div className="panel-note preview-empty">
        <p>Inicie o servidor do projeto no terminal, ou peça à IA, e abra o endereço aqui.</p>
        {suggested.map((address) => (
          <button key={address} className="button" onClick={() => setPreviewUrl(cwd, address)}>
            Abrir {address.replace(/^https?:\/\//, '')}
          </button>
        ))}
      </div>
    </>
  );
}

function Address({ current, onGo }: { current: string; onGo: (url: string) => void }) {
  const [typed, setTyped] = useState(current);
  const [invalid, setInvalid] = useState(false);
  // Only when the site goes somewhere else. An effect would also run when the tool is shown again, over what is being typed.
  const [known, setKnown] = useState(current);
  if (known !== current) {
    setKnown(current);
    setTyped(current);
  }
  const go = (event: FormEvent) => {
    event.preventDefault();
    const url = toUrl(typed);
    setInvalid(!url);
    if (url) onGo(url);
  };
  return (
    <form className="preview-address" onSubmit={go}>
      <input
        className="field"
        aria-label="Endereço"
        aria-invalid={invalid}
        placeholder="localhost:3000"
        spellCheck={false}
        value={typed}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setTyped(event.target.value)}
      />
    </form>
  );
}

function Site({ cwd, url, sessionId }: { cwd: string; url: string; sessionId: string }) {
  const view = useRef<WebviewElement>(null);
  /** The element keeps going by itself. Changing its address on every link would load each page twice. */
  const [first] = useState(url);
  const [failure, setFailure] = useState<{ url: string; reason: string } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [width, setWidth] = useState<keyof typeof WIDTHS>('full');
  const { addAttachments, setDraft } = useApp();

  const followed = useRef<WebviewElement>(null);
  useEffect(() => {
    const element = view.current!;
    // The site goes on while the tool is hidden, so it is followed for as long as the element exists.
    if (followed.current === element) return;
    followed.current = element;
    const listeners: Record<string, (event: Event) => void> = {
      'did-navigate': (event) => {
        setPreviewUrl(cwd, (event as Event & { url: string }).url);
        setErrors([]);
      },
      'did-navigate-in-page': (event) => {
        const { url: next, isMainFrame } = event as Event & { url: string; isMainFrame: boolean };
        // A widget inside the page moves around too.
        if (isMainFrame) setPreviewUrl(cwd, next);
      },
      'did-start-loading': () => setFailure(null),
      'did-fail-load': (event) => {
        const { errorCode, errorDescription, validatedURL, isMainFrame } = event as Event & { errorCode: number; errorDescription: string; validatedURL: string; isMainFrame: boolean };
        // -3 is a load the user or the page gave up on.
        if (isMainFrame && errorCode !== -3) setFailure({ url: validatedURL, reason: errorDescription });
      },
      'console-message': (event) => {
        const { level, message, line, sourceId } = event as Event & { level: number | string; message: string; line: number; sourceId: string };
        if (level !== 3 && level !== 'error') return;
        setErrors((known) => [...known, `${message}${sourceId ? ` (${sourceId}:${line})` : ''}`].slice(-MAX_ERRORS));
      },
    };
    for (const [name, listener] of Object.entries(listeners)) element.addEventListener(name, listener);
  }, [cwd]);

  const go = (next: string) => {
    // A failed load rejects too, and is already told by the event.
    view.current?.loadURL(next).catch(() => {});
  };
  const capture = async () => {
    const image = await view.current!.capturePage();
    // The page has no Node, and with it no `toPNG`.
    const encoded = atob(image.toDataURL().split(',')[1]!);
    addAttachments(sessionId, [await window.app.attachImage('previa.png', Uint8Array.from(encoded, (char) => char.charCodeAt(0)))]);
    focusComposer();
  };
  const quoteErrors = () => {
    setDraft(sessionId, (draft) => [draft.trimEnd(), `Erros no console em ${url}:\n${errors.map((error) => `- ${error}`).join('\n')}`].filter(Boolean).join('\n\n'));
    focusComposer();
  };
  return (
    <>
      <div className="panel-bar">
        <button className="icon-button" aria-label="Voltar" onClick={() => view.current?.canGoBack() && view.current.goBack()}>
          <ArrowLeft size={15} />
        </button>
        <button className="icon-button" aria-label="Recarregar" onClick={() => (failure ? go(failure.url) : view.current?.reload())}>
          <RotateCw size={14} />
        </button>
        <Address current={failure?.url ?? url} onGo={go} />
        <button className="icon-button" aria-label="Abrir no navegador" title="Abrir no navegador" onClick={() => attempt(window.app.openExternal(url))}>
          <ExternalLink size={14} />
        </button>
      </div>
      <div className="panel-bar preview-tools">
        <select aria-label="Largura da prévia" value={width} onChange={(event) => setWidth(event.target.value as keyof typeof WIDTHS)}>
          {Object.entries(WIDTHS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        {errors.length > 0 && (
          <button className="button" onClick={quoteErrors}>
            <CircleAlert size={14} aria-hidden /> Citar {errors.length === 1 ? '1 erro' : `${errors.length} erros`}
          </button>
        )}
        <button className="button" disabled={failure !== null} onClick={() => attempt(capture())}>
          <Camera size={14} aria-hidden /> Anexar print
        </button>
      </div>
      {failure && (
        <p className="panel-note" role="alert">
          Não foi possível abrir {failure.url}. Confira se o servidor está rodando. ({failure.reason})
        </p>
      )}
      <div className="preview" hidden={failure !== null}>
        <webview ref={view as never} src={first} partition={PREVIEW_PARTITION} style={{ width: PIXELS[width] }} />
      </div>
    </>
  );
}
