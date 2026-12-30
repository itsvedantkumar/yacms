'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  type FormEvent,
  type KeyboardEvent,
  useActionState,
  useId,
  useRef,
  useState,
  useTransition,
} from 'react';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { searchInputClass } from '@/components/input-class';
import type { FoundPatient } from '@/components/patients/patient-hit';
import { StatusBadge } from '@/components/status-badge';
import { useFound } from '@/components/use-found';
import { useEarlyInput } from '@/components/use-early-input';
import { sendAction } from '@/components/use-form';
import { formatINR } from '@/domain/money';
import { openSearch } from './patients/actions';

const MOST = 6;

/**
 * Finds a patient from every screen. Arrow keys move, Enter opens, Escape closes the list.
 * Enter with nothing marked shows all that match on the Patients screen, where it also goes
 * before the scripts have loaded.
 */
export function PatientSearch({
  initial,
  canRegister,
}: {
  /** What was searched for, on the screen with the results. */
  initial: string;
  canRegister: boolean;
}) {
  const router = useRouter();
  const listId = useId();
  const [changed, setChanged] = useState<string | null>(null);
  const typed = changed ?? initial;
  // Not at once on the screen that shows the results already.
  const [isOpen, setIsOpen] = useState(false);
  const [marked, setMarked] = useState(-1);
  const [isLeaving, startLeaving] = useTransition();
  const [problem, setProblem] = useState<string>();
  // For Enter before the scripts have loaded.
  const [, submitEarly] = useActionState(openSearch, { ok: false });
  const box = useRef<HTMLDivElement>(null);
  useEarlyInput(box);

  const text = typed.trim();
  const found = useFound<FoundPatient>(
    '/api/patients/search',
    isOpen ? text : '',
    // A single hit is what Enter opens; of several, someone must choose.
    ({ length }) => setMarked(length === 1 ? 0 : -1)
  );
  const patients = Array.isArray(found) ? found : [];
  const isListOpen = isOpen && (found !== null || problem !== undefined);

  /** What is typed goes along in the request, never in an address. */
  function take(to: '/patients' | '/patients/new') {
    if (isLeaving) return;
    startLeaving(async () => {
      const { message } = await sendAction(openSearch, { text, to });
      setProblem(message);
      setIsOpen(message !== undefined);
    });
  }
  // One entry for each line that Enter can open.
  const lines: (() => void)[] = [
    ...patients.slice(0, MOST).map(({ id }) => () => {
      setIsOpen(false);
      router.push(`/patients/${id}`);
    }),
    ...(patients.length > MOST ? [() => take('/patients')] : []),
    ...(canRegister && Array.isArray(found) ? [() => take('/patients/new')] : []),
  ];

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (isListOpen && marked >= 0) lines[marked]!();
    else if (text.length >= 2) take('/patients');
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && isListOpen) {
      event.preventDefault();
      setIsOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setIsOpen(true);
      if (lines.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setMarked(
        marked < 0 && step < 0
          ? lines.length - 1
          : (marked + step + lines.length) % lines.length
      );
    }
  }
  const lineProps = (line: number) => ({
    id: `${listId}-${line}`,
    role: 'option',
    'aria-selected': line === marked,
    tabIndex: -1,
    className:
      'flex min-h-control w-full items-center gap-3 rounded-md px-2.5 py-2 text-left hover:bg-tint aria-selected:bg-tint',
  });
  return (
    <form
      action={submitEarly}
      role="search"
      onSubmit={onSubmit}
      className="relative"
      onBlur={({ currentTarget, relatedTarget }) => {
        if (!currentTarget.contains(relatedTarget)) setIsOpen(false);
      }}
    >
      <div ref={box} className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-quiet">
          <Icon name="search" />
        </span>
        <input
          id="find-patient"
          type="search"
          name="text"
          role="combobox"
          aria-label="Find a patient"
          aria-expanded={isListOpen}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            isListOpen && marked >= 0 ? `${listId}-${marked}` : undefined
          }
          autoComplete="off"
          spellCheck={false}
          minLength={2}
          maxLength={60}
          placeholder="Find a patient"
          value={typed}
          onChange={(event) => {
            setChanged(event.target.value);
            setProblem(undefined);
            setMarked(-1);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(typed !== initial)}
          onKeyDown={onKeyDown}
          className={searchInputClass}
        />
      </div>
      <div
        hidden={!isListOpen}
        className="absolute inset-x-0 top-full z-20 mt-2 rounded-lg border border-line bg-surface p-1.5 shadow-pop"
        // Keeps the focus in the box, so that the list is still there for the click.
        onMouseDown={(event) => event.preventDefault()}
      >
        <p role="status" className="px-2.5 py-2 text-quiet empty:hidden">
          {problem ??
            (found === 'failed'
              ? 'Search failed. Check the internet.'
              : found?.length === 0 && 'No patient found.')}
        </p>
        <div id={listId} role="listbox" aria-label="Patients found">
          {patients.slice(0, MOST).map((patient, i) => (
            <Link
              key={patient.id}
              href={`/patients/${patient.id}`}
              prefetch={false}
              onClick={() => setIsOpen(false)}
              {...lineProps(i)}
            >
              <Avatar id={patient.id} name={patient.name} />
              <span className="min-w-0 flex-1">
                <span className="block font-medium wrap-anywhere">{patient.name}</span>
                <span className="block text-small text-quiet tabular-nums">
                  {[patient.uhid, patient.phone].filter(Boolean).join(', ')}
                </span>
              </span>
              {patient.owedPaise > 0 && (
                <StatusBadge tone="warn">{`${formatINR(patient.owedPaise)} due`}</StatusBadge>
              )}
            </Link>
          ))}
          {patients.length > MOST && (
            <button type="button" onClick={lines[MOST]} {...lineProps(MOST)}>
              <span className="font-medium text-accent-dark">See all</span>
            </button>
          )}
          {canRegister && Array.isArray(found) && (
            <button type="button" onClick={lines.at(-1)} {...lineProps(lines.length - 1)}>
              <span className="grid size-9 shrink-0 place-items-center text-accent">
                <Icon name="register" />
              </span>
              <span className="min-w-0 font-medium wrap-anywhere text-accent-dark">
                Register “{text}”
              </span>
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
