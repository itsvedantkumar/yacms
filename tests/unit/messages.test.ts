import { expect, test } from 'vitest';
import {
  DEFAULT_REVIEW,
  DEFAULT_WELCOME,
  fillMessage,
  welcomeText,
  whatsAppUrl,
} from '@/domain/messages';

const VALUES = {
  clinic: 'Example Clinic',
  name: 'Asha Rao',
  patient_id: 'ABC-000031',
  phone: '020 5550 0100',
  link: 'https://example.com/review',
};

test('the built-in texts, filled in', () => {
  expect(fillMessage(DEFAULT_WELCOME, VALUES)).toBe(
    'Welcome to Example Clinic, Asha Rao. Your patient ID is ABC-000031. Please give it at every visit. Phone: 020 5550 0100'
  );
  expect(fillMessage(DEFAULT_REVIEW, VALUES)).toBe(
    'Thank you for visiting Example Clinic, Asha Rao. If you were happy with your visit, a short Google review helps us: https://example.com/review'
  );
});

test('a clinic without a phone number does not promise one', () => {
  const text = welcomeText({ welcomeMessage: null, phone: '' });
  expect(fillMessage(text, VALUES)).toBe(
    'Welcome to Example Clinic, Asha Rao. Your patient ID is ABC-000031. Please give it at every visit.'
  );
  expect(welcomeText({ welcomeMessage: null, phone: '020' })).toBe(DEFAULT_WELCOME);
  expect(welcomeText({ welcomeMessage: 'Hello {name}', phone: '' })).toBe('Hello {name}');
});

test.each(['{clinic}', '$& $1 $$', "O'Neil & <Sons>", 'आशा', '%20 + #'])(
  'the name %s is filled in as it is written',
  (name) => {
    const text = fillMessage('Hello {name}, {name} of {clinic}', { ...VALUES, name });
    expect(text).toBe(`Hello ${name}, ${name} of Example Clinic`);
    const url = new URL(whatsAppUrl('9811111111', text));
    expect(url.searchParams.get('text')).toBe(text);
  }
);

test('a word without a value stays as it is typed', () => {
  expect(fillMessage('{nmae} {toString} { name } {}', VALUES)).toBe(
    '{nmae} {toString} { name } {}'
  );
});

test('the text cannot change where the link goes', () => {
  const text = 'a&phone=1#b\nnew line ₹';
  const url = whatsAppUrl('9811111111', text);
  expect(url).toMatch(/^https:\/\/wa\.me\/919811111111\?text=[^&#\s]+$/);
  expect(new URL(url).searchParams.get('text')).toBe(text);
  expect(whatsAppUrl(null, 'Hi there')).toBe('https://wa.me/?text=Hi%20there');
});
