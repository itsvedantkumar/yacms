/**
 * The `key` of a form on a page that reads its address: `key={formKey(await searchParams)}`.
 * When only the part after the `?` changes, React keeps the form and all that was typed in
 * it, for the patient before. With this key another address is another form.
 */
export function formKey(searchParams: object): string {
  return JSON.stringify(searchParams);
}
