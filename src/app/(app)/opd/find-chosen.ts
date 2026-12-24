import { NotFoundError } from '@/domain/errors';

/**
 * The record an address names, as in `?visit=12`; `null` when there is no such record or
 * the address is not an id. The list then shows as if nothing was chosen.
 */
export async function findChosen<T>(
  id: string | string[] | undefined,
  load: (id: number) => Promise<T>
): Promise<T | null> {
  if (typeof id !== 'string' || !/^[1-9]\d{0,8}$/.test(id)) return null;
  try {
    return await load(Number(id));
  } catch (error) {
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}
