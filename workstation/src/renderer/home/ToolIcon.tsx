import { Clapperboard, Columns2, GitPullRequest, Image, ListChecks, ScanEye, Shapes } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ToolId } from '@platform/shared/tools';

const DRAWINGS: Record<Exclude<ToolId, 'ia-desktop'>, ReactNode> = {
  'designer-review': <ScanEye size={22} />,
  'pr-reviewer': <GitPullRequest size={22} />,
  video: <Clapperboard size={22} />,
  image: <Image size={22} />,
  'ai-compare': <Columns2 size={22} />,
  'ai-test-generator': <ListChecks size={22} />,
  'svg-icons': <Shapes size={22} />,
};

export function ToolIcon({ id }: { id: ToolId }) {
  return (
    <span className="tool-icon" data-tool={id} aria-hidden>
      {id === 'ia-desktop' ? (
        <svg width={26} height={26} viewBox="80 110 352 292">
          <g fill="none" strokeWidth="52" strokeLinecap="round" strokeLinejoin="round">
            <path d="M196 148 96 256l100 108" stroke="#f0b45a" />
            <path d="M316 148l100 108-100 108" stroke="#5fd0c0" />
          </g>
          <rect x="232" y="188" width="48" height="136" rx="14" fill="#fff" />
        </svg>
      ) : (
        DRAWINGS[id]
      )}
    </span>
  );
}
