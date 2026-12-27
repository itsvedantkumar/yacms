import { StatusBadge, type Tone } from '@/components/status-badge';

const STATES = {
  none: ['quiet', 'Not started'],
  draft: ['warn', 'Draft'],
  signed: ['good', 'Signed'],
} satisfies Record<string, [Tone, string]>;

/** How far the discharge summary of a stay is, the same in the list and on its pages. */
export function SummaryBadge({ state }: { state: keyof typeof STATES }) {
  const [tone, label] = STATES[state];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
