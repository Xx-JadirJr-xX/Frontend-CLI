/** What the interface can ask the main process to do, besides what the platform offers. */
export interface ImageApi {
  ping(): Promise<string>;
}

export const IMAGE_CHANNELS = {
  ping: 'image:ping',
} as const satisfies Record<keyof ImageApi, string>;
