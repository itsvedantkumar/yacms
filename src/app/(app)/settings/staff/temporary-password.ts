import { randomInt } from 'node:crypto';

/** Without letters and digits that are easily mixed up, such as l, 1, o and 0. */
const CHARACTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

/** `kfm7-w3rt-xq9p`: easy to read out and to type on a phone. */
export function temporaryPassword(): string {
  const group = () =>
    Array.from({ length: 4 }, () => CHARACTERS[randomInt(CHARACTERS.length)]).join('');
  return `${group()}-${group()}-${group()}`;
}
