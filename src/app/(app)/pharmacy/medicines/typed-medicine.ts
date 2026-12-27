import type { MedicineUnit } from '@/domain/stock';
import type { Medicine } from '@/services/stock';

/** The boxes of `MedicineFields`. */
export type TypedMedicine = {
  name: string;
  manufacturer: string;
  unit: MedicineUnit;
  reorderLevel: string;
  gstRateBp: number;
  hsn: string;
  scheduleH1: boolean;
  isActive: boolean;
};

/** Of a medicine on the list, or of a new one with this name. */
export function typedMedicine(medicine?: Medicine, name = ''): TypedMedicine {
  return {
    name: medicine?.name ?? name,
    manufacturer: medicine?.manufacturer ?? '',
    unit: (medicine?.unit ?? 'tablet') as MedicineUnit,
    reorderLevel: String(medicine?.reorderLevel ?? ''),
    gstRateBp: medicine?.gstRateBp ?? 500,
    hsn: medicine?.hsn ?? '3004',
    scheduleH1: medicine?.scheduleH1 ?? false,
    isActive: medicine?.isActive ?? true,
  };
}
