import { logUnexpected } from '@/auth/action';
import { paymentsTaken } from '@/services/bills';

/**
 * What the message after taking money says. The money is saved by then, so when this
 * cannot be read the action must not answer that nothing was saved: null instead.
 */
export const takenForMessage = (...of: Parameters<typeof paymentsTaken>) =>
  paymentsTaken(...of).catch((error: unknown) => {
    logUnexpected(error, 'paymentsTaken');
    return null;
  });
