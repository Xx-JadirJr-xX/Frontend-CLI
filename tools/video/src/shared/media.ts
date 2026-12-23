export interface VideoTrack {
  codec: string;
  /** As shown on the screen: turned, and with square pixels. */
  width: number;
  height: number;
  fps: number;
  pixelFormat: string;
  /** Its colours have to be brought down to what every screen shows. */
  hdr: boolean;
}

/** What FFprobe says about a file. */
export interface MediaInfo {
  /** Seconds. */
  duration: number;
  /** Bytes. */
  size: number;
  /** As FFmpeg calls it, such as `mov,mp4,m4a,3gp,3g2,mj2`. */
  format: string;
  video: VideoTrack | null;
  audio: { codec: string; channels: number } | null;
}

/** A file the user has chosen. The page knows it by the id, and never says a path. */
export interface Media extends MediaInfo {
  id: string;
  name: string;
  /** Only to be shown. */
  folder: string;
}

export interface AddedMedia {
  added: Media[];
  refused: { name: string; reason: string }[];
}

/** How far the light copy of a video is, for one that the preview cannot play. */
export type PreviewEvent = { type: 'video:preview'; id: string; progress: number };

export interface Strip {
  url: string;
  frames: number;
}

/** The page asks for the files through this protocol, which has only the ones the user has chosen. */
export const MEDIA_SCHEME = 'midia';
export type MediaPlace = 'arquivo' | 'previa' | 'tira';
export const mediaUrl = (place: MediaPlace, id: string): string => `${MEDIA_SCHEME}://${place}/${id}`;

/** Whether Chromium shows it as it is. H.265 depends on the computer, so it always gets a light copy. */
export function playsAsItIs({ format, video, audio }: MediaInfo): boolean {
  if (!/\b(?:mp4|webm|matroska|mp3|wav|ogg|flac)\b/.test(format)) return false;
  if (audio && !/^(?:aac|mp3|opus|vorbis|flac|pcm_s16le)$/.test(audio.codec)) return false;
  if (!video) return true;
  return /^(?:h264|vp8|vp9|av1)$/.test(video.codec) && /^yuvj?420p$/.test(video.pixelFormat) && !video.hdr;
}
