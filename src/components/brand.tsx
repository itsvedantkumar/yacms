import { Icon } from './icon';

export function BrandMark() {
  return (
    <span className="grid size-mark shrink-0 place-items-center rounded-md bg-accent text-white">
      <Icon name="brand" size={20} />
    </span>
  );
}

/** Heads the pages that open without a login. */
export function Brand({ name }: { name: string }) {
  return (
    <p className="mb-5 flex items-center justify-center gap-3 text-title font-semibold">
      <BrandMark />
      <span className="min-w-0 wrap-break-word">{name}</span>
    </p>
  );
}
