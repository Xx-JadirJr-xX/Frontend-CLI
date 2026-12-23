/** What the interface can ask the main process to do, besides what the platform offers. */
export interface VideoApi {
  ping(): Promise<string>;
}

export const VIDEO_CHANNELS = {
  ping: 'video:ping',
} as const satisfies Record<keyof VideoApi, string>;
