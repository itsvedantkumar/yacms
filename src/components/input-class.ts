// The ring of the focus covers the border, except a red one: then it stands around it.
const BOX =
  'w-full min-w-0 rounded-md border border-edge bg-surface px-3 text-control -outline-offset-1 aria-invalid:border-danger aria-invalid:outline-offset-2 disabled:border-line disabled:bg-page disabled:text-quiet';

/** The look of a text box. Apart from `Field`, so that server components can use it. */
export const inputClass = `${BOX} grid h-control items-center`; // Safari needs a grid to centre a date
/** The same for a box of several lines. */
export const textAreaClass = `${BOX} block py-2`;
/** The patient search in the header, which stands on the ground and not in a form. */
export const searchInputClass =
  'h-control w-full min-w-0 rounded-md border border-line-strong bg-surface pr-3.5 pl-10.5 text-control -outline-offset-1 hover:border-line-hover';
