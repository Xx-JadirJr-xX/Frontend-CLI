import { attempt } from '@platform/renderer/notices';
import { Splitter } from '@platform/renderer/shell/Splitter';
import { useStored } from '@platform/renderer/shell/useStored';
import { Check, Info, ListChecks, LoaderCircle, Play, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { statusOf, type Project, type Screen } from '@tool/shared/model';
import { ResultTab } from '../result/ResultTab';
import { openScreen, openTab, runScreens, setLinks, useReview, type Tab } from '../store';
import { CoveragePanel } from './CoveragePanel';
import { ReferencePanel } from './ReferencePanel';
import { SetupTab } from './SetupTab';
import { StepsTab } from './StepsTab';

const TABS: Record<Tab, string> = { result: 'Resultado', steps: 'Passos', setup: 'Ajustes' };
const SIDEBAR = 250;

export function ProjectScreen({ project }: { project: Project }) {
  const { screenId, tab, work, recording, links, chat } = useReview();
  const [width, setWidth] = useStored('designer-review.sidebar', SIDEBAR);
  const [panel, setPanel] = useState<'coverage' | 'reference' | null>(null);
  const screen = project.screens.find(({ id }) => id === screenId);
  const isBusy = work !== null || recording !== null;
  return (
    <div className="shell" data-sidebar style={{ '--sidebar': `${width}px` } as React.CSSProperties}>
      <aside className="review-side" aria-label="Telas">
        <div className="side-actions">
          <button className="button" data-kind="primary" title="Comparar todas (Shift+F5)" disabled={isBusy || !project.screens.length} onClick={() => attempt(runScreens(project.screens.map(({ id }) => id), links))}>
            <Play size={14} aria-hidden /> Comparar todas
          </button>
          <label className="check">
            <input type="checkbox" checked={links} onChange={(event) => setLinks(event.target.checked)} /> Testar as ligações entre telas
          </label>
        </div>
        <nav>
          {project.screens.map((item) => (
            <ScreenRow key={item.id} screen={item} project={project} isCurrent={item.id === screenId && !panel} onOpen={() => (setPanel(null), openScreen(item.id))} />
          ))}
          {!project.screens.length && <p className="muted side-note">Nenhuma tela. Adicione uma em Protótipo.</p>}
        </nav>
        <div className="side-panels">
          <button className="side-reference" aria-current={panel === 'coverage' || undefined} onClick={() => setPanel('coverage')}>
            <ListChecks size={15} aria-hidden /> Cobertura
            {chat?.projectId === project.id && chat.running && !chat.closed && <LoaderCircle size={14} className="spin" aria-label="A IA está revisando" />}
          </button>
          <button className="side-reference" aria-current={panel === 'reference' || undefined} onClick={() => setPanel('reference')}>
            <Info size={15} aria-hidden /> Protótipo e aplicação
          </button>
        </div>
      </aside>
      <Splitter label="Largura da lista de telas" value={width} min={180} max={420} side="left" keep={560} onChange={setWidth} onReset={() => setWidth(SIDEBAR)} />
      {panel === 'coverage' ? (
        <CoveragePanel key={project.id} project={project} onOpenScreen={() => setPanel(null)} />
      ) : panel === 'reference' || !screen ? (
        <ReferencePanel key={project.id} project={project} />
      ) : (
        <main className="review-main">
          <header className="screen-head">
            <h1>{screen.title}</h1>
            <span className="muted">
              {screen.width} × {screen.height}
            </span>
            <div role="tablist" aria-label="Partes da tela" className="tabs">
              {(Object.keys(TABS) as Tab[]).map((id) => (
                <button key={id} role="tab" aria-selected={tab === id} onClick={() => openTab(id)}>
                  {TABS[id]}
                  {id === 'steps' && screen.steps.length > 0 && <span className="count">{screen.steps.length}</span>}
                </button>
              ))}
            </div>
            <button className="button" title="Comparar esta tela (F5)" disabled={isBusy} onClick={() => attempt(runScreens([screen.id], false))}>
              <Play size={14} aria-hidden /> Comparar
            </button>
          </header>
          {tab === 'result' && <ResultTab key={screen.id} project={project} screen={screen} />}
          {tab === 'steps' && <StepsTab key={screen.id} project={project} screen={screen} />}
          {tab === 'setup' && <SetupTab key={screen.id} project={project} screen={screen} />}
        </main>
      )}
    </div>
  );
}

function ScreenRow({ screen, project, isCurrent, onOpen }: { screen: Screen; project: Project; isCurrent: boolean; onOpen: () => void }) {
  const result = useReview((state) => state.results[screen.id]?.result);
  const open = result?.findings.filter((finding) => statusOf(screen.id, finding, project.decisions) !== 'ignored').length ?? 0;
  return (
    <button className="screen-row" aria-current={isCurrent || undefined} onClick={onOpen}>
      <span className="screen-name">
        {screen.title}
        <small>
          {screen.width} × {screen.height}
        </small>
      </span>
      {result?.error ? (
        <TriangleAlert size={15} className="warn" aria-label="Não foi possível comparar" />
      ) : result && open === 0 ? (
        <Check size={15} className="ok" aria-label="Igual ao protótipo" />
      ) : result ? (
        <span className="count" aria-label={open === 1 ? '1 achado' : `${open} achados`}>
          {open}
        </span>
      ) : null}
    </button>
  );
}
