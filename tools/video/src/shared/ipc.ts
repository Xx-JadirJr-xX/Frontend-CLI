import type { ConversionSettings } from './convert';
import type { Queue } from './jobs';
import type { AddedMedia, Strip } from './media';
import type { ExportSettings, OpenProject, Project, ProjectSummary, TextImage } from './project';

/** What the interface can ask the main process to do, besides what the platform offers. */
export interface VideoApi {
  /** Asks the user for files. Empty when they give up. */
  pickMedia(kind: 'video' | 'sound'): Promise<AddedMedia>;
  /** The graphics card that takes part in the conversions. null when none can. */
  hardware(): Promise<string | null>;

  /** null means next to each original. */
  outputFolder(): Promise<string | null>;
  chooseOutputFolder(): Promise<string | null>;
  clearOutputFolder(): Promise<void>;

  convert(ids: string[], settings: ConversionSettings): Promise<void>;
  queue(): Promise<Queue>;
  pauseQueue(): Promise<void>;
  resumeQueue(): Promise<void>;
  cancelJob(id: string): Promise<void>;
  retryJob(id: string): Promise<void>;
  /** Takes the ones that are over off the list. The files stay. */
  clearJobs(): Promise<void>;
  showJob(id: string): Promise<void>;

  /** An address that plays in the preview. `failed` when the file itself did not. */
  preparePreview(id: string, failed: boolean): Promise<string>;
  strip(id: string): Promise<Strip>;
  /** The project was closed. What was made to show it can go when room is needed. */
  releasePreviews(): Promise<void>;

  listProjects(): Promise<ProjectSummary[]>;
  openProject(id: string): Promise<OpenProject>;
  saveProject(project: Project): Promise<void>;
  deleteProject(id: string): Promise<void>;
  /** Asks the user where a file has gone. Others that went to the same folder are found too. null when they give up. */
  findMedia(project: string, id: string): Promise<OpenProject | null>;
  exportProject(project: Project, settings: ExportSettings, texts: TextImage[]): Promise<void>;
}

export const VIDEO_CHANNELS = {
  pickMedia: 'video:pick-media',
  hardware: 'video:hardware',
  outputFolder: 'video:output-folder',
  chooseOutputFolder: 'video:choose-output-folder',
  clearOutputFolder: 'video:clear-output-folder',
  convert: 'video:convert',
  queue: 'video:queue',
  pauseQueue: 'video:pause-queue',
  resumeQueue: 'video:resume-queue',
  cancelJob: 'video:cancel-job',
  retryJob: 'video:retry-job',
  clearJobs: 'video:clear-jobs',
  showJob: 'video:show-job',
  preparePreview: 'video:prepare-preview',
  strip: 'video:strip',
  releasePreviews: 'video:release-previews',
  listProjects: 'video:list-projects',
  openProject: 'video:open-project',
  saveProject: 'video:save-project',
  deleteProject: 'video:delete-project',
  findMedia: 'video:find-media',
  exportProject: 'video:export-project',
} as const satisfies Record<keyof VideoApi, string>;

/** Only the preload script uses it: it is the one that turns dropped files into paths, so the page cannot make one up. */
export const DROP_CHANNEL = 'video:drop';
