/** The mark of the workstation: one tile for each kind of tool. Same drawing as build/icon.svg. */
export function Mark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden>
      <rect x="16" y="16" width="480" height="480" rx="112" fill="#232a5c" />
      <rect x="124" y="124" width="120" height="120" rx="30" fill="#fff" />
      <rect x="268" y="124" width="120" height="120" rx="30" fill="#5fd0c0" />
      <rect x="124" y="268" width="120" height="120" rx="30" fill="#f0b45a" />
      <rect x="268" y="268" width="120" height="120" rx="30" fill="#8f9bff" />
    </svg>
  );
}
