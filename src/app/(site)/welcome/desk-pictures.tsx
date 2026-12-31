'use client';

import Image, { type StaticImageData } from 'next/image';
import { useState } from 'react';
import { SegmentChoice } from '@/components/segments';
import doctorLaptop from './doctor-laptop.webp';
import doctorPhone from './doctor-phone.webp';
import frontDeskLaptop from './front-desk-laptop.webp';
import frontDeskPhone from './front-desk-phone.webp';
import labLaptop from './lab-laptop.webp';
import labPhone from './lab-phone.webp';
import ownerLaptop from './owner-laptop.webp';
import ownerPhone from './owner-phone.webp';
import pharmacyLaptop from './pharmacy-laptop.webp';
import pharmacyPhone from './pharmacy-phone.webp';

type Picture = { src: StaticImageData; alt: string };
type Desk = { name: string; text: string; laptop: Picture; phone: Picture };

const DESKS = [
  {
    name: 'Owner',
    text: 'What came in today, what is still to be paid and how many patients came.',
    laptop: {
      src: ownerLaptop,
      alt: 'The owner’s home screen: money collected today, fees not collected, a chart of the last 14 days and pending payments',
    },
    phone: {
      src: ownerPhone,
      alt: 'The owner’s home screen on a phone, with the same numbers',
    },
  },
  {
    name: 'Front desk',
    text: 'Give a token, collect the fee, then print the bill or send it on WhatsApp.',
    laptop: {
      src: frontDeskLaptop,
      alt: 'The OPD screen: today’s tokens of a doctor, and beside them one visit with the fee to collect',
    },
    phone: {
      src: frontDeskPhone,
      alt: 'The same visit on a phone, with the button to collect the fee',
    },
  },
  {
    name: 'Doctor',
    text: 'The patients admitted under this doctor, and their discharge summaries. Nothing prints before the doctor signs.',
    laptop: {
      src: doctorLaptop,
      alt: 'A discharge summary that waits for the doctor: vitals, diagnosis and the facts of the stay',
    },
    phone: {
      src: doctorPhone,
      alt: 'The doctor’s home screen on a phone: a summary to sign, and one that is signed',
    },
  },
  {
    name: 'Pharmacy',
    text: 'What runs low, what expires soon, and sales by strip or by tablet.',
    laptop: {
      src: pharmacyLaptop,
      alt: 'The pharmacy’s home screen: medicines running low, batches that expire soon and the money collected today',
    },
    phone: {
      src: pharmacyPhone,
      alt: 'The pharmacy’s home screen on a phone, with the same lists',
    },
  },
  {
    name: 'Lab',
    text: 'Which samples are still to be taken, and which reports are still to be finished.',
    laptop: {
      src: labLaptop,
      alt: 'The lab’s home screen: samples to take, reports to finish and the bills that wait for them',
    },
    phone: {
      src: labPhone,
      alt: 'The lab’s home screen on a phone, with the same list',
    },
  },
] satisfies Desk[];

const [OWNER] = DESKS;
const CHOICES = DESKS.map(({ name }) => ({ value: name, label: name }));

const FRAME = 'rounded-dialog bg-surface p-1';
const PICTURE = 'h-auto w-full rounded-card';

/** Buttons with the desks of a clinic, and the real screens of the chosen one. */
export function DeskPictures() {
  const [chosen, setChosen] = useState(OWNER.name);
  return (
    <>
      <div className="mx-auto sm:w-fit">
        <SegmentChoice
          legend="Show the app for"
          choices={CHOICES}
          value={chosen}
          onChange={setChosen}
          isListOnPhone={false}
        />
      </div>
      {/* All lie in one cell, which is as high as the highest, so that nothing jumps. */}
      <div className="mt-6 grid">
        {DESKS.map((desk) => (
          <DeskFigure
            key={desk.name}
            {...desk}
            isChosen={desk.name === chosen}
            isFirst={desk === OWNER}
          />
        ))}
      </div>
    </>
  );
}

function DeskFigure({
  text,
  laptop,
  phone,
  isChosen,
  isFirst,
}: Desk & { isChosen: boolean; isFirst: boolean }) {
  return (
    <figure
      inert={!isChosen}
      className={`col-start-1 row-start-1 min-w-0 transition-opacity duration-200 motion-reduce:transition-none ${isChosen ? '' : 'opacity-0'}`}
    >
      <div className="relative sm:pb-8">
        {/* Lazy, also the first: a phone, which does not show them, then loads none. */}
        <div className={`w-6/7 shadow-dialog max-sm:hidden ${FRAME}`}>
          <Image
            src={laptop.src}
            alt={laptop.alt}
            loading="lazy"
            fetchPriority={isFirst ? 'high' : undefined}
            sizes="(min-width: 1120px) 900px, 82vw"
            className={PICTURE}
          />
        </div>
        <div
          className={`shadow-pop transition-transform duration-200 max-sm:mx-auto max-sm:w-4/5 max-sm:max-w-80 motion-reduce:transition-none sm:absolute sm:right-0 sm:bottom-0 sm:w-1/6 ${FRAME} ${isChosen ? '' : 'translate-y-2'}`}
        >
          <Image
            src={phone.src}
            alt={phone.alt}
            loading={isFirst ? 'eager' : 'lazy'}
            sizes="(min-width: 1120px) 168px, (min-width: 640px) 16vw, 320px"
            className={PICTURE}
          />
        </div>
      </div>
      <figcaption className="mx-auto mt-6 max-w-form text-center text-title text-balance text-text">
        {text}
      </figcaption>
    </figure>
  );
}
