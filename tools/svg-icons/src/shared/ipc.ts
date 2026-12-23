import type { Removed } from './svg/read';
import type { Ai, CreateRequest, Creation, Drawing, DrawingContent, DrawingSummary, Reference } from './drawing';
import type { IconOptions, IconSetId } from './icon-sets';

export interface PngOptions {
  width: number;
  background: string | null;
  ink: string;
}

export interface ReactFile {
  name: string;
  typescript: boolean;
}

/** What the interface can ask the main process to do, besides what the platform offers. */
export interface SvgIconsApi {
  /** Resolves when all are ready. Each one is told about as soon as it is, by a `variation` event. */
  createDrawings(job: string, request: CreateRequest, ai: Ai): Promise<Creation>;
  /** The drawing changed as the user asked, to be shown before it is kept. */
  adjustDrawing(job: string, svg: string, request: string, ai: Ai): Promise<string>;
  cancelJob(job: string): Promise<void>;
  addReference(name: string, data: Uint8Array): Promise<Reference & { preview: string | null }>;

  /** The latest `limit`, and how many there are. */
  listCreations(limit: number): Promise<{ creations: Creation[]; total: number }>;
  /** The drawings of it that are in the library stay there. */
  removeCreation(id: string): Promise<void>;

  importDrawing(name: string, data: Uint8Array): Promise<{ drawing: Drawing; removed: Partial<Record<Removed, number>> }>;
  listDrawings(query: string, limit: number): Promise<{ drawings: DrawingSummary[]; total: number }>;
  /** Opening one puts it in the library. */
  openDrawing(id: string): Promise<Drawing>;
  saveDrawing(id: string, content: DrawingContent): Promise<void>;
  duplicateDrawing(id: string): Promise<Drawing>;
  removeDrawing(id: string): Promise<void>;

  /** `decimals` is how many digits the numbers keep. */
  cleanDrawing(svg: string, decimals: number): Promise<string>;

  /** They ask where to save, and resolve to the name of what was saved, or to null when the user gave up. */
  exportSvg(name: string, svg: string): Promise<string | null>;
  exportReact(file: ReactFile, svg: string): Promise<string | null>;
  exportPng(name: string, svg: string, options: PngOptions): Promise<string | null>;
  exportIcons(name: string, svg: string, sets: IconSetId[], options: IconOptions): Promise<string | null>;
  /** Shows in the Explorer what was exported last. */
  showExport(): Promise<void>;
}

export const SVG_ICONS_CHANNELS = {
  createDrawings: 'svg-icons:create',
  adjustDrawing: 'svg-icons:adjust',
  cancelJob: 'svg-icons:cancel',
  addReference: 'svg-icons:add-reference',
  listCreations: 'svg-icons:creations',
  removeCreation: 'svg-icons:remove-creation',
  importDrawing: 'svg-icons:import',
  listDrawings: 'svg-icons:list',
  openDrawing: 'svg-icons:open',
  saveDrawing: 'svg-icons:save',
  duplicateDrawing: 'svg-icons:duplicate',
  removeDrawing: 'svg-icons:remove',
  cleanDrawing: 'svg-icons:clean',
  exportSvg: 'svg-icons:export-svg',
  exportReact: 'svg-icons:export-react',
  exportPng: 'svg-icons:export-png',
  exportIcons: 'svg-icons:export-icons',
  showExport: 'svg-icons:show-export',
} as const satisfies Record<keyof SvgIconsApi, string>;

/** Arrives by the event channel of the platform. */
export type SvgIconsEvent = { type: 'variation'; job: string; drawing: DrawingSummary };
