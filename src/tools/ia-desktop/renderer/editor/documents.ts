import { tell } from '@platform/renderer/notices';
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorSelection, EditorState, type Extension, type TransactionSpec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { create } from 'zustand';
import { highlighter, languageOfFile } from '@platform/renderer/code/highlight';
import { lineEnding } from '@platform/renderer/code/lineEnding';
import { askFocus, focusAsked } from '../shell/focusRequest';
import { useLayout } from '../shell/layout';
import { useApp } from '../store';
import { errorText } from '@platform/renderer/ui/format';
import { reportUnsaved } from '@platform/renderer/unsaved';

export interface OpenFile {
  key: string;
  cwd: string;
  /** Inside the project. */
  path: string;
  dirty: boolean;
  readOnly: boolean;
  /** The file changed on disk while there were changes here. */
  outdated: boolean;
}

interface Document {
  state: EditorState;
  /** What was on disk when it was last read or saved. */
  original: string;
  /** What is on disk now, when that is something else. */
  disk: { text: string; readOnly: boolean } | null;
  /** Colours and the like, once loaded. */
  support: Extension;
}

interface Editor {
  files: OpenFile[];
  /** The file showing in each project. null shows the tree. */
  active: Record<string, string | null>;
}

/** What is open, for the screen. The texts are in `documents`, where typing does not redraw anything. */
export const useEditor = create<Editor>()(() => ({ files: [], active: {} }));

const documents = new Map<string, Document>();
/** The view on the screen, if the file showing is one of these. */
let mounted: { key: string; view: EditorView } | null = null;

const keyOf = (cwd: string, path: string) => `${cwd.toLowerCase()}\n${path.replaceAll('\\', '/').replace(/^\.\//, '')}`;

export const filesOf = (files: OpenFile[], cwd: string) => files.filter((file) => file.cwd.toLowerCase() === cwd.toLowerCase());

function change(key: string, values: Partial<OpenFile>): void {
  const { files } = useEditor.getState();
  const file = files.find((item) => item.key === key);
  if (!file || Object.entries(values).every(([name, value]) => file[name as keyof OpenFile] === value)) return;
  useEditor.setState({ files: files.map((item) => (item.key === key ? { ...item, ...values } : item)) });
  reportUnsaved('editor', useEditor.getState().files.filter(({ dirty }) => dirty).length);
}

const language = new Compartment();

const theme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'transparent', color: 'var(--text)', fontSize: 'var(--code-size, 13px)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6' },
  '.cm-gutters': { backgroundColor: 'transparent', border: 'none', color: 'var(--muted)' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'light-dark(rgb(0 0 0 / 0.035), rgb(255 255 255 / 0.04))' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--accent-soft) !important' },
  '.cm-panels': { backgroundColor: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--line)' },
  '.cm-tooltip': { backgroundColor: 'var(--raised)', border: '1px solid var(--line)', borderRadius: '6px' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--accent-soft)', color: 'var(--text)' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--sunken)', border: 'none', color: 'var(--muted)' },
});

function createState(key: string, text: string, readOnly: boolean, support: Extension = []): EditorState {
  const extensions: Extension[] = [
    basicSetup,
    // New lines get the ending most have. The others stay as they are, inside the lines.
    EditorState.lineSeparator.of(lineEnding(text)),
    EditorState.readOnly.of(readOnly),
    language.of(support),
    syntaxHighlighting(highlighter),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    theme,
    EditorView.updateListener.of((update) => {
      const document = documents.get(key);
      if (!document) return;
      document.state = update.state;
      if (update.docChanged) change(key, { dirty: textOf(document) !== document.original });
    }),
  ];
  return EditorState.create({ doc: text, extensions });
}

const textOf = ({ state }: Document) => state.sliceDoc();

/** Changes the state of a document, through the view when it is on the screen. */
function dispatch(key: string, spec: TransactionSpec): void {
  const document = documents.get(key);
  if (!document) return;
  if (mounted?.key === key) mounted.view.dispatch(spec);
  else document.state = document.state.update(spec).state;
}

export function mount(key: string, parent: HTMLElement): () => void {
  const view = new EditorView({ state: documents.get(key)!.state, parent });
  mounted = { key, view };
  if (focusAsked('files')) view.focus();
  return () => {
    view.destroy();
    if (mounted?.view === view) mounted = null;
  };
}

/** Opens a file in the panel, at a line when one is given. */
export async function openFile(cwd: string, path: string, line?: number): Promise<void> {
  const key = keyOf(cwd, path);
  if (!documents.has(key)) {
    const content = await window.app.readFile(cwd, path);
    if (content.kind === 'binary') throw new Error(`"${path}" é um arquivo binário, sem visualização.`);
    if (content.kind === 'too-large') throw new Error(`"${path}" é grande demais para abrir aqui.`);
    // Two clicks may have asked for it at the same time.
    if (!documents.has(key)) {
      documents.set(key, { state: createState(key, content.text, content.readOnly), original: content.text, disk: null, support: [] });
      const file = { key, cwd, path: key.split('\n')[1]!, dirty: false, readOnly: content.readOnly, outdated: false };
      useEditor.setState(({ files }) => ({ files: [...files, file] }));
      void languageOfFile(path)
        ?.load()
        .then((support) => {
          const document = documents.get(key);
          if (document) document.support = support;
          dispatch(key, { effects: language.reconfigure(support) });
        })
        // Without colours the file can still be edited.
        .catch(() => {});
    }
  }
  if (line !== undefined) {
    const { doc } = documents.get(key)!.state;
    const { from } = doc.line(Math.min(Math.max(1, line), doc.lines));
    dispatch(key, { selection: EditorSelection.cursor(from), effects: EditorView.scrollIntoView(from, { y: 'center' }) });
  }
  show(cwd, key);
  if (mounted?.key === key) mounted.view.focus();
  const layout = useLayout.getState();
  if (!layout.panel || layout.tab !== 'files') layout.openTab('files');
}

export function show(cwd: string, key: string | null): void {
  askFocus('files');
  useEditor.setState(({ active }) => ({ active: { ...active, [cwd.toLowerCase()]: key } }));
}

export function activeFile(cwd: string): OpenFile | null {
  const { files, active } = useEditor.getState();
  return files.find(({ key }) => key === active[cwd.toLowerCase()]) ?? null;
}

export async function save(key: string): Promise<void> {
  const document = documents.get(key);
  const file = useEditor.getState().files.find((item) => item.key === key);
  if (!document || !file || file.readOnly) return;
  const text = textOf(document);
  try {
    await window.app.writeFile(file.cwd, file.path, document.original, text);
  } catch (error) {
    // The usual reason is that someone else changed it. Find out before showing the message.
    await checkDisk([file]);
    if (useEditor.getState().files.find((item) => item.key === key)?.outdated) return;
    throw error;
  }
  document.original = text;
  document.disk = null;
  // The user may have gone on typing in the meantime.
  change(key, { dirty: textOf(document) !== text, outdated: false });
  useApp.getState().repositoryChanged();
}

export function close(key: string): void {
  const { files, active } = useEditor.getState();
  const file = files.find((item) => item.key === key);
  if (!file) return;
  const siblings = filesOf(files, file.cwd);
  const at = siblings.indexOf(file);
  change(key, { dirty: false });
  documents.delete(key);
  useEditor.setState({ files: files.filter((item) => item.key !== key) });
  if (active[file.cwd.toLowerCase()] === key) show(file.cwd, (siblings[at + 1] ?? siblings[at - 1])?.key ?? null);
}

/** Before a folder goes away. Work that exists only here is for the user to save or give up. */
export function assertSaved(cwd: string): void {
  const unsaved = filesOf(useEditor.getState().files, cwd).filter(({ dirty }) => dirty);
  if (unsaved.length) throw new Error(`Há arquivos não salvos nesta cópia: ${unsaved.map(({ path }) => path).join(', ')}. Salve ou feche cada um antes de remover.`);
}

export const closeAll = (cwd: string) => filesOf(useEditor.getState().files, cwd).forEach(({ key }) => close(key));

/** Follows what the agents and other programs do to the files that are open. */
export async function checkDisk(files: OpenFile[]): Promise<void> {
  await Promise.all(
    files.map(async ({ key, cwd, path }) => {
      const document = documents.get(key);
      const original = document?.original;
      const content = await window.app.readFile(cwd, path).catch(() => null);
      // One that was deleted stays open: saving will say what happened.
      if (!document || content?.kind !== 'text') return;
      // Saved or opened again while this was being read, which makes it old news.
      if (documents.get(key) !== document || document.original !== original) return;
      if (content.text === document.original) return change(key, { outdated: false });
      if (textOf(document) === document.original || textOf(document) === content.text) return takeDisk(key, content);
      document.disk = content;
      change(key, { outdated: true });
    }),
  );
}

function takeDisk(key: string, { text, readOnly }: { text: string; readOnly: boolean }): void {
  const document = documents.get(key)!;
  document.original = text;
  document.disk = null;
  const { state } = document;
  if (state.lineBreak !== lineEnding(text) || state.readOnly !== readOnly) {
    // Another kind of file now, for which the editor has to be set up again.
    document.state = createState(key, text, readOnly, document.support);
    if (mounted?.key === key) mounted.view.setState(document.state);
    change(key, { readOnly });
  } else if (textOf(document) !== text) {
    // As one change, so it can be undone.
    dispatch(key, { changes: { from: 0, to: state.doc.length, insert: state.toText(text) } });
  }
  change(key, { dirty: textOf(documents.get(key)!) !== text, outdated: false });
}

/** Settles a file that changed on both sides. */
export async function settle(key: string, keep: 'mine' | 'disk'): Promise<void> {
  const document = documents.get(key);
  if (document?.disk == null) return;
  if (keep === 'disk') return takeDisk(key, document.disk);
  document.original = document.disk.text;
  await save(key);
}

/** The lines selected in the file on the screen, to talk about them. */
export function selectedLines(): { path: string; from: number; to: number; text: string } | null {
  const file = mounted && useEditor.getState().files.find(({ key }) => key === mounted!.key);
  if (!file) return null;
  const { state } = mounted!.view;
  const { from, to } = state.selection.main;
  if (from === to) return null;
  return { path: file.path, from: state.doc.lineAt(from).number, to: state.doc.lineAt(to).number, text: state.sliceDoc(from, to) };
}

export const reportSave = (key: string) => {
  save(key).catch((error: unknown) => tell(errorText(error), 'error'));
};
