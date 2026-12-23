import { typedPaise } from '@/components/money-text';
import type { BillLine } from '@/domain/billing';
import type { Service } from '@/services/catalog';

/** Services and other items as typed. */
export type ItemsDraft = {
  /** Quantity of each ticked service, by its id. */
  quantities: Record<number, string>;
  others: { description: string; amount: string }[];
};
export const NO_ITEMS: ItemsDraft = { quantities: {}, others: [] };

/** One entry of `lines` in the input of the actions. */
export type LineDraft =
  | { kind: 'service'; serviceId: number; qty: string; doctorId?: number }
  | { kind: 'custom'; description: string; amount: string };

export type ItemLine = { label: string; paise: number; input: LineDraft };

export const NO_LINES_ERROR = 'Tick a service, or add another item.';
export const QTY_ERROR = 'Enter a quantity from 1 to 9999.';
export const DESCRIPTION_ERROR = 'Write what it is.';
export const AMOUNT_ERROR = 'Enter an amount above zero.';

/** Services in the order of the price list, then the other items. */
export function itemLines(
  { quantities, others }: ItemsDraft,
  services: Service[],
  /** Who gets the fee of a service that is a doctor's fee. */
  doctorId?: number
): ItemLine[] {
  const chosen = services.flatMap(({ id, name, pricePaise, isDoctorFee }): ItemLine[] => {
    const qty = quantities[id];
    if (qty === undefined) return [];
    const count = typedQuantity(qty);
    return [
      {
        label: count > 1 ? `${name} × ${count}` : name,
        paise: count * pricePaise,
        input: {
          kind: 'service',
          serviceId: id,
          qty,
          ...(isDoctorFee && { doctorId }),
        },
      },
    ];
  });
  return [
    ...chosen,
    ...others.map(({ description, amount }): ItemLine => ({
      label: description.trim() || 'Other item',
      paise: typedPaise(amount),
      input: { kind: 'custom', description, amount },
    })),
  ];
}

/** What is wrong with the items, keyed as the server does it. */
export function itemErrors(lines: ItemLine[]): Record<string, string> {
  const errors: Record<string, string> = {};
  lines.forEach(({ input, paise }, i) => {
    if (input.kind === 'service') {
      if (typedQuantity(input.qty) === 0) errors[`lines.${i}.qty`] = QTY_ERROR;
      return;
    }
    if (!input.description.trim()) errors[`lines.${i}.description`] = DESCRIPTION_ERROR;
    if (paise === 0) errors[`lines.${i}.amount`] = AMOUNT_ERROR;
  });
  return errors;
}

/** For the live total. GST is worked out by the server; prices already include it. */
export function toBillLines(paise: number[]): BillLine[] {
  return paise.map((grossPaise) => ({ grossPaise, gstRateBp: 0, discountable: true }));
}

/** Zero when it is not a quantity. */
function typedQuantity(text: string): number {
  return /^\d{1,4}$/.test(text.trim()) ? Number(text) : 0;
}
