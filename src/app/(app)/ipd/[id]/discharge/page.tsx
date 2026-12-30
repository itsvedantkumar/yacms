import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { idParam, orNotFound, requirePermission } from '@/auth/page-access';
import { LinkButton } from '@/components/button';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { ageAndSex, BILL_TYPE_LABELS, formatDay } from '@/components/format';
import { Page } from '@/components/page';
import { Panel } from '@/components/panel';
import { WholeNumbers } from '@/components/whole-numbers';
import { getDb } from '@/db/client';
import { formatINR } from '@/domain/money';
import { type AdmissionView, getAdmission } from '@/services/admissions';
import { DischargeForm } from './discharge-form';

export const metadata: Metadata = { title: 'Discharge' };

type Props = { params: Promise<{ id: string }> };

export default async function DischargePage({ params }: Props) {
  const actor = await requirePermission('bill.create.ipd');
  const admissionId = idParam((await params).id);
  const view = await orNotFound(getAdmission(await getDb(), actor, admissionId));
  const { admission, patient, lines, taxed, depositsPaise } = view;
  if (admission.status === 'discharged') redirect(`/ipd/${admissionId}`);

  const hasLines = lines.length > 0;
  return (
    <Page
      title={`Discharge ${patient.name}`}
      subtitle={
        <span className="tabular-nums">
          {[patient.uhid, ageAndSex(patient), patient.phone].filter(Boolean).join(', ')}
        </span>
      }
      back={{ href: `/ipd/${admissionId}`, label: 'Back to the stay' }}
    >
      {!hasLines ? (
        <EmptyState
          title="There is nothing to bill yet"
          action={<LinkButton href={`/ipd/${admissionId}`}>Back to charges</LinkButton>}
        >
          Add the charges for this stay first.
        </EmptyState>
      ) : (
        <DischargeForm
          admissionId={admissionId}
          lines={lines}
          taxed={taxed}
          depositsPaise={depositsPaise}
        >
          <BillLines view={view} />
        </DischargeForm>
      )}
    </Page>
  );
}

/** What the final bill will list, in the same order. */
function BillLines({ view }: { view: AdmissionView }) {
  const { admission, accountBills } = view;
  const charges = view.charges.filter((charge) => charge.removedAt === null);
  const rows = [
    ...charges.map((charge) => ({
      key: `charge-${charge.id}`,
      name: charge.description,
      detail: [
        formatDay(charge.chargedOn),
        charge.qty > 1 && `${formatINR(charge.unitPricePaise)} each`,
      ]
        .filter(Boolean)
        .join(', '),
      qty: charge.qty,
      qtyInAll: qtyInAll(charge, charges),
      paise: charge.amountPaise,
    })),
    ...accountBills.map(({ id, type, billNo, totalPaise }) => ({
      key: `bill-${id}`,
      name: `${BILL_TYPE_LABELS[type]} bill ${billNo}`,
      detail: 'A discount does not apply to this',
      qty: null,
      qtyInAll: null,
      paise: totalPaise,
    })),
  ];
  return (
    <>
      <Panel>
        <p>
          Admission <WholeNumbers>{admission.ipNo}</WholeNumbers>.{' '}
          <span className="font-semibold">Days admitted: {admission.days}.</span>{' '}
          {admission.days > 1 && (
            <span className="text-quiet">
              Check that everything charged by the day is there for each day.
            </span>
          )}
        </p>
      </Panel>
      <DataTable
        caption="Items on the final bill"
        title="Items on the final bill"
        rows={rows}
        rowKey={(row) => row.key}
        empty={null}
        columns={[
          {
            header: 'Item',
            cell: ({ name, detail }) => (
              <>
                <WholeNumbers>{name}</WholeNumbers>
                <div className="text-small font-normal text-quiet">{detail}</div>
              </>
            ),
          },
          {
            header: 'Quantity',
            isNumber: true,
            cell: ({ qty, qtyInAll }) =>
              qty && (
                <>
                  {qty}
                  {qtyInAll && (
                    <div className="text-small text-quiet">{qtyInAll} in all</div>
                  )}
                </>
              ),
          },
          { header: 'Amount', isNumber: true, cell: ({ paise }) => formatINR(paise) },
        ]}
      />
    </>
  );
}

type Charge = AdmissionView['charges'][number];

/** On the last line of a service charged on several: how many together, or null. */
function qtyInAll(charge: Charge, charges: Charge[]): number | null {
  const same = charges.filter(({ description }) => description === charge.description);
  if (same.length === 1 || same.at(-1) !== charge) return null;
  return same.reduce((sum, { qty }) => sum + qty, 0);
}
