import { optimize } from 'svgo/browser';
import { readSvg } from '@tool/shared/svg/read';
import { writeSvg } from '@tool/shared/svg/write';

/**
 * Takes out what makes no difference and shortens the numbers. The shapes stay as they are, one by
 * one, so the drawing can still be changed. Checked before and after, as everything that comes in is.
 */
export function cleanSvg(svg: string, decimals: number): string {
  const before = writeSvg(readSvg(svg).root);
  const { data } = optimize(before, {
    multipass: true,
    floatPrecision: decimals,
    plugins: [
      {
        name: 'preset-default',
        params: {
          overrides: {
            // A rectangle is easier to change than the path that draws it.
            convertShapeToPath: false,
            mergePaths: false,
            // Would undo what the colour controls rely on.
            convertColors: { currentColor: false },
          },
        },
      },
    ],
  });
  const after = writeSvg(readSvg(data).root);
  return after.length < before.length ? after : before;
}
