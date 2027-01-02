/** Bills and money. The rules are in docs/spec.md, sections 2 and 4. */
export { addBillLines, type AddLinesInput } from './bills/add-lines';
export { cancelBill } from './bills/cancel';
export { correctPaymentMode } from './bills/correct-mode';
export { createBill, type CreateBillInput, type LineInput } from './bills/create';
export {
  getPayment,
  type MoneyTarget,
  type PaymentResult,
  paymentsTaken,
  type PaymentView,
  recordPayment,
  refundPayment,
} from './bills/payments';
export {
  createShareLink,
  getSharedBill,
  hasShareLinks,
  turnOffShareLinks,
} from './bills/share';
export { type BillRow, type BillView, getBill, listBills } from './bills/views';

// Building blocks for other services, such as making the IPD final bill. They run
// inside the caller's transaction and leave the permission check to the caller.
export {
  type CreatedBill,
  findBillByRequest,
  insertBill,
  type PreparedBill,
  type PreparedLine,
} from './bills/insert';
export { lockAdmission, lockPatient } from './bills/locks';
export { depositBalance, type PaymentInput, type PaymentMode } from './bills/money';
export { loadSeller } from './bills/views';
