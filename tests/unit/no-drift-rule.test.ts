import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import noDrift from '../../eslint-rules/no-drift.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
});

const invalid = (code: string, messageId: string, found: string) => ({
  name: `${messageId} in ${code}`,
  code,
  errors: [{ messageId, data: { found } }],
});

tester.run('no-drift', noDrift, {
  valid: [
    // A bracket before a colon chooses when a class applies, not what it does.
    '<a className="aria-[current]:text-accent has-[input:checked]:bg-tint" />',
    '<p className="grid-cols-wide-auto max-w-form" />',
    '<p className="[&>section]:mt-2 [&::-webkit-details-marker]:hidden" />',
    '<a href="#content">Skip</a>',
    '<p className="bg-danger-tint text-ink border-line-strong fill-accent-soft" />',
    '<p className="text-small text-title text-paper-body text-right" />',
    // Text on the screen is not a class.
    '<p>Bed -[3] costs #100, text-lg</p>',
    'const row = rows[0]; const key = `/bills/${row.id}`;',
  ],
  invalid: [
    invalid('<p className="mt-2 w-[37px]" />', 'arbitraryValue', '-[37px]'),
    invalid(
      'const grid = `grid md:grid-cols-[1fr_2fr] ${more}`;',
      'arbitraryValue',
      '-[1fr_2fr]'
    ),
    invalid(
      '<p className="print:[--text-small:12px]" />',
      'arbitraryProperty',
      ':[--text-small:12px]'
    ),
    invalid(
      'const look = "[mask-type:alpha]";',
      'arbitraryProperty',
      '[mask-type:alpha]'
    ),
    invalid('<rect fill="#2456e6" />', 'hexColour', '#2456e6'),
    invalid(
      '<p className={`text-neutral-700 ${x}`} />',
      'defaultPalette',
      'text-neutral-7'
    ),
    invalid('<p className="hover:bg-red-50" />', 'defaultPalette', 'bg-red-5'),
    invalid('<p className="md:text-2xl" />', 'defaultTextSize', 'text-2xl'),
    invalid('const size = "text-base";', 'defaultTextSize', 'text-base'),
  ],
});
