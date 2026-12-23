import { Bot, ChevronRight, CircleAlert, FileText, Globe, Info, LoaderCircle, Pencil, Search, SquareTerminal, Wrench } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import type { TimelineItem, ToolItem, ToolKind } from '@platform/shared/session';
import { DiffStat, FileDiff } from '@platform/renderer/ui/Diff';
import { shortPath } from '@platform/renderer/ui/format';
import { Markdown } from '@platform/renderer/ui/Markdown';
import { AttachmentList } from './AttachmentList';

type Block = { kind: 'item'; item: Exclude<TimelineItem, ToolItem> } | { kind: 'tools'; id: string; tools: ToolItem[] };

/** Consecutive actions read as one step of the work. */
export function groupTools(items: TimelineItem[]): Block[] {
  const blocks: Block[] = [];
  for (const item of items) {
    const last = blocks.at(-1);
    if (item.kind !== 'tool') {
      // An empty text has only been announced; there is nothing to show yet.
      if (item.kind === 'user' || item.text.trim()) blocks.push({ kind: 'item', item });
    } else if (last?.kind === 'tools') last.tools.push(item);
    else blocks.push({ kind: 'tools', id: item.id, tools: [item] });
  }
  return blocks;
}

export const Timeline = memo(function Timeline({ items, cwd }: { items: TimelineItem[]; cwd: string }) {
  const blocks = useMemo(() => groupTools(items), [items]);
  return blocks.map((block) =>
    block.kind === 'tools' ? <ToolGroup key={block.id} tools={block.tools} cwd={cwd} /> : <Message key={block.item.id} item={block.item} />,
  );
});

const Message = memo(function Message({ item }: { item: Exclude<TimelineItem, ToolItem> }) {
  switch (item.kind) {
    case 'user':
      return (
        <div className="message-user">
          {item.attachments && <AttachmentList attachments={item.attachments} />}
          <LongText text={item.text} />
        </div>
      );
    case 'assistant':
      return <Markdown text={item.text} />;
    case 'reasoning':
      return (
        <details className="reasoning">
          <summary>
            <ChevronRight size={14} aria-hidden /> Raciocínio
          </summary>
          <Markdown text={item.text} />
        </details>
      );
    case 'notice':
      return (
        <p className="timeline-notice" data-tone={item.tone} role={item.tone === 'error' ? 'alert' : undefined}>
          {item.tone === 'error' ? <CircleAlert size={15} aria-hidden /> : <Info size={15} aria-hidden />}
          <span>{item.text}</span>
        </p>
      );
  }
});

const LONG = { lines: 14, characters: 1200 };

/** A pasted log or a conversation handed over takes little room until the user wants to read it. */
function LongText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > LONG.characters || text.split('\n').length > LONG.lines;
  if (!long) return text;
  return (
    <>
      <div className="long-text" data-open={open || undefined}>
        {text}
      </div>
      <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Mostrar menos' : 'Mostrar tudo'}
      </button>
    </>
  );
}

const NOUNS: Record<ToolKind, [string, string]> = {
  command: ['1 comando', 'comandos'],
  edit: ['1 edição', 'edições'],
  read: ['1 leitura', 'leituras'],
  search: ['1 busca', 'buscas'],
  web: ['1 consulta à web', 'consultas à web'],
  agent: ['1 subagente', 'subagentes'],
  other: ['1 ferramenta', 'ferramentas'],
};

export function summarizeTools(tools: ToolItem[]): string {
  const counts = new Map<ToolKind, number>();
  for (const { tool } of tools) counts.set(tool, (counts.get(tool) ?? 0) + 1);
  return [...counts].map(([tool, count]) => (count === 1 ? NOUNS[tool][0] : `${count} ${NOUNS[tool][1]}`)).join(', ');
}

function ToolGroup({ tools, cwd }: { tools: ToolItem[]; cwd: string }) {
  if (tools.length === 1) {
    return (
      <div className="tools">
        <ToolRow tool={tools[0]!} cwd={cwd} />
      </div>
    );
  }
  const running = tools.find(({ status }) => status === 'running');
  const failed = tools.filter(({ status }) => status === 'failed' || status === 'declined').length;
  return (
    <details className="tools">
      <summary>
        <ChevronRight size={14} aria-hidden />
        {running && <LoaderCircle size={14} className="spin" aria-label="Em execução" />}
        <span>{summarizeTools(tools)}</span>
        {failed > 0 && <span className="failed">{failed === 1 ? '1 falhou' : `${failed} falharam`}</span>}
        {running && <code className="tool-title">{running.title}</code>}
      </summary>
      {tools.map((tool) => (
        <ToolRow key={tool.id} tool={tool} cwd={cwd} />
      ))}
    </details>
  );
}

const ICONS = { command: SquareTerminal, edit: Pencil, read: FileText, search: Search, web: Globe, agent: Bot, other: Wrench };
const STATUS = { running: 'Em execução', ok: '', failed: 'Falhou', declined: 'Recusado', stopped: 'Interrompido' };

const ToolRow = memo(function ToolRow({ tool, cwd }: { tool: ToolItem; cwd: string }) {
  const Icon = tool.status === 'running' ? LoaderCircle : ICONS[tool.tool];
  const title = tool.tool === 'edit' || tool.tool === 'read' ? shortPath(tool.title, cwd) : tool.title;
  const head = (
    <>
      <Icon size={14} className={tool.status === 'running' ? 'spin' : undefined} aria-hidden />
      <code className="tool-title">{title}</code>
      {tool.files.length > 0 && <DiffStat diff={tool.files.map(({ diff }) => diff).join('\n')} />}
      {STATUS[tool.status] && <span className={tool.status === 'running' || tool.status === 'stopped' ? 'muted' : 'failed'}>{STATUS[tool.status]}</span>}
    </>
  );
  if (!tool.output && tool.files.length === 0) return <div className="tool">{head}</div>;
  return (
    <details className="tool">
      <summary>{head}</summary>
      {tool.files.map((file) => (
        <FileDiff key={file.path} file={file} cwd={cwd} />
      ))}
      {tool.output && <pre className="output">{tool.output}</pre>}
    </details>
  );
});
