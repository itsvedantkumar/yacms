import type { MedicineUnit } from '@/domain/stock';
import type { SummaryContent } from '@/domain/summary';

/*
 * Who and what the demo clinic has. All of it is made up: the surnames say so, and the
 * phone numbers count up from 90000 00001. Prices are in rupees.
 */

export type DemoDoctor = {
  name: string;
  speciality: string;
  qualification: string;
  newFee: number;
  followUpFee: number;
  sees: 'anyone' | 'women' | 'children';
  /** 0 is Sunday. Every weekday has at least two doctors. */
  weekdays: number[];
  startTime: string;
  endTime: string;
  maxPatients: number;
};

export const DOCTORS: DemoDoctor[] = [
  {
    name: 'Dr Demo One',
    speciality: 'General Medicine',
    qualification: 'MBBS, MD (Medicine)',
    newFee: 300,
    followUpFee: 0,
    sees: 'anyone',
    weekdays: [1, 2, 3, 4, 5, 6],
    startTime: '10:00',
    endTime: '13:00',
    maxPatients: 20,
  },
  {
    name: 'Dr Demo Two',
    speciality: 'Paediatrics',
    qualification: 'MBBS, DCH',
    newFee: 400,
    followUpFee: 200,
    sees: 'children',
    weekdays: [1, 3, 5],
    startTime: '17:00',
    endTime: '19:00',
    maxPatients: 15,
  },
  {
    name: 'Dr Demo Three',
    speciality: 'Gynaecology',
    qualification: 'MBBS, MS (Obstetrics and Gynaecology)',
    newFee: 500,
    followUpFee: 250,
    sees: 'women',
    weekdays: [2, 4, 6],
    startTime: '11:00',
    endTime: '13:30',
    maxPatients: 12,
  },
  {
    name: 'Dr Demo Four',
    speciality: 'Orthopaedics',
    qualification: 'MBBS, MS (Orthopaedics)',
    newFee: 600,
    followUpFee: 300,
    sees: 'anyone',
    weekdays: [0, 1, 4],
    startTime: '18:00',
    endTime: '20:00',
    maxPatients: 15,
  },
  {
    name: 'Dr Demo Five',
    speciality: 'ENT',
    qualification: 'MBBS, MS (ENT)',
    newFee: 500,
    followUpFee: 200,
    sees: 'anyone',
    weekdays: [3, 6],
    startTime: '17:00',
    endTime: '19:00',
    maxPatients: 12,
  },
  {
    name: 'Dr Demo Six',
    speciality: 'Dermatology',
    qualification: 'MBBS, DDVL',
    newFee: 500,
    followUpFee: 250,
    sees: 'anyone',
    weekdays: [2, 5],
    startTime: '18:00',
    endTime: '20:00',
    maxPatients: 15,
  },
  {
    name: 'Dr Demo Seven',
    speciality: 'Cardiology',
    qualification: 'MBBS, MD, DM (Cardiology)',
    newFee: 800,
    followUpFee: 400,
    sees: 'anyone',
    weekdays: [0, 3],
    startTime: '11:00',
    endTime: '13:00',
    maxPatients: 10,
  },
];

export const PRICES = {
  opd: {
    Dressing: 200,
    'ECG, 12 lead': 350,
    'Injection charge': 100,
    'Ear wax removal': 400,
    Nebulisation: 150,
    'Plaster removal': 300,
    'Stitches, small wound': 800,
    'Blood sugar, finger prick': 60,
  },
  ipd: {
    'Room, one day': 1500,
    'Nursing, one day': 500,
    'Doctor visit': 700,
    'IV fluids': 250,
    'Oxygen, one hour': 100,
    'Minor procedure room': 3000,
    'Ambulance, within the city': 1200,
  },
  lab: {
    'Complete blood count': 350,
    'Blood sugar, fasting': 80,
    'Blood sugar, after food': 80,
    HbA1c: 450,
    'Lipid profile': 600,
    'Liver function test': 650,
    'Kidney function test': 600,
    'Thyroid profile': 550,
    'Vitamin D': 1200,
    'Vitamin B12': 900,
    'Urine routine': 150,
    'Urine culture': 600,
    'Stool routine': 150,
    'Dengue NS1 antigen': 700,
    'Malaria smear': 200,
    'Typhoid (Widal)': 250,
    'Blood group': 120,
    'Pregnancy test': 150,
    'C-reactive protein': 400,
    ESR: 120,
  },
} as const;

export type DemoMedicine = {
  name: string;
  packSize: number;
  mrp: number;
  /** Received at the start; none leaves it out of stock. */
  packs: number;
  /** `tablet` when left out. */
  unit?: MedicineUnit;
  reorderLevel?: number;
  scheduleH1?: boolean;
  /** What is left of the batch before, which is sold first. */
  older?: { packs: number; mrp: number; expiresInMonths: number };
};

export const MEDICINES: DemoMedicine[] = [
  { name: 'Paracetamol 500', packSize: 15, mrp: 20, packs: 60, reorderLevel: 150 },
  {
    name: 'Paracetamol 650',
    packSize: 15,
    mrp: 30,
    packs: 40,
    reorderLevel: 100,
    older: { packs: 12, mrp: 28, expiresInMonths: 7 },
  },
  { name: 'Ibuprofen 400', packSize: 15, mrp: 28, packs: 30, reorderLevel: 60 },
  { name: 'Diclofenac 50', packSize: 10, mrp: 32, packs: 30, reorderLevel: 50 },
  { name: 'Cetirizine 10', packSize: 10, mrp: 18, packs: 40, reorderLevel: 60 },
  { name: 'Levocetirizine 5', packSize: 10, mrp: 45, packs: 25, reorderLevel: 50 },
  { name: 'Montelukast 10', packSize: 10, mrp: 150, packs: 15, reorderLevel: 30 },
  { name: 'Amoxicillin 500', packSize: 10, mrp: 75, packs: 30, reorderLevel: 60 },
  { name: 'Azithromycin 500', packSize: 3, mrp: 72, packs: 40, reorderLevel: 30 },
  {
    name: 'Cefixime 200',
    packSize: 10,
    mrp: 108,
    packs: 25,
    reorderLevel: 40,
    scheduleH1: true,
  },
  {
    name: 'Levofloxacin 500',
    packSize: 10,
    mrp: 95,
    packs: 20,
    reorderLevel: 30,
    scheduleH1: true,
  },
  {
    name: 'Alprazolam 0.25',
    packSize: 10,
    mrp: 22,
    packs: 10,
    reorderLevel: 20,
    scheduleH1: true,
  },
  {
    name: 'Pantoprazole 40',
    packSize: 15,
    mrp: 140,
    packs: 40,
    reorderLevel: 90,
    older: { packs: 15, mrp: 132, expiresInMonths: 5 },
  },
  { name: 'Domperidone 10', packSize: 10, mrp: 35, packs: 20, reorderLevel: 40 },
  { name: 'Ondansetron 4', packSize: 10, mrp: 48, packs: 20, reorderLevel: 40 },
  { name: 'Metformin 500', packSize: 20, mrp: 38, packs: 40, reorderLevel: 120 },
  { name: 'Glimepiride 1', packSize: 15, mrp: 75, packs: 20, reorderLevel: 60 },
  { name: 'Amlodipine 5', packSize: 15, mrp: 42, packs: 30, reorderLevel: 90 },
  {
    name: 'Telmisartan 40',
    packSize: 15,
    mrp: 110,
    packs: 30,
    reorderLevel: 90,
    older: { packs: 16, mrp: 105, expiresInMonths: 8 },
  },
  { name: 'Atorvastatin 10', packSize: 15, mrp: 105, packs: 25, reorderLevel: 60 },
  {
    name: 'Vitamin D3 60,000 IU',
    packSize: 4,
    mrp: 130,
    packs: 6,
    unit: 'capsule',
    reorderLevel: 30,
  },
  {
    name: 'ORS powder, orange',
    packSize: 1,
    mrp: 22,
    packs: 24,
    unit: 'sachet',
    reorderLevel: 40,
  },
  {
    name: 'Cough syrup 100 ml',
    packSize: 1,
    mrp: 95,
    packs: 24,
    unit: 'bottle',
    reorderLevel: 10,
    older: { packs: 20, mrp: 90, expiresInMonths: 1 },
  },
  {
    name: 'Antiseptic cream 20 g',
    packSize: 1,
    mrp: 68,
    packs: 20,
    unit: 'tube',
    reorderLevel: 8,
  },
  {
    name: 'Salbutamol inhaler',
    packSize: 1,
    mrp: 155,
    packs: 0,
    unit: 'piece',
    reorderLevel: 5,
  },
];

/**
 * The delivery whose bill is on `photos/supplier-bill.webp`, where `make-photos.ts` printed
 * these batches. Packs and prices are those of `MEDICINES`.
 */
export const PHOTOGRAPHED_DELIVERY: {
  supplier: string;
  mfgDate: string;
  batches: Record<string, { batchNo: string; expiry: string }>;
} = {
  supplier: 'Example Distributors',
  mfgDate: '2026-01-01',
  batches: {
    'Ibuprofen 400': { batchNo: 'IBX2607', expiry: '2030-06-30' },
    'Cetirizine 10': { batchNo: 'CTZ1184', expiry: '2030-09-30' },
    'Pantoprazole 40': { batchNo: 'PNT0935', expiry: '2030-12-31' },
  },
};

type Prescription = [medicine: string, qty: number][];
/** Sold together, with the number of units. */
export const PRESCRIPTIONS: Record<'adult' | 'child', Prescription[]> = {
  adult: [
    [
      ['Paracetamol 650', 10],
      ['Cetirizine 10', 5],
    ],
    [
      ['Cefixime 200', 10],
      ['Pantoprazole 40', 15],
    ],
    [
      ['Metformin 500', 40],
      ['Amlodipine 5', 30],
    ],
    [
      ['Cough syrup 100 ml', 1],
      ['Paracetamol 500', 15],
    ],
    [
      ['Diclofenac 50', 10],
      ['Pantoprazole 40', 10],
    ],
    [
      ['Azithromycin 500', 3],
      ['Levocetirizine 5', 10],
    ],
    [
      ['Telmisartan 40', 30],
      ['Atorvastatin 10', 15],
    ],
  ],
  child: [[['ORS powder, orange', 4]], [['Cough syrup 100 ml', 1]]],
};

export const LAB_ORDERS: Record<'adult' | 'child', (keyof typeof PRICES.lab)[][]> = {
  adult: [
    ['Complete blood count', 'ESR'],
    ['Blood sugar, fasting', 'HbA1c'],
    ['Thyroid profile'],
    ['Lipid profile', 'Liver function test', 'Kidney function test'],
    ['Dengue NS1 antigen', 'Complete blood count'],
    ['Urine routine'],
  ],
  child: [['Complete blood count'], ['Urine routine']],
};

export type DemoPerson = {
  name: string;
  sex: 'male' | 'female';
  years: number;
  months?: number;
};

export const PEOPLE: DemoPerson[] = [
  { name: 'Asha Example', sex: 'female', years: 34 },
  { name: 'Ravi Sample', sex: 'male', years: 41 },
  { name: 'Aarav Placeholder', sex: 'male', years: 6 },
  { name: 'Sunita Specimen', sex: 'female', years: 46 },
  { name: 'Mohan Testcase', sex: 'male', years: 55 },
  { name: 'Diya Sample', sex: 'female', years: 4 },
  { name: 'Farida Example', sex: 'female', years: 38 },
  { name: 'Imran Placeholder', sex: 'male', years: 36 },
  { name: 'Kabir Example', sex: 'male', years: 9 },
  { name: 'Meena Testcase', sex: 'female', years: 29 },
  { name: 'George Specimen', sex: 'male', years: 60 },
  { name: 'Anaya Testcase', sex: 'female', years: 0, months: 8 },
  { name: 'Kavita Sample', sex: 'female', years: 52 },
  { name: 'Vijay Example', sex: 'male', years: 48 },
  { name: 'Rohan Specimen', sex: 'male', years: 11 },
  { name: 'Priya Placeholder', sex: 'female', years: 31 },
  { name: 'Arjun Testcase', sex: 'male', years: 22 },
  { name: 'Sara Example', sex: 'female', years: 7 },
  { name: 'Nirmala Sample', sex: 'female', years: 58 },
  { name: 'Harish Placeholder', sex: 'male', years: 39 },
  { name: 'Joy Specimen', sex: 'female', years: 44 },
  { name: 'Dinesh Example', sex: 'male', years: 50 },
  { name: 'Zarina Testcase', sex: 'female', years: 27 },
  { name: 'Kiran Sample', sex: 'male', years: 33 },
  { name: 'Anita Placeholder', sex: 'female', years: 25 },
  { name: 'Joseph Testcase', sex: 'male', years: 68 },
  { name: 'Rukmini Example', sex: 'female', years: 71 },
  { name: 'Baby Sample', sex: 'male', years: 1, months: 3 },
  { name: 'Leela Specimen', sex: 'female', years: 67 },
  { name: 'Balwant Example', sex: 'male', years: 74 },
  { name: 'Gopal Sample', sex: 'male', years: 63 },
];

export type DemoStay = {
  person: string;
  doctor: string;
  room: string;
  attendant: string;
  /** The days count back from today. */
  admitted: number;
  discharged: number | null;
  /** In rupees. */
  deposit: number;
  /**
   * The front desk writes it on the day of discharge, and the doctor signs it then. For a
   * patient who is still here it is written today and waits for the signature.
   */
  summary?: Omit<SummaryContent, 'dischargeDate'>;
};

export const STAYS: DemoStay[] = [
  {
    person: 'Balwant Example',
    doctor: 'Dr Demo One',
    room: 'Room 2',
    attendant: 'Harpreet Example',
    admitted: 6,
    discharged: 3,
    deposit: 5000,
    summary: {
      dischargeType: 'routine',
      vitals: {
        temperature: '98.4 °F',
        pulse: '76',
        bp: '128/80',
        respiratoryRate: '16',
        spo2: '98',
      },
      diagnosis: 'Upset stomach with mild loss of fluids (made-up example)',
      treatment:
        'ORS by mouth, light food and rest.\nWatched for three days. Eating and drinking well since the second day.',
      medicines: [
        {
          name: 'ORS powder, orange',
          dose: '1 sachet in 1 litre',
          when: 'In small sips through the day',
          days: '2 days',
        },
        {
          name: 'Paracetamol 500',
          dose: '1 tablet',
          when: 'Only for fever, at most 3 a day',
          days: '3 days',
        },
      ],
      followUp:
        'Come back after 7 days.\nCome at once if the vomiting starts again or you cannot drink.',
    },
  },
  {
    person: 'Gopal Sample',
    doctor: 'Dr Demo One',
    room: 'Room 3',
    attendant: 'Sudha Sample',
    admitted: 3,
    discharged: null,
    deposit: 8000,
    summary: {
      dischargeType: 'routine',
      vitals: {
        temperature: '98.6 °F',
        pulse: '80',
        bp: '130/84',
        respiratoryRate: '16',
        spo2: '97',
      },
      diagnosis: 'Fever with a sore throat, now settled (made-up example)',
      treatment:
        'Rest, plenty to drink and paracetamol for the fever.\nNo fever since yesterday morning. Sleeping and eating well.',
      medicines: [
        {
          name: 'Paracetamol 650',
          dose: '1 tablet',
          when: 'Only for fever, at most 3 a day',
          days: '3 days',
        },
        {
          name: 'Cetirizine 10',
          dose: '1 tablet',
          when: 'At night',
          days: '5 days',
        },
      ],
      followUp:
        'Come back after 5 days.\nCome earlier if the fever returns or swallowing hurts more.',
    },
  },
  {
    person: 'Leela Specimen',
    doctor: 'Dr Demo Four',
    room: 'Room 5, bed 1',
    attendant: 'Mahesh Specimen',
    admitted: 2,
    discharged: null,
    deposit: 6000,
  },
];
