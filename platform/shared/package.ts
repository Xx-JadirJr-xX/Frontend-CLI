/**
 * What a tool expects from the program that runs it: the version of Electron, and so of Node and
 * Chromium. A tool built for one does not open in another. Grows with each major version of Electron.
 */
export const RUNTIME = 45;

/** `manifest.json`, at the root of the package of a tool. */
export interface ToolManifest {
  id: string;
  name: string;
  version: string;
  runtime: number;
}

/** A package that can be downloaded. */
export interface ToolPackage extends ToolManifest {
  url: string;
  size: number;
  sha256: string;
}

/** `catalog.json`: everything that was published, for every runtime. */
export interface Catalog {
  v: 1;
  packages: ToolPackage[];
}

/** Positive when `a` is newer. Only for versions like `1.2.3`. */
export function compareVersions(a: string, b: string): number {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number));
  return left!.map((part, index) => part - right![index]!).find((difference) => difference !== 0) ?? 0;
}
