/** The part of Electron's `globalShortcut` used here. */
interface Registrar {
  register(accelerator: string, run: () => void): boolean;
  unregister(accelerator: string): void;
}

/** The one key combination that reaches the app from any program. */
export class GlobalShortcut {
  private current: string | null = null;

  constructor(
    private readonly registrar: Registrar,
    private readonly run: () => void,
  ) {}

  /** False when another program has the wanted one. */
  works(wanted: string | null): boolean {
    return this.current === wanted;
  }

  /** Returns whether it works. When another program has the new combination, the one from before stays. */
  set(accelerator: string | null): boolean {
    if (accelerator === this.current) return true;
    if (accelerator && !this.registrar.register(accelerator, this.run)) return false;
    if (this.current) this.registrar.unregister(this.current);
    this.current = accelerator;
    return true;
  }
}
