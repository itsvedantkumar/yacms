'use client';

import {
  type ChangeEvent,
  type ReactNode,
  startTransition,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Button, TextButton } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FieldError, TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { formatDay } from '@/components/format';
import { Notice } from '@/components/notice';
import { SubmitButton } from '@/components/submit-button';
import { useIsHydrated } from '@/components/use-early-input';
import { sendAction, useForm } from '@/components/use-form';
import { ValidationError } from '@/domain/errors';
import { PHOTOS_PER_PRESCRIPTION } from '@/domain/photo-limits';
import { countPrescriptions, savePrescription } from './actions';
import { NOT_A_PHOTO, type PhotoPage, toPage } from './photo-page';

type Props = {
  patient: { id: number; name: string; uhid: string };
  today: string;
  /** How many photos of prescriptions the page knows of. */
  photos: number;
  /** The address of this patient for a phone, drawn. `null` in the public demo. */
  code: { size: number; path: string } | null;
  /** For a phone that comes from the code. */
  opensAtOnce: boolean;
};

/** The button, the window it opens, and a line that says what was saved. */
export function AddPrescription({ opensAtOnce, ...props }: Props) {
  const isHydrated = useIsHydrated();
  const [startsOpen] = useState(opensAtOnce);
  const [wasOpened, setWasOpened] = useState<boolean>();
  // An older one can stand behind "Show all", where nobody would see that it came.
  const [saved, setSaved] = useState('');
  // Not in the HTML of the server, which has no place for a dialog.
  const isOpen = wasOpened ?? (startsOpen && isHydrated);

  useEffect(() => {
    // Loading the page again is not asking for the window again.
    if (startsOpen) window.history.replaceState(null, '', window.location.pathname);
  }, [startsOpen]);

  const { patient, code } = props;
  const close = () => setWasOpened(false);
  return (
    <>
      <Button
        onClick={() => {
          setSaved('');
          setWasOpened(true);
        }}
      >
        Add prescription
      </Button>
      <p role="status" className="w-full text-small text-good empty:hidden">
        {saved}
      </p>
      {isOpen && code && (
        <PrescriptionForm
          {...{ ...props, code }}
          onClose={close}
          onSaved={(words) => {
            setSaved(words);
            close();
          }}
        />
      )}
      {isOpen && !code && (
        <PrescriptionWindow patient={patient} onClose={close}>
          <div className="space-y-5">
            <Notice>Adding photos is switched off in the public demo.</Notice>
            <DialogButtons>
              <Button onClick={close}>Go back</Button>
            </DialogButtons>
          </div>
        </PrescriptionWindow>
      )}
    </>
  );
}

function PrescriptionWindow({
  patient: { name, uhid },
  onClose,
  children,
}: {
  patient: Props['patient'];
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog title="Add prescription" onClose={onClose}>
      <p className="-mt-3 mb-5 wrap-anywhere text-quiet">
        For {name}, <span className="whitespace-nowrap">{uhid}</span>
      </p>
      {children}
    </Dialog>
  );
}

type FormProps = Omit<Props, 'opensAtOnce' | 'code'> & {
  code: NonNullable<Props['code']>;
  onClose: () => void;
  onSaved: (words: string) => void;
};

/** First the ways to a photo, then the pages with their date. */
function PrescriptionForm({ patient, today, photos, code, onClose, onSaved }: FormProps) {
  const [pages, setPages] = useState<PhotoPage[]>([]);
  const [writtenOn, setWrittenOn] = useState(today);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  /** Which draft was last sent: what the server said of it is old news for another. */
  const [sentId, setSentId] = useState<string>();
  const [isOpening, setIsOpening] = useState(false);
  const [fileError, setFileError] = useState<string>();
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  /** The way of the last photo is that of the next page. */
  const [usesCamera, setUsesCamera] = useState(false);
  const form = useForm(savePrescription, {
    getInput: () => ({
      ...{ requestId, patientId: patient.id, writtenOn },
      pages: pages.map(({ file }) => file),
    }),
    onDone: () => onSaved(`Prescription of ${formatDay(writtenOn)} saved.`),
  });
  const partsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The button that was pressed may be gone, and the keyboard would start at the top.
    const parts = partsRef.current!;
    // The dialog or the whole page.
    const isLost = document.activeElement?.contains(parts) ?? true;
    if (isOpening || !isLost) return;
    const buttons = [...parts.querySelectorAll<HTMLElement>('button')];
    const main = parts.querySelector<HTMLElement>('[type=submit]');
    (main ?? buttons.find((button) => button.getClientRects().length > 0))?.focus();
  }, [pages.length, isOpening]);

  /** A repeated try keeps its id and is saved once; something changed is something new. */
  const change = (update: () => void) => {
    update();
    setRequestId(crypto.randomUUID());
  };

  async function take(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const chosen = [...(input.files ?? [])];
    // The same file can then be chosen again.
    input.value = '';
    if (chosen.length === 0) return;
    setUsesCamera(input === camera.current);
    setIsOpening(true);
    const room = PHOTOS_PER_PRESCRIPTION - pages.length;
    let error = chosen.length > room ? TOO_MANY : undefined;
    for (const file of chosen.slice(0, room)) {
      try {
        const page = await toPage(file);
        change(() => setPages((before) => [...before, page]));
      } catch (reason) {
        // Also when the phone has no memory left for it.
        error = reason instanceof ValidationError ? reason.message : NOT_A_PHOTO;
      }
    }
    setFileError(error);
    setIsOpening(false);
  }

  // With `accept` an iPhone hands over a JPEG and not its own kind of file.
  const input = { type: 'file', hidden: true, accept: PHOTO_TYPES, onChange: take };
  const isBusy = isOpening || form.isPending;
  const isSingle = pages.length === 1;
  const addPage = pages.length < PHOTOS_PER_PRESCRIPTION && (
    <TextButton
      disabled={isBusy}
      onClick={() => (usesCamera ? camera : files).current!.click()}
    >
      Add another page
    </TextButton>
  );
  return (
    // Not closed while it is saved: it would look as if that had been stopped.
    <PrescriptionWindow
      patient={patient}
      onClose={() => {
        if (!form.isPending) onClose();
      }}
    >
      <div ref={partsRef}>
        <input ref={camera} capture="environment" {...input} />
        <input ref={files} multiple {...input} />
        <p role="status" className="sr-only">
          {pages.length > 0 && `Pages: ${pages.length}`}
        </p>
        {pages.length === 0 ? (
          <div className="space-y-5">
            <Code
              {...{ code, photos, isOpening }}
              patientId={patient.id}
              onArrival={() => onSaved('The photo from the phone is saved.')}
            />
            <FieldError>{fileError}</FieldError>
            <div className="grid gap-2 desk:grid-cols-wide-auto">
              <Button
                variant="primary"
                className="desk:hidden"
                disabled={isOpening}
                onClick={() => camera.current!.click()}
              >
                {isOpening ? OPENING : 'Take photo'}
              </Button>
              <Button disabled={isOpening} onClick={() => files.current!.click()}>
                <span className="desk:hidden">Choose a photo</span>
                <span className="handheld:hidden">
                  {isOpening ? OPENING : 'Choose a photo on this computer'}
                </span>
              </Button>
              <Button onClick={onClose}>Go back</Button>
            </div>
          </div>
        ) : (
          // The day is limited in the browser's calendar; the words for a wrong one are ours.
          <form
            noValidate
            onSubmit={(event) => {
              setSentId(requestId);
              setFileError(undefined);
              form.onSubmit(event);
            }}
            className="space-y-5"
          >
            <div>
              <ul className={isSingle ? '' : 'grid grid-cols-2 items-end gap-4'}>
                {pages.map(({ url, width, height }, i) => {
                  const place = `${i + 1} of ${pages.length}`;
                  return (
                    <li key={i}>
                      <Image
                        // As it is: the server never sees it before it is saved.
                        unoptimized
                        src={url}
                        width={width}
                        height={height}
                        alt={`Prescription, page ${place}`}
                        className="mx-auto h-auto max-h-96 w-auto max-w-full rounded-md border border-line"
                      />
                      <div
                        className={`flex items-center gap-3 ${isSingle ? 'justify-between' : ''}`}
                      >
                        {isSingle ? (
                          addPage
                        ) : (
                          <span aria-hidden className="text-small text-quiet">
                            Page {place}
                          </span>
                        )}
                        <TextButton
                          aria-label={isSingle ? undefined : `Remove page ${place}`}
                          disabled={isBusy}
                          onClick={() => {
                            change(() =>
                              setPages(pages.filter((_, other) => other !== i))
                            );
                            setFileError(undefined);
                          }}
                        >
                          Remove
                        </TextButton>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {!isSingle && addPage}
              <FieldError>{fileError}</FieldError>
            </div>
            <div data-dialog-foot className="dialog-foot space-y-4">
              <TextField
                label="Date on the prescription"
                type="date"
                max={today}
                value={writtenOn}
                onChange={(event) => change(() => setWrittenOn(event.target.value))}
                error={form.errors.writtenOn}
              />
              {sentId === requestId && !form.isPending && (
                <FormError state={form.state} />
              )}
              <DialogButtons>
                <SubmitButton
                  isPending={isBusy}
                  pendingLabel={isOpening ? OPENING : undefined}
                >
                  Save prescription
                </SubmitButton>
                <Button disabled={form.isPending} onClick={onClose}>
                  Go back
                </Button>
              </DialogButtons>
            </div>
          </form>
        )}
      </div>
    </PrescriptionWindow>
  );
}

const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';
const OPENING = 'Opening the photo…';
const TOO_MANY = `At most ${PHOTOS_PER_PRESCRIPTION} pages. The other photos were left out.`;

const ASK_EVERY = 4_000;
const ASK_FOR = 10 * 60_000;

/**
 * On a laptop: the way to this patient on a phone. While it can be seen it asks whether a
 * photo has come, and loads the page anew when one has.
 */
function Code({
  code,
  patientId,
  photos,
  isOpening,
  onArrival,
}: {
  code: { size: number; path: string };
  patientId: number;
  photos: number;
  /** A photo of this computer is on its way, and must not be lost to one of the phone. */
  isOpening: boolean;
  onArrival: () => void;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  // What came before the window was opened is not what it waits for.
  const welcome = useEffectEvent((count: number, before: number | undefined) => {
    const isNew = before !== undefined && count > before && !isOpening;
    if (!isNew && !(before === undefined && count !== photos)) return;
    startTransition(() => {
      router.refresh();
      if (isNew) onArrival();
    });
  });

  useEffect(() => {
    const end = Date.now() + ASK_FOR;
    let timer: number | undefined;
    let isGone = false;
    let before: number | undefined;
    async function ask() {
      const isSeen = !document.hidden && ref.current!.getClientRects().length > 0;
      if (isSeen) {
        // Never the page itself: without a connection the browser's error would replace it.
        const { data, isOutdated } = await sendAction(countPrescriptions, { patientId });
        if (isGone || isOutdated) return;
        if (data) {
          welcome(data.photos, before);
          // Lower once the owner has removed one, or the next would not be noticed.
          before = Math.min(before ?? data.photos, data.photos);
        }
      }
      if (Date.now() < end) timer = window.setTimeout(ask, ASK_EVERY);
    }
    void ask();
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [patientId]);

  return (
    <div ref={ref} className="flex items-center gap-5 handheld:hidden">
      <svg
        viewBox={`0 0 ${code.size} ${code.size}`}
        role="img"
        aria-label="Code for the phone's camera"
        shapeRendering="crispEdges"
        className="size-44 shrink-0"
      >
        <path d={code.path} />
      </svg>
      <div>
        <p className="font-semibold">Take it with a phone</p>
        <p className="mt-1 text-quiet">
          Point the phone&apos;s camera at this code and sign in if it asks. The phone
          opens this patient, ready to take the photo. It then shows here by itself.
        </p>
      </div>
    </div>
  );
}
