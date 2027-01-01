import { expect, test, vi } from 'vitest';
import { saveDraft, type SummaryInput } from '@/app/(app)/ipd/[id]/summary/actions';

const actor = { id: 7, role: 'front_desk', name: 'Meera' } as const;
vi.mock('@/auth/session', () => ({ requireUser: async () => actor }));
vi.mock('@/db/client', () => ({ getDb: async () => ({ fake: 'db' }) }));

const WITHOUT_TYPE = {
  ...{ admissionId: 1, revision: null, dischargeDate: null, vitals: {} },
  ...{ diagnosis: 'Fever', treatment: '', medicines: [], followUp: '' },
};
const send = (input: object) => saveDraft({ ok: false }, input as SummaryInput);

test('a form opened before there was a discharge type is asked to reload', async () => {
  expect(await send(WITHOUT_TYPE)).toMatchObject({ ok: false, isOutdated: true });
});

test('a discharge type that is not on the list is refused', async () => {
  expect(await send({ ...WITHOUT_TYPE, dischargeType: 'absconded' })).toMatchObject({
    ok: false,
    fieldErrors: { dischargeType: 'Please check this.' },
  });
});
