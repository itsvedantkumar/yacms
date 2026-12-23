/**
 * Where to go after login. Anything but a plain path on this site becomes `/`, so a
 * crafted login link cannot send staff elsewhere. Only visible ASCII is accepted:
 * browsers drop tabs and line breaks, which would turn `/<tab>/evil` into `//evil`.
 */
export function safeNextPath(next: unknown): string {
  const isSafe =
    typeof next === 'string' &&
    /^\/[\x21-\x5b\x5d-\x7e]*$/.test(next) &&
    !next.includes('//');
  return isSafe ? next : '/';
}
