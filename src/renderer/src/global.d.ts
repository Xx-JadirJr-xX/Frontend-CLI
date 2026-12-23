import type { DuetoBridge } from '@shared/ipc';

declare global {
  interface Window {
    dueto: DuetoBridge;
  }
}
