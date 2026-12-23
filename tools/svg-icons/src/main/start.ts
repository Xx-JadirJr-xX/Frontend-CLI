import type { AppHost, RunningApp } from '@platform/main/app/run';
import { SVG_ICONS_CHANNELS, type SvgIconsApi } from '@tool/shared/ipc';

/** Builds the services behind the tool. Everything the page sends has to be validated here. */
export function startSvgIcons({ register }: AppHost): RunningApp {
  register<SvgIconsApi>(SVG_ICONS_CHANNELS, { ping: async () => 'pong' });
  return { dispose: async () => {} };
}
