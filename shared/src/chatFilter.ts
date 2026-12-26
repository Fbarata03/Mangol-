/**
 * Server-side chat filter (pure, shared so it can be unit-tested).
 * - Personal data never goes out: phone numbers, emails and links are replaced by "***".
 * - Insults are masked ("p***"), matched on a normalised copy (accents and simple l33t removed).
 */
export interface FilterResult { text: string; contact: boolean; insult: boolean }

const BAD = new Set([
  'caralho', 'foda', 'fodase', 'foder', 'fodido', 'merda', 'puta', 'cabrao', 'cabroes',
  'fdp', 'filhodaputa', 'viado', 'paneleiro', 'crl', 'pqp', 'vtnc', 'otario', 'corno', 'cona', 'piroca', 'buceta',
  'fuck', 'fucking', 'shit', 'bitch', 'nigger', 'nigga', 'macaco',
]);

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };
const norm = (w: string) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[013457@$]/g, c => LEET[c]).replace(/[^a-z]/g, '').replace(/(.)\1{2,}/g, '$1$1');

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const LINK = /\b(https?:\/\/\S+|www\.\S+|[a-z0-9-]+\.(com|net|org|ao|pt|br|io|me|gg|app|xyz|info|co)(\/\S*)?)\b/gi;
// 9+ digits, optionally separated by spaces, dots or dashes (Angolan mobiles have 9 digits).
const PHONE = /\+?\d(?:[\s.\-]?\d){8,}/g;

export function filterChat(input: string): FilterResult {
  let contact = false, insult = false;
  let text = input.replace(EMAIL, () => { contact = true; return '***'; })
    .replace(LINK, () => { contact = true; return '***'; })
    .replace(PHONE, () => { contact = true; return '***'; });
  text = text.replace(/\S+/g, word => {
    const n = norm(word);
    if (n.length >= 2 && (BAD.has(n) || BAD.has(n.replace(/s$/, '')))) { insult = true; return word[0] + '*'.repeat(Math.max(2, word.length - 1)); }
    return word;
  });
  return { text, contact, insult };
}
