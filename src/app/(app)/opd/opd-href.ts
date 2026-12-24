/** The list of one doctor on one day, with one visit open beside it. */
export function opdHref(chosen: {
  date?: string;
  doctor: number;
  visit?: number;
}): string {
  const params = Object.entries(chosen).filter(([, value]) => value !== undefined);
  return `/opd?${params.map(([name, value]) => `${name}=${value}`).join('&')}`;
}
