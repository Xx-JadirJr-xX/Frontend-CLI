import { attempt, tell } from '@platform/renderer/notices';
import { FileDown, Sparkles, SquareDashed } from 'lucide-react';
import { useMemo, useState } from 'react';
import { statusOf, type DecisionStatus, type Finding, type Project, type Rect, type Screen, type Severity } from '@tool/shared/model';
import type { ReportFormat } from '@tool/shared/ipc';
import { AiPicker, useAi, useAiReady } from '../project/AiPicker';
import { BoardPicture } from '../project/BoardPicture';
import { changeScreen, judgeScreen, openTab, select, useReview } from '../store';
import { FindingCard } from './FindingCard';
import { usePictures, type Pictures } from './pictures';
import { Shot, type Mark } from './Shot';

const VIEWS = { sides: 'Lado a lado', over: 'Sobreposto', difference: 'Diferença' } as const;
type View = keyof typeof VIEWS;
type Filter = DecisionStatus | 'resolved';
const FILTERS: Record<Filter, string> = { open: 'Abertos', accepted: 'Aceitos', ignored: 'Ignorados', resolved: 'Resolvidos' };
const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });

export function ResultTab({ project, screen }: { project: Project; screen: Screen }) {
  const known = useReview((state) => state.results[screen.id]);
  const board = project.reference.boards.find(({ id }) => id === screen.boardId);
  if (known?.result.images) return <Result key={known.runId} project={project} screen={screen} runId={known.runId} />;
  return (
    <div className="result-empty">
      {known?.result.error ? (
        <div role="alert">
          <p className="error">{known.result.error}</p>
          <button className="button" onClick={() => openTab('steps')}>
            Ver os passos
          </button>
        </div>
      ) : (
        <p>
          Esta é a tela do protótipo.{' '}
          {project.target.kind === 'window' ? (
            screen.steps.length ? 'O programa passa pelos passos gravados.' : 'Ela é comparada com o que o programa estiver mostrando. Para chegar a outra tela, grave os passos.'
          ) : (
            <>
              A aplicação é aberta em <span className="mono">{screen.url}</span>
              {screen.steps.length ? ' e passa pelos passos gravados.' : '. Se for preciso navegar até a tela, grave os passos.'}
            </>
          )}
        </p>
      )}
      {board && <BoardPicture projectId={project.id} board={board} />}
    </div>
  );
}

function Result({ project, screen, runId }: { project: Project; screen: Screen; runId: string }) {
  const { result } = useReview((state) => state.results[screen.id]!);
  const selected = useReview((state) => state.selected);
  const isBusy = useReview((state) => state.work !== null || state.recording !== null);
  const { pictures, error } = usePictures(project.id, runId, result.images);
  const [view, setView] = useState<View>('sides');
  const [filter, setFilter] = useState<Filter>('open');
  const [marking, setMarking] = useState(false);
  const [real, setReal] = useState(false);
  const [showsMarks, setShowsMarks] = useState(true);
  const choice = useAi((state) => state.choice);
  const aiReady = useAiReady();

  const groups = useMemo(() => {
    const all: Record<Filter, Finding[]> = { open: [], accepted: [], ignored: [], resolved: result.resolved };
    for (const finding of [...result.findings].sort((a, b) => ORDER[a.severity] - ORDER[b.severity])) all[statusOf(screen.id, finding, project.decisions)].push(finding);
    return all;
  }, [result, screen.id, project.decisions]);
  const shown = groups[filter];
  const marksOf = (side: 'reference' | 'target'): Mark[] =>
    // Where something was, on a picture where it no longer is, would point at nothing.
    showsMarks && filter !== 'resolved' ? shown.flatMap((finding, index) => (finding[side] ? [{ key: finding.key, number: index + 1, rect: finding[side], severity: finding.severity, label: `${finding.subject}. ${finding.text}` }] : [])) : [];

  const saveReport = (format: ReportFormat) => attempt(window.app.saveReport(project.id, runId, format).then((path) => path && tell(`Relatório salvo em ${path}`)));
  const addArea = (area: Rect) => {
    setMarking(false);
    attempt(changeScreen(screen.id, { ignored: [...screen.ignored, area] }).then(() => tell('A área será ignorada a partir da próxima comparação.')));
  };
  return (
    <div className="result">
      <div className="result-pictures">
        <div className="result-bar">
          <div role="radiogroup" aria-label="Como ver" className="segments">
            {(Object.keys(VIEWS) as View[]).map((id) => (
              <button key={id} role="radio" aria-checked={view === id} onClick={() => (setView(id), id !== 'sides' && setMarking(false))}>
                {VIEWS[id]}
              </button>
            ))}
          </div>
          <label className="check">
            <input type="checkbox" checked={showsMarks} onChange={(event) => setShowsMarks(event.target.checked)} /> Marcações
          </label>
          <label className="check">
            <input type="checkbox" checked={real} onChange={(event) => setReal(event.target.checked)} /> Tamanho real
          </label>
          <button className="button" aria-pressed={marking} onClick={() => (setView('sides'), setMarking(!marking))}>
            <SquareDashed size={14} aria-hidden /> Ignorar uma área
          </button>
          <span className="muted">{percent.format(result.difference)} da imagem é diferente</span>
        </div>
        {marking && <p className="hint result-hint">Arraste sobre o protótipo para marcar a área.</p>}
        {error && <p className="error">{error}</p>}
        {pictures && <Views view={view} real={real} pictures={pictures} title={screen.title} marksOf={marksOf} selected={selected} ignored={screen.ignored} onArea={marking ? addArea : undefined} />}
      </div>
      <aside className="findings" aria-label="Achados">
        <div role="radiogroup" aria-label="Achados" className="segments">
          {(Object.keys(FILTERS) as Filter[]).map((id) => (
            <button key={id} role="radio" aria-checked={filter === id} onClick={() => setFilter(id)}>
              {FILTERS[id]} <span className="count">{groups[id].length}</span>
            </button>
          ))}
        </div>
        {result.summary && <p className="summary">{result.summary}</p>}
        <div className="finding-list">
          {shown.map((finding, index) => (
            <FindingCard key={finding.key} finding={finding} number={index + 1} project={project} screenId={screen.id} pictures={pictures} isResolved={filter === 'resolved'} isSelected={finding.key === selected} />
          ))}
          {!shown.length && (
            <p className="muted">{filter !== 'open' ? 'Nada aqui.' : groups.accepted.length || groups.ignored.length ? 'Nenhum achado em aberto.' : 'Nenhuma diferença. A tela está igual ao protótipo.'}</p>
          )}
          {result.notes.length > 0 && (
            <ul className="notes">
              {result.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
        </div>
        <footer>
          <div className="form-actions">
            <button className="button" disabled={isBusy || !aiReady} title="As duas imagens e os achados são enviados à IA escolhida" onClick={() => attempt(judgeScreen(screen.id, choice))}>
              <Sparkles size={14} aria-hidden /> Pedir a opinião da IA
            </button>
            <AiPicker />
          </div>
          <div className="form-actions">
            <FileDown size={14} aria-hidden /> Relatório da execução:
            <button className="link" onClick={() => saveReport('html')}>
              HTML
            </button>
            <button className="link" onClick={() => saveReport('markdown')}>
              Markdown
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
}

function Views({ view, real, pictures, title, marksOf, selected, ignored, onArea }: { view: View; real: boolean; pictures: Pictures; title: string; marksOf: (side: 'reference' | 'target') => Mark[]; selected: string | null; ignored: Rect[]; onArea?: (area: Rect) => void }) {
  const [split, setSplit] = useState(50);
  const pick = (key: string) => select(key === selected ? null : key);
  if (view === 'sides') {
    return (
      <div className="sides" data-real={real || undefined}>
        <figure>
          <figcaption>Protótipo</figcaption>
          <Shot src={pictures.reference} alt={`Protótipo: ${title}`} marks={marksOf('reference')} selected={selected} onSelect={pick} ignored={ignored} onArea={onArea} />
        </figure>
        <figure>
          <figcaption>Aplicação</figcaption>
          <Shot src={pictures.target} alt={`Aplicação: ${title}`} marks={marksOf('target')} selected={selected} onSelect={pick} />
        </figure>
      </div>
    );
  }
  if (view === 'difference') return <Shot src={pictures.difference} alt={`O que mudou, em vermelho: ${title}`} marks={marksOf('target')} selected={selected} onSelect={pick} real={real} />;
  return (
    <>
      <label className="over-control">
        Protótipo
        <input type="range" min={0} max={100} value={split} aria-label="Quanto da aplicação aparece" onChange={(event) => setSplit(Number(event.target.value))} />
        Aplicação
      </label>
      <Shot src={pictures.reference} alt={`Protótipo e aplicação sobrepostos: ${title}`} marks={marksOf('target')} selected={selected} onSelect={pick} real={real}>
        <img className="over" src={pictures.target} alt="" draggable={false} style={{ opacity: split / 100 }} />
      </Shot>
    </>
  );
}
