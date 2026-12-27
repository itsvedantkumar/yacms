import type { Vitals } from '@/domain/summary';

/**
 * The boxes hold the words of the clinic. The unit stands beside each, so that nobody has
 * to guess it; a temperature is written in either, so there it is part of what is typed.
 */
export const VITAL_LABELS: { name: keyof Vitals; label: string; onPaper: string }[] = [
  {
    name: 'temperature',
    label: 'Temperature (°F or °C)',
    onPaper: 'Temperature',
  },
  { name: 'pulse', label: 'Pulse (per minute)', onPaper: 'Pulse (per minute)' },
  { name: 'bp', label: 'BP (mmHg)', onPaper: 'BP (mmHg)' },
  {
    name: 'respiratoryRate',
    label: 'Respiratory rate (per minute)',
    onPaper: 'Respiratory rate (per minute)',
  },
  { name: 'spo2', label: 'SpO2 (%)', onPaper: 'SpO2 (%)' },
];
