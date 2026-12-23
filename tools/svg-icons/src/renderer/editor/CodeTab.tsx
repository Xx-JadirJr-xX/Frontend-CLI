import { StateEffect, StateField, Annotation, EditorState, Compartment } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { basicSetup } from 'codemirror';
import { useEffect, useMemo, useRef } from 'react';
import { highlighter, languageOfFile } from '@platform/renderer/code/highlight';
import { CopyButton } from '@platform/renderer/ui/CopyButton';
import { describeRemoved, readSvg } from '@tool/shared/svg/read';
import { SvgError } from '@tool/shared/svg/xml';
import { dropCode, typeCode, type OpenDrawing } from '../store';

/** Marks what did not come from the keyboard, so it is not taken for something the user typed. */
const fromOutside = Annotation.define<boolean>();
const setProblem = StateEffect.define<number | null>();
const problemLine = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, transaction) {
    for (const effect of transaction.effects) {
      if (!effect.is(setProblem)) continue;
      if (effect.value === null) return Decoration.none;
      const line = transaction.state.doc.lineAt(Math.min(effect.value, transaction.state.doc.length));
      return Decoration.set([Decoration.line({ class: 'cm-problem' }).range(line.from)]);
    }
    return marks.map(transaction.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

const theme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'transparent', color: 'var(--text)', fontSize: 'var(--code-size, 13px)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6' },
  '.cm-gutters': { backgroundColor: 'transparent', border: 'none', color: 'var(--muted)' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'light-dark(rgb(0 0 0 / 0.035), rgb(255 255 255 / 0.04))' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--accent-soft) !important' },
  '.cm-panels': { backgroundColor: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--line)' },
  '.cm-problem': { backgroundColor: 'var(--danger-soft)', boxShadow: 'inset 3px 0 var(--danger)' },
});

export function CodeTab({ drawing: { id, code, job }, svg }: { drawing: OpenDrawing; svg: string }) {
  const place = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const locked = useRef(new Compartment());
  const text = code ?? svg;
  const first = useRef(text);
  const { problem, removed } = useMemo(() => {
    try {
      return { problem: null, removed: describeRemoved(readSvg(text).removed) };
    } catch (error) {
      if (error instanceof SvgError) return { problem: error, removed: null };
      throw error;
    }
  }, [text]);

  useEffect(() => {
    const language = new Compartment();
    const editor = new EditorView({
      parent: place.current!,
      state: EditorState.create({
        doc: first.current,
        extensions: [
          basicSetup,
          // What is read back has the same places as what is on the screen.
          EditorState.lineSeparator.of('\n'),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': 'Código do desenho' }),
          language.of([]),
          locked.current.of([]),
          syntaxHighlighting(highlighter),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          problemLine,
          theme,
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !update.transactions.some((transaction) => transaction.annotation(fromOutside))) typeCode(id, update.state.sliceDoc());
          }),
        ],
      }),
    });
    view.current = editor;
    void languageOfFile('desenho.svg')
      ?.load()
      .then((support) => view.current === editor && editor.dispatch({ effects: language.reconfigure(support) }))
      // Without colours the code can still be edited.
      .catch(() => {});
    return () => {
      view.current = null;
      editor.destroy();
    };
  }, [id]);

  // The drawing changed from elsewhere: a control, an AI, or undo.
  useEffect(() => {
    const editor = view.current;
    if (!editor || editor.state.sliceDoc() === text) return;
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text }, annotations: fromOutside.of(true) });
  }, [text]);
  useEffect(() => {
    view.current?.dispatch({ effects: setProblem.of(problem?.at ?? null) });
  }, [problem, text]);
  useEffect(() => {
    view.current?.dispatch({ effects: locked.current.reconfigure(job ? EditorState.readOnly.of(true) : []) });
  }, [job]);

  const line = problem && text.slice(0, problem.at).split('\n').length;
  const showProblem = () => {
    const editor = view.current;
    if (!editor || !problem) return;
    editor.dispatch({ selection: { anchor: Math.min(problem.at, editor.state.doc.length) }, scrollIntoView: true });
    editor.focus();
  };
  return (
    <div className="code-tab">
      <div className="code-tools">
        <button className="button" disabled={code === null || problem !== null} title="Deixa o código como ele será exportado" onClick={() => dropCode(id)}>
          Formatar
        </button>
        {problem && (
          <button className="button" onClick={() => dropCode(id)}>
            Voltar ao último válido
          </button>
        )}
        <CopyButton text={svg} label="Copiar o SVG" />
      </div>
      <div ref={place} className="code-editor" />
      <div role="status" className="code-status">
        {problem && (
          <button className="problem" onClick={showProblem}>
            Linha {line}: {problem.message}
          </button>
        )}
        {removed && <p className="notice-box">Fica de fora do desenho: {removed}.</p>}
      </div>
    </div>
  );
}
