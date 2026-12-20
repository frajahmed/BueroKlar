const ALLOWED_VAT_RATES = [0, 7, 19];

const TOTAL_KEYWORDS = /(summe|gesamt|total|zu zahlen|zahlbetrag|endbetrag|rechnungsbetrag|brutto|betrag)/i;
const NON_TOTAL_LINE = /(netto|mwst|m\.w\.st|ust|steuer|rückgeld|rueckgeld|gegeben|bar\b)/i;
const TAX_LINE = /(mwst|m\.w\.st|ust|umsatzsteuer|steuer)/i;
const NON_VENDOR_LINE = /(kassenbon|rechnung|beleg|datum|tel|fax|www\.|@|str\.|straße|strasse|uhrzeit|kasse\b)/i;
const LEGAL_FORM = /\b(gmbh|ag|kg|ohg|ug|e\.?\s?k\.?|gbr|mbh)\b/i;

const CATEGORY_KEYWORDS = [
  ['Bewirtung', /(restaurant|café|cafe|bäckerei|baeckerei|speisen|getränke|getraenke|bistro|imbiss|pizzeria)/i],
  ['Reise', /(bahn|tankstelle|shell|aral|esso|taxi|hotel|flug|parkhaus|diesel|super e10)/i],
  ['Software', /(software|lizenz|subscription|abonnement|hosting|cloud|domain)/i],
  ['Marketing', /(werbung|druckerei|flyer|marketing|anzeige)/i],
  ['Bürobedarf', /(büro|buero|papier|schreibwaren|toner|staples|druckerpatrone)/i],
];

const AMOUNT_PATTERN = /(?<![\d.,])(\d{1,6}(?:\.\d{3})*)[,.](\d{2})(?![\d.,])/g;
const DATE_PATTERN = /(?<!\d)(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?!\d)/;
const ISO_DATE_PATTERN = /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/;
const PERCENT_PATTERN = /(\d{1,2})(?:[,.]\d+)?\s*%/g;

function toNumber(integerPart, cents) {
  return parseFloat(`${integerPart.replace(/\./g, '')}.${cents}`);
}

function amountsInLine(line) {
  return [...line.matchAll(AMOUNT_PATTERN)].map(m => toNumber(m[1], m[2]));
}

function isPlausibleDate(year, month, day, today) {
  const date = new Date(Date.UTC(year, month - 1, day));
  const sameDay = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return sameDay && year >= 2000 && date <= today;
}

function formatIso(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function findDate(text, today) {
  const iso = text.match(ISO_DATE_PATTERN);
  if (iso && isPlausibleDate(+iso[1], +iso[2], +iso[3], today)) return iso[0];

  for (const m of text.matchAll(new RegExp(DATE_PATTERN, 'g'))) {
    const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (isPlausibleDate(year, +m[2], +m[1], today)) return formatIso(year, +m[2], +m[1]);
  }
  return null;
}

function findTotal(lines) {
  const keywordAmounts = lines
    .filter(line => TOTAL_KEYWORDS.test(line) && !NON_TOTAL_LINE.test(line))
    .flatMap(amountsInLine);
  if (keywordAmounts.length) return { amount: Math.max(...keywordAmounts), explicit: true };

  const allAmounts = lines.filter(line => !NON_TOTAL_LINE.test(line)).flatMap(amountsInLine);
  return allAmounts.length ? { amount: Math.max(...allAmounts), explicit: false } : { amount: null, explicit: false };
}

function findVatRate(lines) {
  const ratesWithBase = [];
  for (const line of lines.filter(l => TAX_LINE.test(l))) {
    const amounts = amountsInLine(line);
    for (const m of line.matchAll(PERCENT_PATTERN)) {
      const rate = +m[1];
      if (ALLOWED_VAT_RATES.includes(rate)) ratesWithBase.push({ rate, base: Math.max(0, ...amounts) });
    }
  }
  if (!ratesWithBase.length) return { vatRate: 19, explicit: false };

  const dominant = ratesWithBase.reduce((a, b) => (b.base > a.base ? b : a));
  return { vatRate: dominant.rate, explicit: true };
}

function findVendor(lines) {
  const candidates = lines
    .slice(0, 8)
    .map(l => l.replace(/[^\p{L}\p{N}&.,'\- ]/gu, '').trim())
    .filter(l => (l.match(/\p{L}/gu) || []).length >= 3 && !NON_VENDOR_LINE.test(l));
  const withLegalForm = candidates.find(l => LEGAL_FORM.test(l));
  return withLegalForm || candidates[0] || null;
}

function findCategory(text) {
  return CATEGORY_KEYWORDS.find(([, pattern]) => pattern.test(text))?.[0] ?? 'Sonstiges';
}

function rateConfidence(foundCount) {
  if (foundCount >= 4) return 'high';
  if (foundCount === 3) return 'medium';
  return 'low';
}

const MAX_INPUT_CHARS = 50_000;
const MAX_LINES = 500;

export function parseReceiptText(rawText, today = new Date()) {
  // Ein Beleg ist nie so lang. Die Grenze schützt vor überlangem OCR-Text aus einem manipulierten Bild.
  const capped = String(rawText ?? '').slice(0, MAX_INPUT_CHARS);
  const lines = capped.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, MAX_LINES);
  const text = lines.join('\n');

  const total = findTotal(lines);
  const vat = findVatRate(lines);
  const date = findDate(text, today);
  const vendor = findVendor(lines);

  const foundCount = [total.explicit, vat.explicit, date, vendor].filter(Boolean).length;

  return {
    vendor,
    category: findCategory(text),
    amount: total.amount,
    vatRate: vat.vatRate,
    date,
    note: null,
    confidence: rateConfidence(foundCount),
  };
}
