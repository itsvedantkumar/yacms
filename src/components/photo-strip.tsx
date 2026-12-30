import { removePhotoAction } from '@/app/(app)/photos/actions';
import type { PhotoFacts } from '@/services/photos';
import { linkButtonClass } from './button';
import { ConfirmDialog } from './confirm-dialog';

type Props = {
  /** The pages of one paper, in their order. */
  photos: (Pick<PhotoFacts, 'id' | 'width' | 'height'> & {
    /** Only for the style guide, whose photos are not in the database. */
    src?: string;
  })[];
  /** What they show: "Supplier's bill". */
  label: string;
  /** `thumb` in a list; `column` as wide as its column, to read beside something. */
  size: 'thumb' | 'column';
  canRemove: boolean;
};

/** Kept photos. Each opens at full size in a new tab. */
export function PhotoStrip({ photos, label, size, canRemove }: Props) {
  const isThumb = size === 'thumb';
  const text = isThumb ? 'text-small' : '';
  return (
    <ul className={isThumb ? 'flex flex-wrap gap-x-6 gap-y-2' : '-mb-2.5 space-y-5'}>
      {photos.map(({ id, width, height, src = `/photos/${id}` }, i) => (
        // "Remove" stands in the last line of the link and not inside it. A narrow photo
        // leaves room for both.
        <li key={id} className={`relative ${isThumb ? 'max-w-full min-w-24' : ''}`}>
          <a href={src} target="_blank" className="block rounded-md">
            {/* eslint-disable-next-line @next/next/no-img-element -- Next.js would keep a copy. */}
            <img
              src={src}
              loading="lazy"
              width={width}
              height={height}
              alt={`${label}, page ${i + 1} of ${photos.length}`}
              className={`rounded-md border border-line ${isThumb ? 'h-24 w-auto max-w-full object-cover' : 'h-auto w-full'}`}
            />
            {photos.length > 1 && (
              // The text of the photo says it already.
              <span aria-hidden className="mt-1 block text-small text-quiet">
                Page {i + 1} of {photos.length}
              </span>
            )}
            <span className={`${linkButtonClass} ${text}`}>
              {isThumb ? 'Open' : 'Open full size'}
            </span>
          </a>
          {canRemove && (
            <ConfirmDialog
              trigger="Remove"
              triggerLabel={
                photos.length > 1 ? `Remove page ${i + 1} of ${photos.length}` : undefined
              }
              triggerVariant="text"
              triggerClassName={`absolute right-0 bottom-0 ${text}`}
              title="Remove this photo?"
              confirmLabel="Remove"
              action={removePhotoAction}
              input={{ photoId: id }}
            >
              <p>It cannot be brought back.</p>
            </ConfirmDialog>
          )}
        </li>
      ))}
    </ul>
  );
}
