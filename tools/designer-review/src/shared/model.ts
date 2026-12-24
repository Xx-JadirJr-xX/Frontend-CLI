/** Every measure is in CSS pixels, from the top left corner of the page. */
export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

/** What the prototype turned out to be, told by its content. */
export type ReferenceKind = 'canvas' | 'html' | 'images' | 'site';

export const REFERENCE_KINDS: Record<ReferenceKind, string> = {
  canvas: 'Canvas do Claude Design',
  html: 'Páginas em HTML',
  images: 'Imagens',
  site: 'Site',
};

/** One screen of the prototype. */
export interface Board extends Size {
  /** Its path inside the prototype, or its address when the reference is a site. */
  id: string;
  title: string;
  /** The page of the canvas it is on. */
  page: string | null;
  kind: 'page' | 'image';
  /** A page taller than any window, in place of a screen with a fixed size. */
  scrolls: boolean;
  /** How many pixels of the image make one of the screen. 1 for pages. */
  scale: number;
}

export interface Reference {
  kind: ReferenceKind;
  /** Where it was read from: a path the user chose, or an address. */
  source: string;
  boards: Board[];
  /** What was not understood, in words for the user. */
  notes: string[];
  /** Lets the prototype use the internet. Without it, only the fonts of Google come through. */
  online: boolean;
  readAt: number;
}

/** How to find an element again. The first ways are tried first. */
export interface Locator {
  role: string;
  name: string;
  text: string;
  /** A CSS path. */
  path: string;
  x: number;
  y: number;
}

export type StepAction =
  | { do: 'open'; url: string }
  | { do: 'click'; on: Locator }
  | { do: 'hover'; on: Locator }
  | { do: 'focus'; on: Locator }
  /** A secret is never kept: the user types it each time it is needed. */
  | { do: 'type'; on: Locator; text: string; secret: boolean }
  | { do: 'select'; on: Locator; value: string }
  | { do: 'press'; key: string }
  | { do: 'scroll'; y: number }
  | { do: 'wait'; text: string; seconds: number };

export type Step = StepAction & {
  id: string;
  /** Buys, deletes or leaves. The user is asked before it runs again. */
  risky: boolean;
};

/** A screen of the prototype and the state of the application that should look like it. */
export interface Screen extends Size {
  id: string;
  title: string;
  boardId: string;
  /** What to do in the prototype before looking, such as opening a menu. */
  referenceSteps: Step[];
  /** Where the application starts: an address or, in a program, one of `STARTS`. */
  url: string;
  steps: Step[];
  /** Areas of the prototype whose content changes by itself. */
  ignored: Rect[];
}

export type DecisionStatus = 'open' | 'accepted' | 'ignored';

export interface Decision {
  status: DecisionStatus;
  comment: string;
  /** What was measured when it was decided. When it changes, an ignored finding comes back. */
  measured: string;
}

/** A program of Windows. It is told by its file, and by the title of the window when it has several. */
export interface WindowTarget {
  kind: 'window';
  program: string;
  title: string;
  /** Counts the title and the borders of the window, for a prototype that draws them. */
  frame: boolean;
}
export type Target = { kind: 'site'; url: string } | WindowTarget;

/** A review of the whole prototype. What was compared before it began does not count. */
export interface Audit {
  startedAt: number;
  /** null while it goes on. */
  endedAt: number | null;
  /** Who led it. */
  by: string;
  summary: string;
  /** What no measure can tell, by the id of the board. */
  notes: Record<string, { status: 'missing' | 'unverified'; why: string; at: number }>;
}

export interface Project {
  id: string;
  name: string;
  reference: Reference;
  /** Where the application is. */
  target: Target;
  screens: Screen[];
  /** By `decisionKey`. */
  decisions: Record<string, Decision>;
  audit?: Audit | undefined;
  createdAt: number;
  updatedAt: number;
}

export type Severity = 'high' | 'medium' | 'low';

export const SEVERITIES: Record<Severity, string> = { high: 'Alta', medium: 'Média', low: 'Baixa' };

export const PROPERTIES = {
  missing: 'Faltando',
  extra: 'A mais',
  text: 'Texto',
  color: 'Cor do texto',
  background: 'Fundo',
  'font-size': 'Tamanho da fonte',
  'font-weight': 'Peso da fonte',
  'font-family': 'Fonte',
  'font-style': 'Estilo do texto',
  'letter-spacing': 'Espaço entre letras',
  'line-height': 'Altura da linha',
  wrap: 'Quebra de linha',
  width: 'Largura',
  height: 'Altura',
  'space-above': 'Espaço acima',
  'space-left': 'Espaço à esquerda',
  'space-right': 'Espaço à direita',
  border: 'Borda',
  radius: 'Cantos',
  shadow: 'Sombra',
  outline: 'Contorno',
  opacity: 'Transparência',
  state: 'Estado',
  role: 'Acessibilidade',
  image: 'Imagem',
  visual: 'Diferença visual',
  link: 'Ligação',
  observation: 'Observação da IA',
} as const;
export type Property = keyof typeof PROPERTIES;

export interface Finding {
  /** The same from one run to the next, so what was decided about it is not lost. */
  key: string;
  property: Property;
  /** What it is about, such as `Botão “Salvar”`. */
  subject: string;
  text: string;
  /** null when it is not something that can be measured. */
  expected: string | null;
  actual: string | null;
  severity: Severity;
  reference: Rect | null;
  target: Rect | null;
  isNew: boolean;
  /** What the AI thinks of it. */
  opinion: { verdict: 'defect' | 'content' | 'noise'; why: string } | null;
}

export interface ScreenResult {
  screenId: string;
  title: string;
  width: number;
  height: number;
  /** Why it could not be compared. */
  error: string | null;
  /** Names of files, in the folder of the run. */
  images: { reference: string; target: string; difference: string } | null;
  /** How much of the picture is different, from 0 to 1. */
  difference: number;
  findings: Finding[];
  /** What the run before had and this one does not. */
  resolved: Finding[];
  notes: string[];
  /** What can be hovered, focused or clicked in the prototype. */
  controls: Locator[];
  summary: string | null;
}

export interface Run {
  id: string;
  at: number;
  screens: ScreenResult[];
}

export interface RunSummary {
  id: string;
  at: number;
}

/** What is kept of a finding when deciding about it. */
export const measured = ({ expected, actual }: Pick<Finding, 'expected' | 'actual'>) => `${expected ?? ''} → ${actual ?? ''}`;

/** The same defect on two screens is decided twice: what is wrong in one may be fine in the other. */
export const decisionKey = (screenId: string, key: string) => `${screenId}/${key}`;

/** What the user decided about a finding. Ignoring a text holds for whatever is written there; anything else comes back when it changes. */
export function statusOf(screenId: string, finding: Finding, decisions: Record<string, Decision>): DecisionStatus {
  const decision = decisions[decisionKey(screenId, finding.key)];
  if (!decision) return 'open';
  if (decision.status === 'ignored' && finding.property !== 'text' && decision.measured !== measured(finding)) return 'open';
  return decision.status;
}
