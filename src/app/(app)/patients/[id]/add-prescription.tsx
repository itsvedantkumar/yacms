'use client';

import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, TextButton } from '@/components/button';
import { Dialog, DialogButtons } from '@/components/dialog';
import { FieldError, TextField } from '@/components/field';
import { FormError } from '@/components/form-error';
import { Notice } from '@/components/notice';
import { SubmitButton } from '@/components/submit-button';
import { useIsHydrated } from '@/components/use-early-input';
import { sendAction, useForm } from '@/components/use-form';
import { ValidationError } from '@/domain/errors';
import { PHOTOS_PER_PRESCRIPTION } from '@/domain/photo-limits';
import { countPrescriptions, savePrescription } from './actions';
import { type PhotoPage, toPage } from './photo-page';

type Props = {
  patient: { id: number; name: string; uhid: string };
  today: string;
  /** How many photos of prescriptions the page shows or can show. */
  photos: number;
  /** The address of this patient for a phone, drawn. `null` in the public demo. */
  code: { size: number; path: string } | null;
  /** For a phone that comes from the code. */
  opensAtOnce: boolean;
};

export function AddPrescription({ opensAtOnce, ...props }: Props) {
  const isHydrated = useIsHydrated();
  const [startsOpen] = useState(opensAtOnce);
  const [wasOpened, setWasOpened] = useState<boolean>();
  // Not in the HTML of the server, which has no place for a dialog.
  const isOpen = wasOpened ?? (startsOpen && isHydrated);
  const close = () => setWasOpened(false);

  useEffect(() => {
    // Loading the page again is not asking for the window again.
    if (startsOpen) window.history.replaceState(null, '', window.location.pathname);
  }, [startsOpen]);

  const { name, uhid } = props.patient;
  return (
    <>
      <Button onClick={() => setWasOpened(true)}>Add prescription</Button>
      {isOpen && (
        <Dialog title="Add prescription" onClose={close}>
          <p className="-mt-3 mb-5 wrap-anywhere text-quiet">
            For {name}, <span className="whitespace-nowrap">{uhid}</span>
          </p>
          {props.code ? (
            <PrescriptionForm {...props} code={props.code} onClose={close} />
          ) : (
            <div className="space-y-5">
              <Notice>Adding photos is switched off in the public demo.</Notice>
              <DialogButtons>
                <Button onClick={close}>Go back</Button>
              </DialogButtons>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}

type FormProps = Omit<Props, 'opensAtOnce' | 'code'> & {
  code: NonNullable<Props['code']>;
  onClose: () => void;
};

/** First the ways to a photo, then the pages with their date. */
function PrescriptionForm({ patient, today, photos, code, onClose }: FormProps) {
  const [pages, setPages] = useState<PhotoPage[]>([]);
  const [writtenOn, setWrittenOn] = useState(today);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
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
    onDone: onClose,
  });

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
    let error =
      chosen.length > room ? `At most ${PHOTOS_PER_PRESCRIPTION} pages.` : undefined;
    for (const file of chosen.slice(0, room)) {
      try {
        const page = await toPage(file);
        change(() => setPages((before) => [...before, page]));
      } catch (reason) {
        if (!(reason instanceof ValidationError)) throw reason;
        error = reason.message;
      }
    }
    setFileError(error);
    setIsOpening(false);
  }

  // With `accept` an iPhone hands over a JPEG and not its own kind of file.
  const input = { type: 'file', hidden: true, accept: PHOTO_TYPES, onChange: take };
  const inputs = (
    <>
      <input ref={camera} capture="environment" {...input} />
      <input ref={files} multiple {...input} />
    </>
  );

  if (pages.length === 0) {
    return (
      <div className="space-y-5">
        {inputs}
        <Code code={code} patientId={patient.id} photos={photos} onArrival={onClose} />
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
    );
  }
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
    // The day is limited in the browser's calendar; the words for a wrong one are the app's.
    <form onSubmit={form.onSubmit} noValidate className="space-y-5">
      {inputs}
      <div>
        <ul className={isSingle ? '' : 'grid grid-cols-2 items-end gap-4'}>
          {pages.map(({ url, width, height }, i) => {
            const place = `${i + 1} of ${pages.length}`;
            return (
              <li key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element -- Not on a server. */}
                <img
                  src={url}
                  width={width}
                  height={height}
                  alt={`Prescription, page ${place}`}
                  className="mx-auto h-auto max-h-96 w-auto max-w-full rounded-md border border-line"
                />
                <div className="flex items-center justify-between gap-3">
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
                      change(() => setPages(pages.filter((_, other) => other !== i)));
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
      <TextField
        label="Date on the prescription"
        type="date"
        max={today}
        value={writtenOn}
        onChange={(event) => change(() => setWrittenOn(event.target.value))}
        error={form.errors.writtenOn}
      />
      <FormError state={form.state} />
      <DialogButtons>
        <SubmitButton isPending={isBusy} pendingLabel={isOpening ? OPENING : undefined}>
          Save prescription
        </SubmitButton>
        <Button onClick={onClose}>Go back</Button>
      </DialogButtons>
    </form>
  );
}

const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';
const OPENING = 'Opening the photo…';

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
  onArrival,
}: {
  code: { size: number; path: string };
  patientId: number;
  photos: number;
  onArrival: () => void;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [before] = useState(photos);

  useEffect(() => {
    const end = Date.now() + ASK_FOR;
    let timer = setTimeout(ask, ASK_EVERY);
    let isGone = false;
    async function ask() {
      const isSeen = !document.hidden && ref.current!.getClientRects().length > 0;
      if (isSeen) {
        // Never the page itself: without a connection the browser's error would replace it.
        const answer = await sendAction(countPrescriptions, { patientId });
        if (isGone || answer.isOutdated) return;
        if (answer.data && answer.data.photos > before) router.refresh();
      }
      if (Date.now() < end) timer = setTimeout(ask, ASK_EVERY);
    }
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, [patientId, before, router]);

  useEffect(() => {
    if (photos > before) onArrival();
  });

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
          Point the phone&apos;s camera at this code. The phone opens this patient, ready
          to take the photo. It then shows here by itself.
        </p>
      </div>
    </div>
  );
}
