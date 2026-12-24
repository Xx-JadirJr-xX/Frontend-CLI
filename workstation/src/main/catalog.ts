import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { compareVersions, RUNTIME, type Catalog, type ToolPackage } from '@platform/shared/package';

const RELEASES = 'https://github.com/Xx-JadirJr-xX/Frontend-CLI/releases/download/';
/** Each system has its own: a tool brings libraries that only run on one, and older workstations take whatever is in theirs. */
const CATALOG = `${RELEASES}catalogo/${process.platform === 'win32' ? 'catalog' : 'catalog-linux'}.json`;
const TIMEOUT = 15_000;

export const version = z.string().regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/);
/** Also the name of a folder. */
export const toolId = z.string().regex(/^[a-z][a-z0-9-]{0,40}$/);

const catalog = z.object({
  v: z.literal(1),
  packages: z.array(
    z.object({
      id: toolId,
      name: z.string().max(100),
      version,
      runtime: z.number().int(),
      url: z.url().max(500),
      size: z.number().int().positive().max(2_000_000_000),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
    }),
  ),
});

/** The address given on the command line, for tests. Only from this same computer. */
export function catalogAddress(given: string): string {
  if (!given) return CATALOG;
  if (new URL(given).hostname !== '127.0.0.1') throw new Error('O catálogo de teste só pode vir deste computador.');
  return given;
}

/** Packages are only taken from where the catalogue itself comes from. */
const comesFrom = (address: string, url: string) => (address === CATALOG ? url.startsWith(RELEASES) : new URL(url).origin === new URL(address).origin);

export function readCatalog(value: unknown, address: string): Catalog {
  const { v, packages } = catalog.parse(value);
  return { v, packages: packages.filter(({ url }) => comesFrom(address, url)) };
}

/** The newest version that this workstation can run. */
export function newest({ packages }: Catalog, id: string, runtime = RUNTIME): ToolPackage | null {
  const fit = packages.filter((item) => item.id === id && item.runtime === runtime);
  return fit.sort((a, b) => compareVersions(b.version, a.version))[0] ?? null;
}

/** What can be downloaded. The last answer is kept, so the tools are still listed without a connection. */
export class CatalogClient {
  private known: Catalog;
  problem: string | null = null;

  constructor(
    private readonly address: string,
    private readonly cache: string,
  ) {
    try {
      this.known = readCatalog(JSON.parse(readFileSync(cache, 'utf8')), address);
    } catch {
      this.known = { v: 1, packages: [] };
    }
  }

  get(id: string): ToolPackage | null {
    return newest(this.known, id);
  }

  async refresh(): Promise<void> {
    try {
      const response = await fetch(this.address, { signal: AbortSignal.timeout(TIMEOUT), cache: 'no-store' });
      // Before the first tool is published there is no catalogue.
      if (response.status === 404) this.known = { v: 1, packages: [] };
      else if (!response.ok) throw new Error(`O servidor respondeu ${response.status}.`);
      else {
        const text = await response.text();
        this.known = readCatalog(JSON.parse(text), this.address);
        mkdirSync(dirname(this.cache), { recursive: true });
        writeFileSync(this.cache, text);
      }
      this.problem = null;
    } catch (error) {
      console.error('catalog', error);
      this.problem = 'Não foi possível consultar as ferramentas disponíveis. Confira a sua conexão.';
    }
  }
}
