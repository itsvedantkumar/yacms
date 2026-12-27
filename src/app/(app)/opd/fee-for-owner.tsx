import { Notice } from '@/components/notice';

/** In place of the fee form or its button, for staff who may not bill. */
export function FeeForOwner() {
  return <Notice>Fee not collected. The owner takes the fee.</Notice>;
}
