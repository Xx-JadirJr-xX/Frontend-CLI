import type { IconLook } from './svg/compose';

export type IconSetId = 'windows' | 'web' | 'android' | 'ios';

export const ICON_SETS: Record<IconSetId, { name: string; summary: string }> = {
  windows: { name: 'Windows', summary: 'Um .ico com 7 tamanhos, de 16 a 256' },
  web: { name: 'Web', summary: 'favicon, ícones do celular, manifest e o trecho do HTML' },
  android: { name: 'Android', summary: 'mipmap em 5 densidades e o ícone adaptável' },
  ios: { name: 'iOS', summary: 'AppIcon.appiconset de 1024, sem transparência' },
};
export const ICON_SET_IDS = Object.keys(ICON_SETS) as IconSetId[];

export interface IconOptions {
  /** Of the app, in the files that carry it. */
  name: string;
  /** `#rrggbb`. Where the system does not take transparency it is always used. */
  background: string;
  /** Leaves out the background where the system allows it. */
  transparent: boolean;
  /** 1 is the largest that no system cuts. */
  scale: number;
  /** What `currentColor` becomes. */
  ink: string;
}

export type IconFile = { path: string } & (
  | { kind: 'png'; size: number; look: IconLook; /** Without a channel for transparency, which the App Store refuses. */ opaque?: boolean }
  | { kind: 'ico'; sizes: number[]; look: IconLook }
  | { kind: 'svg'; look: IconLook }
  | { kind: 'text'; text: string }
);

export const WINDOWS_SIZES = [16, 24, 32, 48, 64, 128, 256];
const FAVICON_SIZES = [16, 32, 48];
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

/** The largest square inside a circle, for both with 1 as the side. */
const INSIDE_CIRCLE = Math.SQRT1_2;
/** The circle that is never cut has 80% of the side in a maskable icon and 66 of 108 dp in an adaptive one. */
export const MASKABLE_SAFE = 0.8 * INSIDE_CIRCLE;
export const ADAPTIVE_SAFE = (66 / 108) * INSIDE_CIRCLE;
const ON_PLATE = 0.68;

export function iconFiles(set: IconSetId, { name, background, transparent, scale, ink }: IconOptions): IconFile[] {
  const look = (base: number, corner = 0, plate: string | null = background): IconLook => ({ background: plate, scale: Math.min(1, base * scale), corner, ink });
  /** For places that take any shape. */
  const free = transparent ? look(1, 0, null) : look(ON_PLATE, 0.2);
  if (set === 'windows') return [{ path: 'icon.ico', kind: 'ico', sizes: WINDOWS_SIZES, look: free }];
  if (set === 'ios') {
    return [
      { path: 'AppIcon.appiconset/AppIcon-1024.png', kind: 'png', size: 1024, look: look(ON_PLATE), opaque: true },
      { path: 'AppIcon.appiconset/Contents.json', kind: 'text', text: json({ images: [{ filename: 'AppIcon-1024.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }], info: { author: 'xcode', version: 1 } }) },
      { path: 'LEIA-ME.txt', kind: 'text', text: 'Arraste a pasta AppIcon.appiconset para Assets.xcassets, no Xcode, no lugar da que já existe.\nVale para o Xcode 14 ou mais novo, que cria os outros tamanhos a partir do de 1024.\n' },
    ];
  }
  if (set === 'web') {
    return [
      { path: 'favicon.ico', kind: 'ico', sizes: FAVICON_SIZES, look: free },
      { path: 'icon.svg', kind: 'svg', look: free },
      { path: 'apple-touch-icon.png', kind: 'png', size: 180, look: look(ON_PLATE), opaque: true },
      { path: 'icon-192.png', kind: 'png', size: 192, look: free },
      { path: 'icon-512.png', kind: 'png', size: 512, look: free },
      { path: 'icon-maskable-512.png', kind: 'png', size: 512, look: look(MASKABLE_SAFE), opaque: true },
      { path: 'site.webmanifest', kind: 'text', text: json(manifest(name, background)) },
      { path: 'head.html', kind: 'text', text: HEAD },
      { path: 'LEIA-ME.txt', kind: 'text', text: 'Copie os arquivos para a raiz do site e o conteúdo de head.html para dentro de <head>.\nSe o site já tem um manifest, copie só a parte "icons" de site.webmanifest para ele.\n' },
    ];
  }
  return [
    ...Object.entries(DENSITIES).flatMap(([density, factor]): IconFile[] => [
      { path: `res/mipmap-${density}/ic_launcher.png`, kind: 'png', size: 48 * factor, look: look(ON_PLATE, 0.2) },
      { path: `res/mipmap-${density}/ic_launcher_round.png`, kind: 'png', size: 48 * factor, look: look(0.92 * INSIDE_CIRCLE, 0.5) },
      { path: `res/mipmap-${density}/ic_launcher_foreground.png`, kind: 'png', size: 108 * factor, look: look(ADAPTIVE_SAFE, 0, null) },
    ]),
    { path: 'res/mipmap-anydpi-v26/ic_launcher.xml', kind: 'text', text: ADAPTIVE },
    { path: 'res/mipmap-anydpi-v26/ic_launcher_round.xml', kind: 'text', text: ADAPTIVE },
    { path: 'res/values/ic_launcher_background.xml', kind: 'text', text: `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${background.toUpperCase()}</color>\n</resources>\n` },
    // Full, but with the channel of transparency: Google Play asks for 32 bits.
    { path: 'play-store-512.png', kind: 'png', size: 512, look: look(ON_PLATE) },
    { path: 'LEIA-ME.txt', kind: 'text', text: 'Copie o conteúdo da pasta res para app/src/main/res, no projeto do Android Studio.\nO play-store-512.png é o ícone da página do aplicativo na Google Play.\n' },
  ];
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const manifest = (name: string, background: string) => ({
  name,
  short_name: name,
  icons: [
    { src: '/icon-192.png', type: 'image/png', sizes: '192x192' },
    { src: '/icon-512.png', type: 'image/png', sizes: '512x512' },
    { src: '/icon-maskable-512.png', type: 'image/png', sizes: '512x512', purpose: 'maskable' },
  ],
  theme_color: background,
  background_color: background,
  display: 'standalone',
});

const HEAD = `<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
`;

const ADAPTIVE = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;
