/** What the interface can ask the main process to do, besides what the platform offers. */
export interface SvgIconsApi {
  ping(): Promise<string>;
}

export const SVG_ICONS_CHANNELS = {
  ping: 'svg-icons:ping',
} as const satisfies Record<keyof SvgIconsApi, string>;
