import { ArrowRight, Clapperboard, Columns2, Image, ListChecks, ScanEye, Shapes } from 'lucide-react';
import type { ReactNode } from 'react';
import { openTool } from '@platform/renderer/navigation';
import { TOOL_IDS, TOOLS, type ToolId } from '@platform/shared/tools';
import { Logo } from '@tools/ia-desktop/renderer/Logo';
import { RENDERER_TOOLS } from '../tools';

const ICONS: Record<ToolId, ReactNode> = {
  'ia-desktop': <Logo size={44} />,
  'designer-review': <ScanEye size={20} />,
  video: <Clapperboard size={20} />,
  image: <Image size={20} />,
  'ai-compare': <Columns2 size={20} />,
  'ai-test-generator': <ListChecks size={20} />,
  'svg-icons': <Shapes size={20} />,
};

export function ToolList() {
  const ready = TOOL_IDS.filter((id) => TOOLS[id].status === 'ready');
  const planned = TOOL_IDS.filter((id) => TOOLS[id].status === 'planned');
  return (
    <main className="catalog">
      <h1>Ferramentas</h1>
      <ul className="catalog-ready" aria-label="Prontas para usar">
        {ready.map((id) => (
          <ReadyTool key={id} id={id} />
        ))}
      </ul>
      <h2 id="catalog-planned">Em planejamento</h2>
      <ul className="catalog-planned" aria-labelledby="catalog-planned">
        {planned.map((id) => (
          <li key={id}>
            {ICONS[id]}
            <h3>{TOOLS[id].name}</h3>
            <p>{TOOLS[id].summary}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}

const useNothing = () => null;

function ReadyTool({ id }: { id: ToolId }) {
  const { name, summary } = TOOLS[id];
  // The same hook on every draw: a tool never changes while the program runs.
  const useActivity = RENDERER_TOOLS[id]?.useActivity ?? useNothing;
  const activity = useActivity();
  return (
    <li>
      <button onClick={() => openTool(id)} aria-label={`Abrir ${name}`}>
        {ICONS[id]}
        <span>
          <b>{name}</b>
          {summary}
          {activity && (
            <span className="catalog-activity" data-tone={activity.tone}>
              {activity.text}
            </span>
          )}
        </span>
        <ArrowRight size={18} aria-hidden />
      </button>
    </li>
  );
}
