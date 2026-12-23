import { StatusBadge, type Tone } from '@/components/status-badge';
import type { LabStatus } from '@/services/lab';

const LABELS: Record<LabStatus, [Tone, string]> = {
  sample_pending: ['warn', 'Waiting for sample'],
  sample_taken: ['quiet', 'Waiting for report'],
  report_ready: ['good', 'Report ready'],
};

export function LabStatusBadge({ status }: { status: LabStatus }) {
  const [tone, label] = LABELS[status];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
