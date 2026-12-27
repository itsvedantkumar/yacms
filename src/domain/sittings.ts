/** Rules for the weekly sittings of a doctor, shared by the forms and the assistant. */

/** `HH:MM`, 24 hours. */
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The most patients that can be booked in one sitting. */
export const MAX_SITTING_PATIENTS = 500;

/** Monday first. The value is how the database counts: 0 is Sunday. */
export const WEEKDAYS = [
  { value: 1, short: 'Mon', long: 'Monday' },
  { value: 2, short: 'Tue', long: 'Tuesday' },
  { value: 3, short: 'Wed', long: 'Wednesday' },
  { value: 4, short: 'Thu', long: 'Thursday' },
  { value: 5, short: 'Fri', long: 'Friday' },
  { value: 6, short: 'Sat', long: 'Saturday' },
  { value: 0, short: 'Sun', long: 'Sunday' },
];
