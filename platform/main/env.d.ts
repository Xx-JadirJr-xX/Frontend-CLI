/** Of the workstation, which everything goes out with. Put in the code at build time. */
declare const __VERSION__: string;
declare module '*.md?raw' {
  const source: string;
  export default source;
}
