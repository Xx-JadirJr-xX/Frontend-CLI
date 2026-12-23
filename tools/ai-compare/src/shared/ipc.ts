/** What the interface can ask the main process to do, besides what the platform offers. */
export interface AiCompareApi {
  ping(): Promise<string>;
}

export const AI_COMPARE_CHANNELS = {
  ping: 'ai-compare:ping',
} as const satisfies Record<keyof AiCompareApi, string>;
