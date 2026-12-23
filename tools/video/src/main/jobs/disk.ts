import { statfs } from 'node:fs/promises';

/** Left for the rest of the computer. */
const SPARE = 200_000_000;
const size = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const gigabytes = (bytes: number) => `${size.format(bytes / 1_000_000_000)} GB`;

export type FreeSpace = (folder: string) => Promise<number>;

export const freeSpace: FreeSpace = async (folder) => {
  const { bavail, bsize } = await statfs(folder);
  return bavail * bsize;
};

/** Fails when the disk of the folder does not have room for this many bytes. */
export async function checkRoom(folder: string, bytes: number, free: FreeSpace = freeSpace): Promise<void> {
  const available = await free(folder).catch(() => {
    throw new Error('A pasta de destino não existe mais ou está em um disco desligado. Escolha outra.');
  });
  if (available < bytes + SPARE) throw new Error(`Falta espaço no disco: pode ser preciso ${gigabytes(bytes + SPARE)}, e há ${gigabytes(available)}.`);
}
