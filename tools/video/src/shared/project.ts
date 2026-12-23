import type { Quality, Size } from './convert';
import type { Media } from './media';

/** A part of the turned video, each number from 0 to 1. */
export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const ROTATIONS = [0, 90, 180, 270] as const;
/** Degrees, clockwise. */
export type Rotation = (typeof ROTATIONS)[number];

export interface Clip {
  id: string;
  media: string;
  /** Seconds of the original file. */
  start: number;
  end: number;
  speed: number;
  /** 1 is what the file has. */
  volume: number;
  muted: boolean;
  rotation: Rotation;
  crop: Crop | null;
}

export const FONTS = ['Segoe UI', 'Arial', 'Georgia', 'Impact', 'Consolas'] as const;

export interface TextItem {
  id: string;
  text: string;
  /** Seconds of the finished video. */
  start: number;
  end: number;
  /** Where its middle is, from 0 to 1. */
  x: number;
  y: number;
  /** The height of a line, as a part of the height of the video. */
  size: number;
  font: (typeof FONTS)[number];
  bold: boolean;
  /** `#rrggbb` */
  color: string;
  /** A dark box behind it. */
  box: boolean;
}

export interface Soundtrack {
  media: string;
  volume: number;
  /** Seconds of the sound to skip. */
  offset: number;
  /** Takes the place of the sound of the clips. */
  replace: boolean;
  /** Fades away at the end. */
  fade: boolean;
}

/** Sound has a whole number of samples in each frame of these, so it never drifts away from the picture. */
export const PROJECT_RATES = [24, 25, 30, 50, 60] as const;
export type ProjectRate = (typeof PROJECT_RATES)[number];

/** What is on the timeline. The page has all of it, and the main process adds where the files are. */
export interface Project extends Size {
  id: string;
  name: string;
  fps: ProjectRate;
  clips: Clip[];
  texts: TextItem[];
  soundtrack: Soundtrack | null;
}

export interface OpenProject {
  project: Project;
  media: Media[];
  /** The ids of the files that are no longer where they were. */
  missing: string[];
}

export interface ProjectSummary {
  id: string;
  name: string;
  /** Milliseconds. */
  updated: number;
  clips: number;
  duration: number;
}

export const LIMITS = {
  clips: 500,
  texts: 100,
  speed: { min: 0.25, max: 4 },
  volume: { min: 0, max: 2 },
  /** The least a side of the crop keeps. */
  crop: 0.05,
  text: 500,
} as const;

export interface ExportSettings {
  format: 'mp4' | 'mov' | 'webm';
  codec: 'h264' | 'h265';
  resolution: number | null;
  quality: Quality;
  hardware: boolean;
}

/** A text as it goes over the video: a picture of the whole frame. */
export interface TextImage {
  id: string;
  png: Uint8Array;
}
