import { memo, useMemo } from 'react';
import { fit, imageOf, sized } from '@tool/shared/svg/compose';
import { readSvg, sizeOf } from '@tool/shared/svg/read';

interface Props {
  svg: string;
  /** Of the square it has to fit in. */
  size: number;
  /** What `currentColor` becomes. */
  ink?: string;
  label: string;
}

/** The only way a drawing gets on the screen: checked again, and as an image, in which nothing runs. */
export const SvgImage = memo(function SvgImage({ svg, size, ink = '#1c2029', label }: Props) {
  const image = useMemo(() => {
    try {
      const { root } = readSvg(svg);
      const box = sizeOf(root);
      const { width, height } = fit(root, box.width >= box.height ? size : Math.max(1, Math.round((size * box.width) / box.height)));
      return { width, height, address: imageOf(sized(root, width, height, ink)) };
    } catch {
      return null;
    }
  }, [svg, size, ink]);
  if (!image) return <span className="muted">Não pode ser mostrado</span>;
  return <img src={image.address} width={image.width} height={image.height} alt={label} draggable={false} />;
});
