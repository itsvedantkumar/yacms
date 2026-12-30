/** The sections of the style guide, in the order of the page and of its menu. */
export const SECTIONS = [
  {
    id: 'colours',
    group: 'Basics',
    title: 'Colours',
    text: 'Blue is for the main button, for links and for what is chosen. Red, amber and green only say how something stands.',
  },
  {
    id: 'type',
    group: 'Basics',
    title: 'Text',
    text: 'One typeface, Inter, in a few sizes. Weight does the work that more sizes would do.',
  },
  {
    id: 'spacing',
    group: 'Basics',
    title: 'Spacing',
    text: 'Every gap is a step of 4 px, and buttons, boxes and rows have one height each, so that things line up.',
  },
  {
    id: 'layout',
    group: 'Basics',
    title: 'Layout',
    text: 'The menu, the header and the page title have the same place and size on every screen.',
  },
  {
    id: 'corners',
    group: 'Basics',
    title: 'Corners and shadows',
    text: 'The larger the part, the rounder its corners. Only what floats above the page has a shadow.',
  },
  {
    id: 'icons',
    group: 'Basics',
    title: 'Icons',
    text: 'An icon helps to find a word again. It never stands alone where a word would fit.',
  },
  {
    id: 'buttons',
    group: 'Parts',
    title: 'Buttons',
    text: 'A button does something. Its words say what will happen: "Collect ₹300", not "OK".',
  },
  {
    id: 'links',
    group: 'Parts',
    title: 'Links',
    text: 'A link inside a text goes somewhere. It is always underlined, so nobody has to guess.',
  },
  {
    id: 'fields',
    group: 'Parts',
    title: 'Boxes to fill in',
    text: 'The label stands above the box and stays there. What is wrong is said right below it.',
  },
  {
    id: 'choices',
    group: 'Parts',
    title: 'Choices',
    text: 'When there are only a few answers, all of them are shown, and one tap is enough.',
  },
  {
    id: 'search',
    group: 'Parts',
    title: 'Search',
    text: 'Two letters or digits are enough. The list appears while typing.',
  },
  {
    id: 'payment',
    group: 'Parts',
    title: 'Taking money',
    text: 'The same parts on every bill: what it costs, a discount, how it is paid and the change to give back.',
  },
  {
    id: 'badges',
    group: 'Parts',
    title: 'Status',
    text: 'A status is always a word. The colour only helps to spot it in a long list.',
  },
  {
    id: 'messages',
    group: 'Parts',
    title: 'Messages',
    text: 'A message says what happened and what to do next, in one or two sentences.',
  },
  {
    id: 'cards',
    group: 'Parts',
    title: 'Cards',
    text: 'A thin border holds together what belongs together. Cards are never put inside each other.',
  },
  {
    id: 'tables',
    group: 'Parts',
    title: 'Tables',
    text: 'Lists of patients, bills and medicines. Amounts are on the right, so that their digits line up.',
  },
  {
    id: 'photos',
    group: 'Parts',
    title: 'Photos',
    text: 'A kept photo is shown small and opens full size. Only the owner can remove one.',
  },
  {
    id: 'tabs',
    group: 'Parts',
    title: 'Tabs',
    text: 'Tabs move between the screens of one part of the app, such as Pharmacy.',
  },
  {
    id: 'numbers',
    group: 'Parts',
    title: 'Numbers and charts',
    text: 'The few numbers that matter today, and how they compare with the days before.',
  },
  {
    id: 'dialogs',
    group: 'Parts',
    title: 'Dialogs',
    text: 'A small window for one short step, or for "Are you sure?". Escape always closes it.',
  },
  {
    id: 'menu',
    group: 'Screens',
    title: 'Menu and header',
    text: 'People see only what their job needs, and always in the same order.',
  },
  {
    id: 'templates',
    group: 'Screens',
    title: 'Kinds of page',
    text: 'Every screen is one of these seven, so a new screen already feels familiar.',
  },
  {
    id: 'paper',
    group: 'Screens',
    title: 'Paper',
    text: 'Black on white, for any printer. The papers of a stay fit on a quarter of an A4 sheet, the discharge summary on a whole one, and all others on A5 and A4.',
  },
] as const;

export type Section = (typeof SECTIONS)[number];
