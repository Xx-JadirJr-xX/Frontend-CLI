/** The app's mark: two brackets, one for each AI, around a cursor. Same drawing as build/icon.svg. */
export function Logo({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden>
      <rect x="16" y="16" width="480" height="480" rx="112" fill="#232a5c" />
      <g fill="none" strokeWidth="52" strokeLinecap="round" strokeLinejoin="round">
        <path d="M196 148 96 256l100 108" stroke="#f0b45a" />
        <path d="M316 148l100 108-100 108" stroke="#5fd0c0" />
      </g>
      <rect x="232" y="188" width="48" height="136" rx="14" fill="#fff" />
    </svg>
  );
}
