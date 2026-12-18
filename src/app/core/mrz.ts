// Copied from MediPro (backend/src/scanner/mrz.ts). Fix parsing bugs in both places.
// ICAO 9303 machine-readable zone parsing.
//
// Pure TypeScript with no Node or DOM dependency: the phone scanner page
// imports this file to read cards, and the server imports it again to
// re-validate every scan it receives, so a client can never push an
// unchecked identity into the patient register.

export type MrzFormat = 'TD1' | 'TD2' | 'TD3';

export const LAYOUT: Record<MrzFormat, { lines: number; len: number }> = {
  TD1: { lines: 3, len: 30 }, // ID cards (Algerian biometric CNI)
  TD2: { lines: 2, len: 36 }, // some ID cards and visas
  TD3: { lines: 2, len: 44 }, // passports
};

export interface MrzChecks {
  documentNumber: boolean;
  birthDate: boolean;
  expiryDate: boolean;
  composite: boolean;
  personalNumber?: boolean;
}

export interface MrzResult {
  format: MrzFormat;
  lines: string[];
  documentCode: string;
  issuingCountry: string;
  documentNumber: string;
  birthDate: string | null; // YYYY-MM-DD
  expiryDate: string | null; // YYYY-MM-DD
  sex: 'M' | 'F' | null;
  nationality: string;
  surname: string;
  givenNames: string;
  optionalData: string;
  checks: MrzChecks;
  valid: boolean;
}

// ---------------------------------------------------------------------------
// Check digits: 0-9 = 0-9, A-Z = 10-35, '<' = 0, weights 7 3 1, modulo 10.
// ---------------------------------------------------------------------------

const charValue = (c: string): number => {
  if (c === '<') return 0;
  if (c >= '0' && c <= '9') return c.charCodeAt(0) - 48;
  if (c >= 'A' && c <= 'Z') return c.charCodeAt(0) - 55;
  return NaN;
};

export function checkDigit(field: string): number {
  const weights = [7, 3, 1];
  let sum = 0;
  for (let i = 0; i < field.length; i++) {
    const v = charValue(field[i]);
    if (Number.isNaN(v)) return -1;
    sum += v * weights[i % 3];
  }
  return sum % 10;
}

const checks = (field: string, digit: string): boolean => {
  const expected = checkDigit(field);
  if (expected < 0) return false;
  // An all-filler optional field may carry '<' instead of 0.
  if (digit === '<') return expected === 0 && /^<*$/.test(field);
  return digit === String(expected);
};

// ---------------------------------------------------------------------------
// Field-type correction: a character is corrected only to what its field can
// hold (a date holds digits, a name holds letters). Never trial-and-error
// until a checksum passes, which would manufacture valid-looking misreads.
// ---------------------------------------------------------------------------

const TO_DIGIT: Record<string, string> = {
  O: '0',
  Q: '0',
  D: '0',
  U: '0',
  I: '1',
  L: '1',
  Z: '2',
  S: '5',
  G: '6',
  B: '8',
};
const TO_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '6': 'G', '8': 'B' };

const asDigits = (s: string) => s.replace(/[A-Z]/g, (c) => TO_DIGIT[c] ?? c);
const asLetters = (s: string) => s.replace(/[0-9]/g, (c) => TO_LETTER[c] ?? c);

/** Uppercases, strips spaces and maps look-alike filler glyphs to '<'. */
export function cleanLine(raw: string): string {
  let s = raw
    .toUpperCase()
    .replace(/[«]/g, '<<')
    .replace(/[‹([{]/g, '<')
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9<]/g, '');
  // A lone K/C/L/X/E sitting inside a filler run ("<<K<<") is a misread '<'.
  for (let i = 0; i < 2; i++) s = s.replace(/<<[KCLXE](?=<<)/g, '<<<');
  // Letters after a run of 3+ fillers at the end of a line are card edge or
  // background read as text ("…<<<<BFV"): an MRZ line never ends that way.
  // Digits are kept, since a line can end with check digits ("…<<<2").
  s = s.replace(/(<{3,}\d{0,2})[A-Z]{1,4}$/, '$1');
  s = repairFillerRuns(s);
  return repairFillerTail(s);
}

/**
 * Filler runs on real cards often come back mostly as look-alikes
 * ("<<LLLLLLLLKL", "<L<LLLLLLLL"), too few real '<' for the tail rule below.
 * A run that starts with '<', holds at least two, is made only of '<' and
 * K/L/C/X, and ends the line or meets a check digit, is all fillers: names
 * never end a field that way ("<<KLAUS" continues with other letters), and a
 * run before the final digit (TD1 line 2's optional data) is fillers too.
 */
export function repairFillerRuns(line: string): string {
  return line.replace(/<[<KLCX]{4,}(?=\d*$)/g, (run) =>
    (run.match(/</g)?.length ?? 0) >= 2 ? '<'.repeat(run.length) : run,
  );
}

/**
 * The trailing filler run is where OCR struggles most: '<' comes back as K,
 * L or C, or splits in two ("<<<<<<KLK", "<C<C<<C<<<LL"). A tail made only
 * of '<' and those look-alikes, with at least half real '<', is all fillers.
 */
export function repairFillerTail(line: string): string {
  const m = line.match(/<[<KLCX]*$/);
  if (!m) return line;
  // Start the tail at the first '<<': a single '<' may still separate names.
  let tail = m[0];
  let start = m.index!;
  const dbl = tail.indexOf('<<');
  if (dbl > 0) {
    start += dbl;
    tail = tail.slice(dbl);
  }
  const real = tail.split('<').length - 1;
  if (real < 3 || real < tail.length / 2) return line;
  return line.slice(0, start) + '<'.repeat(tail.length);
}

// ---------------------------------------------------------------------------
// Grid placement. Every MRZ character sits on a fixed column, so symbols are
// placed by their position, not their order: a '<' split into two symbols
// lands twice in one column (the more confident wins), and fillers Tesseract
// skipped leave gaps that are filled back with '<'.
// ---------------------------------------------------------------------------

export interface OcrSymbol {
  text: string;
  x0: number;
  x1: number;
  conf: number;
}

function fitPitch(centers: number[], pitch: number): { origin: number; pitch: number } {
  let origin = centers[0];
  for (let iter = 0; iter < 3; iter++) {
    const cols = centers.map((c) => Math.round((c - origin) / pitch));
    // Least-squares line through (column, center).
    const n = cols.length;
    const mx = cols.reduce((a, b) => a + b, 0) / n;
    const my = centers.reduce((a, b) => a + b, 0) / n;
    let sxy = 0,
      sxx = 0;
    for (let i = 0; i < n; i++) {
      sxy += (cols[i] - mx) * (centers[i] - my);
      sxx += (cols[i] - mx) ** 2;
    }
    if (sxx === 0) break;
    pitch = sxy / sxx;
    origin = my - pitch * mx;
  }
  return { origin, pitch };
}

/** Places one OCR line's symbols on a grid of `len` columns. */
export function placeOnGrid(symbols: OcrSymbol[], len: number): string | null {
  let syms = symbols
    .filter((s) => s.text.length === 1 && /[A-Z0-9<]/.test(s.text))
    .sort((a, b) => a.x0 + a.x1 - (b.x0 + b.x1));
  if (syms.length < len * 0.4) return null;

  const centers = () => syms.map((s) => (s.x0 + s.x1) / 2);
  let c = centers();
  const gaps = c
    .slice(1)
    .map((v, i) => v - c[i])
    .sort((a, b) => a - b);
  const typical = gaps[gaps.length >> 1];
  // Junk read off the card edge sits apart from the first real character.
  while (syms.length > 2 && c[1] - c[0] > typical * 2.2) {
    syms = syms.slice(1);
    c = centers();
  }
  while (syms.length > 2 && c[c.length - 1] - c[c.length - 2] > typical * 2.2 && syms[syms.length - 1].text !== '<') {
    syms = syms.slice(0, -1);
    c = centers();
  }

  // Normal gaps only (an inserted symbol makes two half-gaps).
  const normal = c
    .slice(1)
    .map((v, i) => v - c[i])
    .filter((g) => g > typical * 0.7 && g < typical * 1.4);
  const pitch0 = normal.length ? normal.reduce((a, b) => a + b, 0) / normal.length : typical;
  const { origin, pitch } = fitPitch(c, pitch0);

  const cells: { ch: string; conf: number }[] = Array(len);
  syms.forEach((s, i) => {
    const col = Math.round((c[i] - origin) / pitch);
    if (col < 0 || col >= len) return;
    if (!cells[col] || s.conf > cells[col].conf) cells[col] = { ch: s.text, conf: s.conf };
  });

  let out = '';
  for (let i = 0; i < len; i++) {
    if (cells[i]) {
      out += cells[i].ch;
      continue;
    }
    // A gap inside fillers, or after the last filler, is a filler.
    let l = i - 1;
    while (l >= 0 && !cells[l]) l--;
    let r = i + 1;
    while (r < len && !cells[r]) r++;
    const left = l >= 0 ? cells[l].ch : '';
    const right = r < len ? cells[r].ch : '<';
    out += left === '<' && right === '<' ? '<' : '?';
  }
  return repairFillerTail(out);
}

/**
 * Turns the OCR lines of one crop into candidates for each format, placing
 * symbols on that format's grid. Only windows of consecutive long lines are
 * considered; check digits decide later which candidate is real.
 */
export function gridCandidates(ocrLines: OcrSymbol[][]): { format: MrzFormat; lines: string[] }[] {
  const long = ocrLines.filter((l) => l.length >= 12);
  const out: { format: MrzFormat; lines: string[]; score: number }[] = [];
  for (const format of ['TD1', 'TD3', 'TD2'] as MrzFormat[]) {
    const { lines: n, len } = LAYOUT[format];
    for (let i = 0; i + n <= long.length; i++) {
      const placed = long.slice(i, i + n).map((l) => placeOnGrid(l, len));
      if (placed.some((p) => p === null)) continue;
      const lines = placed as string[];
      const unknown = lines.join('').split('?').length - 1;
      const fillers = lines.join('').split('<').length - 1;
      if (fillers < 3 || unknown > len / 3) continue;
      let passed = 0;
      try {
        const r = parseLines(
          format,
          lines.map((l) => l.replace(/\?/g, '<')),
        );
        passed = Object.values(r.checks).filter(Boolean).length;
      } catch {
        /* wrong shape */
      }
      out.push({ format, lines, score: passed * 10 + fillers / 10 - unknown });
    }
  }
  return out.sort((a, b) => b.score - a.score).map(({ format, lines }) => ({ format, lines }));
}

/**
 * Brings a line to its exact length. Fillers are the usual casualties of
 * OCR (one '<' too many or too few in a long run), so the correction is made
 * inside the longest run of fillers: that keeps every field after it, such
 * as TD1's final composite digit, in its true column.
 */
export function fitLength(line: string, len: number): string {
  if (line.length === len) return line;
  const runs = [...line.matchAll(/<{2,}/g)];
  if (runs.length) {
    const longest = runs.reduce((a, b) => (b[0].length > a[0].length ? b : a));
    const start = longest.index!;
    const runLen = longest[0].length;
    const delta = len - line.length;
    if (delta > 0 || runLen + delta >= 1) {
      const fixed = '<'.repeat(runLen + delta);
      return line.slice(0, start) + fixed + line.slice(start + runLen);
    }
  }
  if (line.length > len) return line.slice(0, len);
  return line + '?'.repeat(len - line.length);
}

// ---------------------------------------------------------------------------
// Dates and names
// ---------------------------------------------------------------------------

function toDate(yymmdd: string, kind: 'birth' | 'expiry', now = new Date()): string | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const currentYY = now.getFullYear() % 100;
  // Birth: the latest century that is not in the future. Expiry: always 20YY.
  const century = kind === 'expiry' ? 2000 : yy > currentYY ? 1900 : 2000;
  const year = century + yy;
  const d = new Date(Date.UTC(year, mm - 1, dd));
  if (d.getUTCMonth() !== mm - 1) return null; // 31 February and the like
  return `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/** "ERIKSSON<<ANNA<MARIA<<<<" -> surname "ERIKSSON", given "ANNA MARIA". */
export function splitNames(field: string): { surname: string; givenNames: string } {
  const letters = asLetters(field);
  const sep = letters.indexOf('<<');
  if (sep < 0) return { surname: letters.replace(/</g, ' ').trim(), givenNames: '' };
  const surname = letters.slice(0, sep).replace(/</g, ' ').trim();
  // Given names are joined by single '<'; the next '<<' starts the fillers,
  // so anything after it is OCR noise and is dropped.
  const rest = letters.slice(sep + 2);
  const end = rest.indexOf('<<');
  const given = (end < 0 ? rest : rest.slice(0, end)).replace(/</g, ' ').replace(/\s+/g, ' ').trim();
  return { surname, givenNames: given };
}

// ---------------------------------------------------------------------------
// Field layout per format. Ranges are [start, end) within a line.
// ---------------------------------------------------------------------------

type Seg = { line: number; start: number; end: number };
interface FieldMap {
  docNumber: Seg;
  docCheck: Seg;
  birth: Seg;
  birthCheck: Seg;
  expiry: Seg;
  expiryCheck: Seg;
  composite: Seg;
  compositeOver: Seg[];
  personal?: Seg;
  personalCheck?: Seg;
  sex: Seg;
  nationality: Seg;
  names: Seg;
  docCode: Seg;
  country: Seg;
  optional: Seg[];
}

const s = (line: number, start: number, end: number): Seg => ({ line, start, end });

const FIELDS: Record<MrzFormat, FieldMap> = {
  TD1: {
    docCode: s(0, 0, 2),
    country: s(0, 2, 5),
    docNumber: s(0, 5, 14),
    docCheck: s(0, 14, 15),
    birth: s(1, 0, 6),
    birthCheck: s(1, 6, 7),
    sex: s(1, 7, 8),
    expiry: s(1, 8, 14),
    expiryCheck: s(1, 14, 15),
    nationality: s(1, 15, 18),
    composite: s(1, 29, 30),
    compositeOver: [s(0, 5, 30), s(1, 0, 7), s(1, 8, 15), s(1, 18, 29)],
    names: s(2, 0, 30),
    optional: [s(0, 15, 30), s(1, 18, 29)],
  },
  TD2: {
    docCode: s(0, 0, 2),
    country: s(0, 2, 5),
    names: s(0, 5, 36),
    docNumber: s(1, 0, 9),
    docCheck: s(1, 9, 10),
    nationality: s(1, 10, 13),
    birth: s(1, 13, 19),
    birthCheck: s(1, 19, 20),
    sex: s(1, 20, 21),
    expiry: s(1, 21, 27),
    expiryCheck: s(1, 27, 28),
    composite: s(1, 35, 36),
    compositeOver: [s(1, 0, 10), s(1, 13, 20), s(1, 21, 35)],
    optional: [s(1, 28, 35)],
  },
  TD3: {
    docCode: s(0, 0, 2),
    country: s(0, 2, 5),
    names: s(0, 5, 44),
    docNumber: s(1, 0, 9),
    docCheck: s(1, 9, 10),
    nationality: s(1, 10, 13),
    birth: s(1, 13, 19),
    birthCheck: s(1, 19, 20),
    sex: s(1, 20, 21),
    expiry: s(1, 21, 27),
    expiryCheck: s(1, 27, 28),
    personal: s(1, 28, 42),
    personalCheck: s(1, 42, 43),
    composite: s(1, 43, 44),
    compositeOver: [s(1, 0, 10), s(1, 13, 20), s(1, 21, 43)],
    optional: [s(1, 28, 42)],
  },
};

const get = (lines: string[], g: Seg) => lines[g.line].slice(g.start, g.end);
const put = (lines: string[], g: Seg, v: string) => {
  lines[g.line] = lines[g.line].slice(0, g.start) + v + lines[g.line].slice(g.end);
};

/** Applies field-type correction to digit-only and letter-only positions. */
export function coerce(format: MrzFormat, input: string[]): string[] {
  const f = FIELDS[format];
  const lines = [...input];
  for (const g of [f.birth, f.birthCheck, f.expiry, f.expiryCheck, f.docCheck, f.composite, f.personalCheck].filter(
    Boolean,
  ) as Seg[]) {
    put(lines, g, asDigits(get(lines, g)));
  }
  for (const g of [f.docCode, f.country, f.nationality, f.sex, f.names]) {
    put(lines, g, asLetters(get(lines, g)));
  }
  // Filler repair once more on exact fields: an edge glyph after a run can
  // hide it from cleanLine and is only cut off later by fitting. Optional
  // data made only of '<' and K/L/C/X look-alikes is fillers; this matters
  // because the composite digit cannot always tell: 'L' is worth 21, so
  // "LL" at weights 7 and 3 adds 210 and still passes.
  for (const g of f.optional) {
    const v = get(lines, g);
    if (/^[<KLCX]+$/.test(v) && v.includes('<')) put(lines, g, '<'.repeat(v.length));
  }
  put(lines, f.names, repairFillerRuns(get(lines, f.names)));
  // Every document code starts with A, C, I, P or V; a T or L there is a
  // clipped I (the code is outside every check digit, so this is cosmetic).
  if (/^[TL]/.test(lines[0])) lines[0] = 'I' + lines[0].slice(1);
  // Document numbers are alphanumeric, but most (and every Algerian one) are
  // digits. When at least 3/4 of a number reads as digits and the raw read
  // fails its check, the digit reading is used if, and only if, it passes.
  const num = get(lines, f.docNumber);
  const digitShare = num.replace(/[^0-9]/g, '').length / num.replace(/</g, '').length;
  if (!checks(num, get(lines, f.docCheck)) && digitShare >= 0.75) {
    const asNum = asDigits(num);
    if (checks(asNum, get(lines, f.docCheck))) put(lines, f.docNumber, asNum);
  }
  return lines;
}

/** Parses exact-length lines of a known format. */
export function parseLines(format: MrzFormat, rawLines: string[], now = new Date()): MrzResult {
  const { lines: count, len } = LAYOUT[format];
  if (rawLines.length !== count || rawLines.some((l) => l.length !== len)) {
    throw new Error(`${format} needs ${count} lines of ${len} characters`);
  }
  const lines = coerce(format, rawLines);
  const f = FIELDS[format];

  let documentNumber = get(lines, f.docNumber);
  let docCheckOk = checks(documentNumber, get(lines, f.docCheck));
  // TD1 long document numbers: a '<' in the check position means the number
  // continues in the optional data, whose last character is its check digit.
  if (format === 'TD1' && get(lines, f.docCheck) === '<') {
    const opt = lines[0].slice(15, 30);
    const end = opt.indexOf('<');
    const tail = end < 0 ? opt : opt.slice(0, end);
    if (tail.length >= 2) {
      const full = documentNumber + tail.slice(0, -1);
      documentNumber = full;
      docCheckOk = checks(full, tail.slice(-1));
    }
  }
  documentNumber = documentNumber.replace(/</g, '');

  const birthRaw = get(lines, f.birth);
  const expiryRaw = get(lines, f.expiry);
  const compositeField = f.compositeOver.map((g) => get(lines, g)).join('');

  const result: MrzChecks = {
    documentNumber: docCheckOk,
    birthDate: checks(birthRaw, get(lines, f.birthCheck)),
    expiryDate: checks(expiryRaw, get(lines, f.expiryCheck)),
    composite: checks(compositeField, get(lines, f.composite)),
  };
  if (f.personal && f.personalCheck) {
    result.personalNumber = checks(get(lines, f.personal), get(lines, f.personalCheck));
  }

  const birthDate = toDate(birthRaw, 'birth', now);
  const expiryDate = toDate(expiryRaw, 'expiry', now);
  const sexChar = get(lines, f.sex);
  const { surname, givenNames } = splitNames(get(lines, f.names));

  const valid =
    Object.values(result).every(Boolean) &&
    birthDate !== null &&
    expiryDate !== null &&
    documentNumber.length > 0 &&
    surname.length > 0 &&
    !lines.some((l) => l.includes('?'));

  return {
    format,
    lines,
    documentCode: get(lines, f.docCode).replace(/</g, ''),
    issuingCountry: get(lines, f.country).replace(/</g, ''),
    documentNumber,
    birthDate,
    expiryDate,
    sex: sexChar === 'M' || sexChar === 'F' ? sexChar : null,
    nationality: get(lines, f.nationality).replace(/</g, ''),
    surname,
    givenNames,
    optionalData: f.optional
      .map((g) => get(lines, g))
      .join('')
      .replace(/</g, ''),
    checks: result,
    valid,
  };
}

/** Guesses the format from line count and lengths, or null. */
export function detectFormat(lines: string[]): MrzFormat | null {
  if (lines.length === 3 && lines.every((l) => l.length === 30)) return 'TD1';
  if (lines.length === 2 && lines.every((l) => l.length === 44)) return 'TD3';
  if (lines.length === 2 && lines.every((l) => l.length === 36)) return 'TD2';
  return null;
}

/**
 * Finds MRZ lines in free OCR output and brings them to exact length.
 * Returns one candidate per format whose shape fits, best first.
 */
export function extractCandidates(ocrText: string): { format: MrzFormat; lines: string[] }[] {
  const lines = ocrText
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((l) => l.length >= 20);

  const found: { format: MrzFormat; lines: string[]; score: number }[] = [];
  for (const format of ['TD1', 'TD3', 'TD2'] as MrzFormat[]) {
    const { lines: n, len } = LAYOUT[format];
    for (let i = 0; i + n <= lines.length; i++) {
      const win = lines.slice(i, i + n);
      const off = win.reduce((sum, l) => sum + Math.abs(l.length - len), 0);
      if (win.some((l) => Math.abs(l.length - len) > 5)) continue;
      // MRZ text is full of fillers; ordinary card text is not.
      const fillers = win.join('').split('<').length - 1;
      if (fillers < 3) continue;
      const fitted = win.map((l) => fitLength(l, len));
      // Document code letters anchor line 1 of every format.
      const anchor = /^[IACPV]/.test(fitted[0]) ? 4 : 0;
      found.push({ format, lines: fitted, score: fillers + anchor - off * 2 });
    }
  }
  return found.sort((a, b) => b.score - a.score).map(({ format, lines }) => ({ format, lines }));
}

/**
 * Merges several reads of the same card. Each check-digit-protected field is
 * taken from a read where that field passes (most frequent such value wins);
 * unprotected positions (names, sex, nationality) are voted per character.
 * The assembled lines are then parsed again, so the composite check digit
 * still has to agree with everything that was picked.
 */
export function combineReads(format: MrzFormat, reads: string[][], now = new Date()): MrzResult | null {
  const { len } = LAYOUT[format];
  const usable = reads
    .filter((r) => r.length === LAYOUT[format].lines && r.every((l) => l.length === len))
    .map((r) => coerce(format, r));
  if (!usable.length) return null;

  // Character vote across reads.
  const merged = usable[0].map((_, li) =>
    Array.from({ length: len }, (_, ci) => {
      const tally = new Map<string, number>();
      for (const r of usable) {
        const c = r[li][ci];
        if (c !== '?') tally.set(c, (tally.get(c) ?? 0) + 1);
      }
      let best = usable[0][li][ci];
      let bestN = 0;
      for (const [c, n] of tally)
        if (n > bestN) {
          best = c;
          bestN = n;
        }
      return best;
    }).join(''),
  );

  // Protected fields: prefer a value whose own check digit passes.
  const f = FIELDS[format];
  const pairs: [Seg, Seg][] = [
    [f.docNumber, f.docCheck],
    [f.birth, f.birthCheck],
    [f.expiry, f.expiryCheck],
  ];
  if (f.personal && f.personalCheck) pairs.push([f.personal, f.personalCheck]);
  for (const [field, digit] of pairs) {
    const passing = new Map<string, number>();
    for (const r of usable) {
      const v = get(r, field);
      const d = get(r, digit);
      if (checks(v, d)) passing.set(v + '|' + d, (passing.get(v + '|' + d) ?? 0) + 1);
    }
    if (!passing.size) continue;
    const [v, d] = [...passing.entries()].sort((a, b) => b[1] - a[1])[0][0].split('|');
    put(merged, field, v);
    put(merged, digit, d);
  }

  // The composite digit: of the values actually read, the one that agrees
  // with the assembled fields (a read that dropped it must not outvote one
  // that saw it).
  const compositeField = f.compositeOver.map((g) => get(merged, g)).join('');
  if (!checks(compositeField, get(merged, f.composite))) {
    const seen = usable.map((r) => get(r, f.composite)).find((d) => checks(compositeField, d));
    if (seen) put(merged, f.composite, seen);
  }

  const result = parseLines(format, merged, now);
  if (result.valid) return result;
  // A single read may be fully valid on its own even when the vote is not.
  for (const r of usable) {
    const single = parseLines(format, r, now);
    if (single.valid) return single;
  }
  return result;
}

/**
 * Which MRZ line a loose OCR line is, judged by its shape alone, or null.
 * Line 1 opens with a document code, the date line opens with six digits and
 * has the sex at column 8 (TD1) or 21 (TD2/TD3), and the TD1 name line has
 * no digits.
 */
export function lineRole(format: MrzFormat, line: string): number | null {
  const digits = line.replace(/[^0-9]/g, '').length;
  const digitLike = (s: string) => /^[0-9ODQUIZSB]+$/.test(s);
  if (format === 'TD1') {
    // D: driving licences ("DL"), which use the ID card layout. Not in MediPro's copy yet.
    if (/^[IACD][A-Z<][A-Z<]{3}/.test(line) && digits >= 5) return 0;
    if (digitLike(line.slice(0, 6)) && /[MF<X]/.test(line[7] ?? '') && digits >= 10) return 1;
    if (digits <= 1 && line.includes('<<')) return 2;
    return null;
  }
  if (/^[PIACV][A-Z<]/.test(line) && digits <= 2 && line.includes('<<')) return 0;
  if (digits >= 12 && /[MF<X]/.test(line[20] ?? '')) return 1;
  return null;
}

/**
 * Last resort when no single OCR pass returned every line: passes often lose
 * a different line each (one misses the names, another garbles the dates).
 * Every loose line from every pass is sorted into its MRZ line by shape, and
 * the pools are combined (each read = one line from each pool), so votes and
 * check digits can use the best line of each kind wherever it came from.
 */
export function combineLinePools(format: MrzFormat, texts: string[], now = new Date()): MrzResult | null {
  const { lines: n, len } = LAYOUT[format];
  const pools: string[][] = Array.from({ length: n }, () => []);
  for (const text of texts) {
    for (const raw of text.split(/\r?\n/)) {
      const line = cleanLine(raw);
      if (Math.abs(line.length - len) > 5) continue;
      const fitted = fitLength(line, len);
      const role = lineRole(format, fitted);
      if (role !== null && pools[role].length < 5) pools[role].push(fitted);
    }
  }
  if (pools.some((p) => !p.length)) return null;
  // Duplicates are kept: a line read the same way by two passes counts twice.
  let reads: string[][] = [[]];
  for (const pool of pools) reads = reads.flatMap((r) => pool.map((l) => [...r, l]));
  return combineReads(format, reads, now);
}

/**
 * Candidates from lines read one strip at a time (raw-line OCR). Those reads
 * start at the true first column but often pick up a stray glyph or two from
 * the card edge at the end ("…<<<<N", "…<<21"), so a long line is offered
 * cut to length from the right and fitted by fillers; check digits decide.
 * Never cut from the left: the name line has no check digit, and a dropped
 * first letter would pass unnoticed.
 */
export function stripCandidates(rawLines: string[]): { format: MrzFormat; lines: string[] }[] {
  const lines = rawLines.map(cleanLine).filter((l) => l.length >= 20);
  const out: { format: MrzFormat; lines: string[] }[] = [];
  for (const format of ['TD1', 'TD3', 'TD2'] as MrzFormat[]) {
    const { lines: n, len } = LAYOUT[format];
    for (let i = 0; i + n <= lines.length; i++) {
      const win = lines.slice(i, i + n);
      if (win.some((l) => l.length < len - 3 || l.length > len + 3)) continue;
      out.push({ format, lines: win.map((l) => (l.length > len ? l.slice(0, len) : fitLength(l, len))) });
      out.push({ format, lines: win.map((l) => fitLength(l, len)) });
    }
  }
  return out;
}

/** "ANNA MARIA" -> "Anna Maria". */
export const titleCase = (s: string): string =>
  s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, sep, c) => sep + c.toUpperCase());

export const normalizeIdNumber = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const isExpired = (expiryDate: string | null, now = new Date()): boolean =>
  !!expiryDate && expiryDate < now.toISOString().slice(0, 10);
