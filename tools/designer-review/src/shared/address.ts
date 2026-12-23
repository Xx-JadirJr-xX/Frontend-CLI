/** Whether an address brings a user or a password, as in `https://user:password@site`. */
export function hasCredentials(url: string): boolean {
  const { username, password } = new URL(url);
  return username !== '' || password !== '';
}
