import { clipAt, placeClips, trackVolume, type Placed } from '@tool/shared/edit';
import { placeInFrame, turned } from '@tool/shared/layout';
import type { Media } from '@tool/shared/media';
import type { Project } from '@tool/shared/project';

export interface Scene {
  project: Project;
  media: Record<string, Media>;
  /** The address of each file that is ready to play. */
  urls: Record<string, string | null>;
  /** The clip shown whole, while its crop is chosen. */
  cropping: string | null;
}

interface Callbacks {
  onTime(time: number): void;
  onEnd(): void;
  /** A file that did not play. */
  onFail(media: string): void;
}

/** A video on the stage, and which clip it has. */
interface Screen {
  box: HTMLElement;
  video: HTMLVideoElement;
  clip: string | null;
  media: string | null;
  /** Where to go once it gets where it is going. */
  next: number | null;
}

/** Less than this is not worth another trip to the file. */
const CLOSE = 0.004;
/** The sound of the track is brought back when it is this far, in seconds. */
const DRIFT = 0.15;

/**
 * Plays the timeline without making a video of it. One screen is in front, and the other waits,
 * stopped at the first frame of the next clip, so that the change is immediate.
 */
export class Player {
  private readonly screens: [Screen, Screen];
  private front = 0;
  private scene: Scene | null = null;
  private placed: Placed[] = [];
  private current: Placed | null = null;
  private time = 0;
  private playing = false;
  private frame = 0;
  private gains = new Map<HTMLMediaElement, GainNode>();
  private audio: AudioContext | null = null;
  private readonly leave = new AbortController();

  constructor(
    boxes: [HTMLElement, HTMLElement],
    private readonly track: HTMLAudioElement,
    private readonly callbacks: Callbacks,
  ) {
    const { signal } = this.leave;
    this.screens = boxes.map((box): Screen => {
      const screen: Screen = { box, video: box.querySelector('video')!, clip: null, media: null, next: null };
      const { video } = screen;
      const fail = () => screen.media && video.src && this.callbacks.onFail(screen.media);
      video.addEventListener('error', fail, { signal });
      // Some files play only their sound, and say nothing.
      video.addEventListener('loadedmetadata', () => video.videoWidth === 0 && fail(), { signal });
      video.addEventListener(
        'seeked',
        () => {
          const { next } = screen;
          screen.next = null;
          if (next !== null) this.go(screen, next);
        },
        { signal },
      );
      return screen;
    }) as [Screen, Screen];
  }

  dispose(): void {
    this.leave.abort();
    cancelAnimationFrame(this.frame);
    for (const media of [...this.screens.map(({ video }) => video), this.track]) {
      media.pause();
      media.removeAttribute('src');
      media.load();
    }
    void this.audio?.close();
  }

  /** The project changed, or something in it is ready now. */
  update(scene: Scene): void {
    this.scene = scene;
    this.placed = placeClips(scene.project);
    this.show(this.time);
    if (this.playing) this.start();
  }

  seek(time: number): void {
    if (Math.abs(time - this.time) < CLOSE / 4) return;
    this.show(time);
    if (this.playing) this.start();
  }

  play(): void {
    if (this.playing) return;
    this.playing = true;
    this.start();
    this.frame = requestAnimationFrame(this.tick);
  }

  pause(): void {
    this.playing = false;
    cancelAnimationFrame(this.frame);
    for (const { video } of this.screens) video.pause();
    this.track.pause();
  }

  /** Puts a moment of the timeline on the screen. */
  private show(time: number): void {
    this.time = time;
    const scene = this.scene;
    if (!scene) return;
    this.current = clipAt(scene.project, time);
    if (!this.current) return this.screens.forEach(({ box }) => (box.hidden = true));
    const { clip, from } = this.current;
    // The one that already has it goes to the front.
    const holder = this.screens.findIndex((screen) => screen.clip === clip.id);
    if (holder >= 0) this.front = holder;
    this.load(this.ahead, this.current, Math.min(clip.start + (time - from) * clip.speed, clip.end - CLOSE));
    this.reveal();
    this.prepareNext();
    this.followTrack(true);
  }

  private get ahead(): Screen {
    return this.screens[this.front]!;
  }
  private get behind(): Screen {
    return this.screens[1 - this.front]!;
  }

  private reveal(): void {
    this.ahead.box.hidden = false;
    this.behind.box.hidden = true;
    this.behind.video.pause();
  }

  private load(screen: Screen, { clip }: Placed, second: number): void {
    const { video } = screen;
    const url = this.scene!.urls[clip.media] ?? null;
    screen.clip = clip.id;
    screen.media = clip.media;
    if (!url) {
      if (video.hasAttribute('src')) {
        video.removeAttribute('src');
        video.load();
      }
    } else if (video.getAttribute('src') !== url) {
      screen.next = null;
      video.src = url;
    }
    this.dress(screen, clip);
    if (url) this.go(screen, second);
  }

  /** Only the last of many requests matters, as when the user drags the playhead. */
  private go(screen: Screen, second: number): void {
    const { video } = screen;
    if (video.seeking && video.readyState > 0) screen.next = second;
    else if (Math.abs(video.currentTime - second) > CLOSE) video.currentTime = second;
  }

  /** Size, place, turn, speed and volume. All in parts of the frame, so it does not matter how large the stage is. */
  private dress({ box, video }: Screen, clip: Placed['clip']): void {
    const { project, media, cropping } = this.scene!;
    const size = media[clip.media]?.video;
    if (!size) return;
    const { crop, target } = placeInFrame(size, cropping === clip.id ? { ...clip, crop: null } : clip, project);
    const whole = turned(size, clip);
    const percent = (part: number, all: number) => `${(part / all) * 100}%`;
    Object.assign(box.style, { left: percent(target.x, project.width), top: percent(target.y, project.height), width: percent(target.width, project.width), height: percent(target.height, project.height) });
    Object.assign(video.style, {
      left: percent(whole.width / 2 - crop.x, crop.width),
      top: percent(whole.height / 2 - crop.y, crop.height),
      width: percent(size.width, crop.width),
      height: percent(size.height, crop.height),
      transform: `translate(-50%, -50%) rotate(${clip.rotation}deg)`,
    });
    video.playbackRate = clip.speed;
    this.setVolume(video, clip.muted || project.soundtrack?.replace ? 0 : clip.volume);
  }

  /** Over 100% only Web Audio can do, so it comes in only then. */
  private setVolume(element: HTMLMediaElement, volume: number): void {
    let gain = this.gains.get(element);
    if (volume > 1 && !gain) {
      this.audio ??= new AudioContext();
      gain = this.audio.createGain();
      this.audio.createMediaElementSource(element).connect(gain).connect(this.audio.destination);
      this.gains.set(element, gain);
    }
    if (gain) gain.gain.value = volume;
    element.volume = gain ? 1 : volume;
  }

  private prepareNext(): void {
    const next = this.placed[(this.current?.index ?? 0) + 1];
    if (next && !this.continues(this.current!, next)) this.load(this.behind, next, next.clip.start);
  }

  /** Whether the next clip is just what comes after in the same file, so there is nothing to change. */
  private continues({ clip: a }: Placed, { clip: b }: Placed): boolean {
    return a.media === b.media && Math.abs(a.end - b.start) < CLOSE && a.speed === b.speed;
  }

  private start(): void {
    void this.audio?.resume();
    const { video } = this.ahead;
    // Interrupted by a pause, or by another place to go to. The next tick deals with it.
    if (this.current && video.src) void video.play().catch(() => {});
    this.followTrack(true);
  }

  private readonly tick = (): void => {
    if (!this.playing) return;
    this.frame = requestAnimationFrame(this.tick);
    const { current } = this;
    const { video } = this.ahead;
    if (!current || !video.src || video.seeking || video.readyState < 2) return this.track.pause();
    if (video.paused && !video.ended) return void video.play().catch(() => {});
    const { clip, from, to, index } = current;
    const time = from + (video.currentTime - clip.start) / clip.speed;
    if (time < to - CLOSE && !video.ended) {
      this.time = Math.max(from, time);
      this.followTrack(false);
      return this.callbacks.onTime(this.time);
    }
    const next = this.placed[index + 1];
    this.time = to;
    this.callbacks.onTime(to);
    if (!next) {
      this.pause();
      return this.callbacks.onEnd();
    }
    this.current = next;
    if (this.continues(current, next)) {
      this.ahead.clip = next.clip.id;
      this.dress(this.ahead, next.clip);
    } else {
      this.front = 1 - this.front;
      // It is already there, unless the project changed a moment ago.
      if (this.ahead.clip !== next.clip.id) this.load(this.ahead, next, next.clip.start);
      void this.ahead.video.play().catch(() => {});
      this.reveal();
    }
    this.prepareNext();
  };

  /** Keeps the track with the picture. `now` even when they are close. */
  private followTrack(now: boolean): void {
    const { project, media, urls } = this.scene!;
    const { soundtrack } = project;
    const url = soundtrack && urls[soundtrack.media];
    const duration = soundtrack ? (media[soundtrack.media]?.duration ?? 0) : 0;
    if (!url || !duration) return this.track.pause();
    if (this.track.getAttribute('src') !== url) this.track.src = url;
    this.setVolume(this.track, trackVolume(soundtrack, this.time, this.placed.at(-1)?.to ?? 0));
    // It starts again when it ends before the video.
    const second = (this.time + soundtrack.offset) % duration;
    if (Math.abs(this.track.currentTime - second) > (now ? 0.05 : DRIFT)) this.track.currentTime = second;
    if (this.playing && this.track.paused) void this.track.play().catch(() => {});
  }
}
