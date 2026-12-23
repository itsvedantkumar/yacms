/** IPD stays: admit, charges, discharge. The rules are in docs/spec.md, section 2. */
export {
  admitPatient,
  type AdmitInput,
  getOpenAdmission,
  updateStay,
} from './admissions/admit';
export { addCharge, type ChargeInput, removeCharge } from './admissions/charges';
export { dischargeAndBill } from './admissions/discharge';
export { type LastDay, lastDayCharges, repeatCharges } from './admissions/repeat';
export {
  type AdmissionView,
  type AdmittedRow,
  type DischargedRow,
  getAdmission,
  listAdmitted,
  listDischarged,
} from './admissions/views';
