/** The same for two ways of writing the name of one file. Only Windows does not tell capital letters apart. */
export const pathKey = (path: string): string => (process.platform === 'win32' ? path.replaceAll('/', '\\').toLowerCase() : path);
