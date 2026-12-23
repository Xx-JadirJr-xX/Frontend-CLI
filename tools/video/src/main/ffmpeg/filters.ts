/** Brings the colours of an HDR video to what every screen shows. It would look washed out without it. */
export const TO_SDR = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv';

/** For values that are written inside a filter. Only numbers go there. */
export const number = (value: number): string => {
  if (!Number.isFinite(value)) throw new Error('Número inválido.');
  return String(Number(value.toFixed(6)));
};

/** Each `atempo` goes only down to half the speed. */
export function tempo(speed: number): string[] {
  const steps: string[] = [];
  let left = speed;
  for (; left < 0.5; left *= 2) steps.push('atempo=0.5');
  if (Math.abs(left - 1) > 1e-6) steps.push(`atempo=${number(left)}`);
  return steps;
}
