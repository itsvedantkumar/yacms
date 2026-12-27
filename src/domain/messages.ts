/** Used until the owner writes other texts in Settings. The words in `{}` are filled in. */
const WELCOME_WITHOUT_PHONE =
  'Welcome to {clinic}, {name}. Your patient ID is {patient_id}. Please give it at every visit.';
export const DEFAULT_WELCOME = `${WELCOME_WITHOUT_PHONE} Phone: {phone}`;
export const DEFAULT_REVIEW =
  'Thank you for visiting {clinic}, {name}. If you were happy with your visit, a short Google review helps us: {link}';

/** The owner's own text, else the built-in one, which names only a phone number there is. */
export function welcomeText(clinic: { welcomeMessage: string | null; phone: string }) {
  const builtIn = clinic.phone ? DEFAULT_WELCOME : WELCOME_WITHOUT_PHONE;
  return clinic.welcomeMessage ?? builtIn;
}

/** Fills in every `{word}` that has a value and leaves the others as they are. */
export function fillMessage(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (typed, word: string) =>
    Object.hasOwn(values, word) ? values[word]! : typed
  );
}

/** Opens WhatsApp with the text typed in. Without a phone, WhatsApp asks for the person. */
export function whatsAppUrl(phone: string | null, text: string): string {
  const to = phone ? `91${phone}` : '';
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}
