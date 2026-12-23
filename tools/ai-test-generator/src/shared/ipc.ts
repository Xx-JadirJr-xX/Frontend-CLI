/** What the interface can ask the main process to do, besides what the platform offers. */
export interface AiTestGeneratorApi {
  ping(): Promise<string>;
}

export const AI_TEST_GENERATOR_CHANNELS = {
  ping: 'ai-test-generator:ping',
} as const satisfies Record<keyof AiTestGeneratorApi, string>;
