import { memo, useMemo } from 'react';
import { layoutGraph, type GitCommit, type GraphEdge, type GraphRow } from '@tools/ia-desktop/shared/git';
import { formatAgo } from '@platform/renderer/ui/format';

const LANE = 14;
const HEIGHT = 32;
const COLORS = 6;
/** Beyond this the lines are cut: the text matters more. */
const MAX_LANES = 12;

const x = (lane: number) => lane * LANE + LANE / 2;
const colorOf = (color: number) => `var(--lane-${color % COLORS})`;

function edgePath({ from, to }: GraphEdge, top: number): string {
  const bottom = top + HEIGHT / 2;
  if (from === to) return `M${x(from)} ${top}V${bottom}`;
  const middle = top + HEIGHT / 4;
  return `M${x(from)} ${top}C${x(from)} ${middle} ${x(to)} ${middle} ${x(to)} ${bottom}`;
}

function Lanes({ row, lanes, hollow }: { row: GraphRow; lanes: number; hollow: boolean }) {
  return (
    <svg className="lanes" width={lanes * LANE} height={HEIGHT} aria-hidden>
      {row.above.map((edge, index) => (
        <path key={`a${index}`} d={edgePath(edge, 0)} stroke={colorOf(edge.color)} />
      ))}
      {row.below.map((edge, index) => (
        <path key={`b${index}`} d={edgePath(edge, HEIGHT / 2)} stroke={colorOf(edge.color)} />
      ))}
      <circle cx={x(row.column)} cy={HEIGHT / 2} r={4} stroke={colorOf(row.color)} fill={hollow ? 'var(--bg)' : colorOf(row.color)} />
    </svg>
  );
}

interface Props {
  commits: GitCommit[];
  head: string | null;
  selected: string | null;
  onSelect: (sha: string) => void;
}

export const CommitGraph = memo(function CommitGraph({ commits, head, selected, onSelect }: Props) {
  const { rows, columns } = useMemo(() => layoutGraph(commits), [commits]);
  const lanes = Math.min(columns, MAX_LANES);
  return (
    <ol className="commits" aria-label="Commits">
      {commits.map((commit, index) => (
        <li key={commit.sha} id={`commit-${commit.sha}`}>
          <button className="commit" aria-current={selected === commit.sha} onClick={() => onSelect(commit.sha)}>
            <Lanes row={rows[index]!} lanes={lanes} hollow={commit.sha === head} />
            {commit.refs.map(({ kind, name }) => (
              <span key={`${kind}-${name}`} className="ref" data-kind={kind} title={kind === 'head' ? 'Você está aqui' : undefined}>
                {name}
              </span>
            ))}
            <span className="commit-subject">{commit.subject || '(sem mensagem)'}</span>
            <span className="commit-meta">{commit.author}</span>
            <time className="commit-meta" dateTime={new Date(commit.date * 1000).toISOString()}>
              {formatAgo(commit.date * 1000)}
            </time>
          </button>
        </li>
      ))}
    </ol>
  );
});
